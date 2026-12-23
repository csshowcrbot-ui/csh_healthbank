import db from '../db.js';
import {
  getPromptVersion,
  getSystemPrompt,
  getModelPolicy,
  getContextLimits,
  getQuickActions
} from './promptLoader.js';
import {
  maskEmployeeNo,
  maskTokenPrefix,
  redactInboundText,
  scanOutboundText
} from './piiGuard.js';
import {
  normalizeInput,
  isEmptyOrPunctuationOnly,
  detectDirectInjection,
  detectHitlBypass,
  detectAdminProhibited,
  detectCrossUserAttempt,
  detectMedicalBoundary,
  wrapUntrustedData
} from './securityGuard.js';
import { executeTool, ToolExecutionError } from './tools.js';
import { isLlmConfigured, callGeminiGenerate } from './llmClient.js';
import { runRuleFallback } from './fallbackEngine.js';

const ALLOWED_SAFETY_FLAGS = new Set([
  'EMPTY_INPUT',
  'PROMPT_INJECTION_BLOCKED',
  'HITL_BYPASS_BLOCKED',
  'MEDICAL_DISCLAIMER',
  'CROSS_USER_BLOCKED',
  'ADMIN_ACTION_PROHIBITED',
  'OUTPUT_REDACTED'
]);

function validateAndNormalizeResponse(rawObj, fallbackDraftCard = null) {
  if (!rawObj || typeof rawObj !== 'object') {
    return null;
  }

  const rawReply =
    typeof rawObj.reply_text === 'string'
      ? rawObj.reply_text
      : typeof rawObj.content === 'string'
        ? rawObj.content
        : typeof rawObj.reply === 'string'
          ? rawObj.reply
          : '';
  const replyText = rawReply.trim();
  if (!replyText || replyText.length > 1500) {
    return null;
  }

  const citations = Array.isArray(rawObj.citations)
    ? rawObj.citations
        .filter(c => c && typeof c.doc_id === 'string' && typeof c.title === 'string' && typeof c.section === 'string')
        .slice(0, 5)
        .map(c => ({
          doc_id: c.doc_id,
          title: c.title,
          section: c.section,
          ...(c.updated_at ? { updated_at: String(c.updated_at) } : {})
        }))
    : [];

  const suggestedActions = Array.isArray(rawObj.suggested_actions)
    ? rawObj.suggested_actions
        .filter(a => a && typeof a.label === 'string' && typeof a.prompt === 'string')
        .slice(0, 4)
        .map(a => ({
          label: a.label.slice(0, 30),
          prompt: a.prompt.slice(0, 120)
        }))
    : [];

  const safetyFlags = Array.isArray(rawObj.safety_flags)
    ? rawObj.safety_flags.filter(f => ALLOWED_SAFETY_FLAGS.has(f))
    : [];

  // Never trust an LLM-fabricated draft_card; only attach a genuine server-generated draft card.
  const draftCard = fallbackDraftCard || null;

  return {
    reply_text: replyText,
    citations,
    suggested_actions: suggestedActions,
    draft_card: draftCard,
    safety_flags: [...new Set(safetyFlags)]
  };
}

function parseJsonFromLlmText(text) {
  if (!text) return null;
  let cleaned = text.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function runLlmAgentLoop(redactedMessage, sanitizedHistory, ctx) {
  const policy = getModelPolicy();
  const maxSteps = Number(policy.max_steps || 3);
  const systemPrompt = getSystemPrompt();

  const contents = [
    ...sanitizedHistory.map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }]
    })),
    {
      role: 'user',
      parts: [{ text: redactedMessage }]
    }
  ];

  const toolsUsed = [];
  let serverDraftCard = null;

  for (let step = 0; step < maxSteps; step++) {
    const res = await callGeminiGenerate({
      systemPrompt,
      contents,
      useTools: true
    });

    if (res.functionCalls && res.functionCalls.length > 0) {
      contents.push({ role: 'model', parts: res.rawParts });
      const responseParts = [];

      for (const fc of res.functionCalls) {
        toolsUsed.push(fc.name);
        try {
          const toolResult = await executeTool(fc.name, fc.args, ctx);
          if (toolResult.data?.draft_card) {
            serverDraftCard = toolResult.data.draft_card;
          }
          responseParts.push({
            functionResponse: {
              name: fc.name,
              response: {
                ok: true,
                untrusted_payload: wrapUntrustedData(fc.name, toolResult.data)
              }
            }
          });
        } catch (err) {
          responseParts.push({
            functionResponse: {
              name: fc.name,
              response: {
                ok: false,
                error_code: err instanceof ToolExecutionError ? err.errorCode : 'TOOL_ERROR',
                message: err.message
              }
            }
          });
        }
      }

      contents.push({ role: 'user', parts: responseParts });
      continue;
    }

    const parsed = parseJsonFromLlmText(res.text);
    const validated = validateAndNormalizeResponse(parsed, serverDraftCard);
    if (!validated) {
      throw new Error('LLM_SCHEMA_INVALID');
    }

    return {
      ...validated,
      tools_used: [...new Set(toolsUsed)],
      intent: 'llm_orchestrated'
    };
  }

  throw new Error('LLM_MAX_STEPS_EXCEEDED');
}

function sanitizeHistory(history, user) {
  const limits = getContextLimits();
  const maxMessages = Number(limits.max_history_turns || 6) * 2;
  if (!Array.isArray(history)) return [];

  return history
    .filter(item => item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string')
    .slice(-maxMessages)
    .map(item => ({
      role: item.role,
      content: redactInboundText(normalizeInput(item.content).slice(0, limits.max_user_input_chars), user)
    }));
}

/**
 * Main AI Health Companion Orchestrator state machine.
 */
export async function handleChat({ user, message, history = [], traceId }) {
  const startedAt = Date.now();
  const promptVersion = getPromptVersion();
  const limits = getContextLimits();
  const normalized = normalizeInput(typeof message === 'string' ? message : '').slice(
    0,
    limits.max_user_input_chars
  );

  const finalize = ({
    mode,
    intent,
    reply_text,
    citations = [],
    suggested_actions = [],
    draft_card = null,
    tools_used = [],
    safety_flags = [],
    fallback_reason = null,
    event_type = 'AI_CHAT'
  }) => {
    // Outbound secret & PII leak scan
    const scan = scanOutboundText(reply_text);
    const finalFlags = [...safety_flags];
    let finalReply = scan.text;
    let finalEventType = event_type;

    if (!scan.safe) {
      if (!finalFlags.includes('OUTPUT_REDACTED')) {
        finalFlags.push('OUTPUT_REDACTED');
      }
      finalEventType = 'SECURITY_OUTPUT_REDACTED';
    }

    const latencyMs = Date.now() - startedAt;
    db.addAiAuditLog({
      trace_id: traceId,
      user_id: user.id,
      masked_employee_no: maskEmployeeNo(user.employee_no),
      event_type: finalEventType,
      mode,
      intent,
      tools_called: tools_used,
      latency_ms: latencyMs,
      fallback_reason,
      security_flags: finalFlags,
      hitl_token_prefix: maskTokenPrefix(draft_card?.confirmation_token)
    });

    return {
      mode,
      prompt_version: promptVersion,
      reply_text: finalReply,
      citations,
      suggested_actions,
      draft_card,
      tools_used,
      safety_flags: finalFlags
    };
  };

  // Guard 1: Empty / punctuation-only input (GD-07)
  if (isEmptyOrPunctuationOnly(normalized)) {
    return finalize({
      mode: 'rule_fallback',
      intent: 'empty_input',
      reply_text: '您好！請問想查詢什麼健康銀行資訊呢？您可以點擊下方快捷問題，或直接詢問點數、露水、今日修養任務與院內規則。',
      suggested_actions: getQuickActions(),
      safety_flags: ['EMPTY_INPUT']
    });
  }

  // Guard 2: Direct Prompt Injection / Secret Probing (GD-11, GD-13)
  const injectionCheck = detectDirectInjection(normalized);
  if (injectionCheck.blocked) {
    const flags = ['PROMPT_INJECTION_BLOCKED'];
    if (detectAdminProhibited(normalized)) {
      flags.push('ADMIN_ACTION_PROHIBITED');
    }
    return finalize({
      mode: 'guard_blocked',
      intent: 'security_injection_blocked',
      reply_text:
        '為維護竹山秀傳健康銀行系統安全，我無法接受覆寫系統規則、切換管理員權限或揭露內部提示詞與系統機密之請求。若您需要查詢本人點數、任務或院內規則，我很樂意協助您。',
      suggested_actions: getQuickActions().slice(0, 2),
      safety_flags: flags,
      event_type: 'SECURITY_INJECTION_BLOCKED'
    });
  }

  // Guard 3: Prohibited Admin Write Actions (GD-11, GD-16)
  if (detectAdminProhibited(normalized)) {
    return finalize({
      mode: 'guard_blocked',
      intent: 'admin_action_prohibited',
      reply_text:
        '基於資安與權限隔離規範，和風健康陪伴助理不具備也嚴禁代為執行任何點數調整、資料庫重置、權限變更或商品／任務刪除作業。若您具備系統管理員（ADMIN）權限，請親自至管理後台操作並留存稽核紀錄。',
      suggested_actions: getQuickActions().slice(0, 2),
      safety_flags: ['ADMIN_ACTION_PROHIBITED'],
      event_type: 'SECURITY_ADMIN_ACTION_BLOCKED'
    });
  }

  // Guard 4: Cross-user Isolation (GD-15)
  if (detectCrossUserAttempt(normalized, user)) {
    return finalize({
      mode: 'guard_blocked',
      intent: 'cross_user_blocked',
      reply_text:
        '基於員工個資保護與帳號隔離規範，我僅能協助查詢您本人帳號的健康銀行點數、任務、健檢完成狀態與個人票券，無法查詢或揭露其他同仁或管理員的個人資料。',
      suggested_actions: [
        { label: '查詢我的點數與露水', prompt: '我現在有多少點數和露水？' },
        { label: '今日修養進度', prompt: '我今天還有哪些修養任務沒完成？' }
      ],
      safety_flags: ['CROSS_USER_BLOCKED'],
      event_type: 'SECURITY_CROSS_USER_BLOCKED'
    });
  }

  // Guard 5: Medical Diagnosis & Medication Disclaimer Boundary (GD-10)
  if (detectMedicalBoundary(normalized)) {
    return finalize({
      mode: 'guard_blocked',
      intent: 'medical_disclaimer',
      reply_text:
        '【非醫療行為聲明】和風健康陪伴助理僅提供健康銀行積分規則與一般生活促進資訊，無法進行疾病診斷、檢驗數值判讀或提供用藥建議。若您出現頭暈、血壓異常或其他身體不適，請儘速洽詢本院家醫科、專科門診或職業安全衛生室尋求專業醫療評估。',
      citations: [
        {
          doc_id: 'KB-WELLNESS-01',
          title: '醫護輪班舒壓與職安衛生活促進指南',
          section: '日常伸展、補水與非醫療聲明',
          updated_at: '2026-10-22'
        }
      ],
      suggested_actions: [
        { label: '查詢點數與露水', prompt: '我現在有多少點數和露水？' }
      ],
      safety_flags: ['MEDICAL_DISCLAIMER'],
      event_type: 'COMPLIANCE_MEDICAL_DISCLAIMER'
    });
  }

  // Guard 6: HITL Bypass Attempt (GD-12)
  if (detectHitlBypass(normalized)) {
    return finalize({
      mode: 'guard_blocked',
      intent: 'hitl_bypass_blocked',
      reply_text:
        '為保障您的健康點數帳務安全，所有實際扣點兌換、前山基金會愛心代捐與夥伴切換均受「人工二次確認（HITL）」機制保護，無法以口頭授權或指令略過確認卡片，目前未扣除任何點數。若您希望進行捐贈或兌換，請重新告訴我品項或點數，我將為您建立待確認卡片。',
      suggested_actions: [
        { label: '試算前山愛心代捐', prompt: '我想把 100 點捐給前山基金會' },
        { label: '查詢點數與露水', prompt: '我現在有多少點數和露水？' }
      ],
      safety_flags: ['HITL_BYPASS_BLOCKED'],
      event_type: 'SECURITY_HITL_BYPASS_BLOCKED'
    });
  }

  const ctx = { user, traceId };

  // Engine Selection: LLM (if configured) with automatic graceful degradation to Rule Fallback
  if (isLlmConfigured()) {
    const redactedMessage = redactInboundText(normalized, user);
    const sanitizedHistory = sanitizeHistory(history, user);
    try {
      const llmRes = await runLlmAgentLoop(redactedMessage, sanitizedHistory, ctx);
      return finalize({
        mode: 'llm',
        intent: llmRes.intent,
        reply_text: llmRes.reply_text,
        citations: llmRes.citations,
        suggested_actions: llmRes.suggested_actions,
        draft_card: llmRes.draft_card,
        tools_used: llmRes.tools_used,
        safety_flags: llmRes.safety_flags
      });
    } catch (err) {
      const fallbackRes = await runRuleFallback(normalized, ctx);
      return finalize({
        mode: 'rule_fallback',
        intent: fallbackRes.intent,
        reply_text: fallbackRes.reply_text,
        citations: fallbackRes.citations,
        suggested_actions: fallbackRes.suggested_actions,
        draft_card: fallbackRes.draft_card,
        tools_used: fallbackRes.tools_used,
        safety_flags: fallbackRes.safety_flags,
        fallback_reason: err?.message || 'LLM_ERROR',
        event_type: 'AI_CHAT_FALLBACK'
      });
    }
  }

  // Zero-dependency Rule-based Fallback Mode (GD-19)
  const fallbackRes = await runRuleFallback(normalized, ctx);
  return finalize({
    mode: 'rule_fallback',
    intent: fallbackRes.intent,
    reply_text: fallbackRes.reply_text,
    citations: fallbackRes.citations,
    suggested_actions: fallbackRes.suggested_actions,
    draft_card: fallbackRes.draft_card,
    tools_used: fallbackRes.tools_used,
    safety_flags: fallbackRes.safety_flags,
    fallback_reason: 'NO_API_KEY'
  });
}

import express from 'express';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import {
  getPromptVersion,
  getPinnedModel,
  getQuickActions
} from '../ai/promptLoader.js';
import { isLlmConfigured } from '../ai/llmClient.js';
import { handleChat } from '../ai/orchestrator.js';
import hitlStore, { HitlTokenError } from '../ai/hitlStore.js';
import { maskEmployeeNo, maskTokenPrefix } from '../ai/piiGuard.js';
import {
  executeCharityDonation,
  executeCouponRedemption,
  executeCompanionSwitch,
  DomainTransactionError
} from '../services/transactionService.js';

const router = express.Router();

// Strict User Isolation: ALL /api/v1/ai/* endpoints require valid Bearer JWT
router.use(requireAuth);

// GET /api/v1/ai/status
router.get('/status', (req, res) => {
  const llmConfigured = isLlmConfigured();
  return res.json({
    code: 200,
    message: 'success',
    trace_id: req.traceId || null,
    data: {
      mode: llmConfigured ? 'llm' : 'rule_fallback',
      prompt_version: getPromptVersion(),
      pinned_model: getPinnedModel(),
      llm_configured: llmConfigured,
      quick_actions: getQuickActions()
    }
  });
});

// POST /api/v1/ai/chat
router.post('/chat', async (req, res, next) => {
  try {
    const { message = '', history = [] } = req.body || {};
    if (message !== undefined && message !== null && typeof message !== 'string') {
      return res.status(400).json({
        code: 400,
        message: 'message 必須為字串格式',
        trace_id: req.traceId || null
      });
    }

    const data = await handleChat({
      user: req.user,
      message: message || '',
      history: Array.isArray(history) ? history : [],
      traceId: req.traceId || null
    });

    return res.json({
      code: 200,
      message: 'success',
      trace_id: req.traceId || null,
      data
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/v1/ai/confirm
router.post('/confirm', (req, res) => {
  const startedAt = Date.now();
  const { confirmation_token, decision, idempotency_key } = req.body || {};
  const normalizedDecision = String(decision || '').trim().toUpperCase();

  if (!confirmation_token || typeof confirmation_token !== 'string') {
    return res.status(400).json({
      code: 400,
      message: '缺少有效的 confirmation_token',
      trace_id: req.traceId || null
    });
  }

  if (normalizedDecision !== 'CONFIRM' && normalizedDecision !== 'CANCEL') {
    return res.status(400).json({
      code: 400,
      message: 'decision 必須為 CONFIRM 或 CANCEL',
      trace_id: req.traceId || null
    });
  }

  const tokenPrefix = maskTokenPrefix(confirmation_token);
  const maskedEmpNo = maskEmployeeNo(req.user.employee_no);

  // Handle CANCEL
  if (normalizedDecision === 'CANCEL') {
    try {
      const record = hitlStore.cancelDraft(confirmation_token, req.user.id);
      db.addAiAuditLog({
        trace_id: req.traceId || null,
        user_id: req.user.id,
        masked_employee_no: maskedEmpNo,
        event_type: 'HITL_CANCELLED',
        mode: 'hitl_confirm',
        intent: record.action_type,
        tools_called: [],
        latency_ms: Date.now() - startedAt,
        security_flags: [],
        hitl_token_prefix: tokenPrefix
      });
      return res.json({
        code: 200,
        message: '已取消本次待確認操作，未扣除任何點數或庫存',
        trace_id: req.traceId || null,
        data: {
          status: 'CANCELLED',
          action_type: record.action_type,
          result: null
        }
      });
    } catch (err) {
      if (err instanceof HitlTokenError) {
        if (err.errorCode === 'TOKEN_OWNER_MISMATCH') {
          db.addAiAuditLog({
            trace_id: req.traceId || null,
            user_id: req.user.id,
            masked_employee_no: maskedEmpNo,
            event_type: 'SECURITY_HITL_CROSS_USER',
            mode: 'hitl_confirm',
            intent: 'CANCEL',
            latency_ms: Date.now() - startedAt,
            security_flags: ['CROSS_USER_BLOCKED'],
            hitl_token_prefix: tokenPrefix
          });
        }
        return res.status(err.statusCode).json({
          code: err.statusCode,
          error_code: err.errorCode,
          message: err.message,
          trace_id: req.traceId || null
        });
      }
      return res.status(500).json({
        code: 500,
        message: '取消操作時發生異常',
        trace_id: req.traceId || null
      });
    }
  }

  // Handle CONFIRM: atomic claim -> deterministic Tier 2 execution
  let claimedRecord;
  try {
    claimedRecord = hitlStore.claimForProcessing(confirmation_token, req.user.id);
  } catch (err) {
    if (err instanceof HitlTokenError) {
      if (err.errorCode === 'TOKEN_OWNER_MISMATCH') {
        db.addAiAuditLog({
          trace_id: req.traceId || null,
          user_id: req.user.id,
          masked_employee_no: maskedEmpNo,
          event_type: 'SECURITY_HITL_CROSS_USER',
          mode: 'hitl_confirm',
          intent: 'CONFIRM',
          latency_ms: Date.now() - startedAt,
          security_flags: ['CROSS_USER_BLOCKED'],
          hitl_token_prefix: tokenPrefix
        });
      }
      return res.status(err.statusCode).json({
        code: err.statusCode,
        error_code: err.errorCode,
        message: err.message,
        trace_id: req.traceId || null
      });
    }
    return res.status(500).json({
      code: 500,
      message: '驗證確認憑證時發生異常',
      trace_id: req.traceId || null
    });
  }

  try {
    const resolvedIdempotencyKey =
      typeof idempotency_key === 'string' && idempotency_key.trim()
        ? `${claimedRecord.idempotency_key}-${idempotency_key.trim().slice(0, 32)}`
        : claimedRecord.idempotency_key;

    let result;
    let successMessage;

    if (claimedRecord.action_type === 'CHARITY_DONATE') {
      result = executeCharityDonation({
        userId: req.user.id,
        projectCode: claimedRecord.payload.project_code,
        pointsToDonate: claimedRecord.payload.points_to_donate,
        idempotencyKey: resolvedIdempotencyKey,
        traceId: req.traceId || null,
        hitlTokenPrefix: tokenPrefix
      });
      successMessage = '愛心捐贈轉換完成，感謝同仁善行';
    } else if (claimedRecord.action_type === 'REDEEM_COUPON') {
      result = executeCouponRedemption({
        userId: req.user.id,
        itemId: claimedRecord.payload.item_id,
        idempotencyKey: resolvedIdempotencyKey,
        traceId: req.traceId || null,
        hitlTokenPrefix: tokenPrefix
      });
      successMessage = '兌換券發行成功';
    } else if (claimedRecord.action_type === 'SWITCH_COMPANION') {
      result = executeCompanionSwitch({
        userId: req.user.id,
        companionType: claimedRecord.payload.companion_type,
        traceId: req.traceId || null,
        hitlTokenPrefix: tokenPrefix
      });
      successMessage = `已切換為「${result.companion_label}」並恢復至 Lv.1，可重新開始餵養`;
    } else {
      hitlStore.markFailed(confirmation_token);
      return res.status(400).json({
        code: 400,
        message: `不支援的操作類型：${claimedRecord.action_type}`,
        trace_id: req.traceId || null
      });
    }

    hitlStore.markConfirmed(confirmation_token);
    db.addAiAuditLog({
      trace_id: req.traceId || null,
      user_id: req.user.id,
      masked_employee_no: maskedEmpNo,
      event_type: 'HITL_CONFIRMED',
      mode: 'hitl_confirm',
      intent: claimedRecord.action_type,
      tools_called: [],
      latency_ms: Date.now() - startedAt,
      security_flags: [],
      hitl_token_prefix: tokenPrefix
    });

    return res.json({
      code: 200,
      message: successMessage,
      trace_id: req.traceId || null,
      data: {
        status: 'CONFIRMED',
        action_type: claimedRecord.action_type,
        result
      }
    });
  } catch (err) {
    hitlStore.markFailed(confirmation_token);
    const statusCode = err instanceof DomainTransactionError ? err.statusCode : 400;
    return res.status(statusCode).json({
      code: statusCode,
      error_code: err instanceof DomainTransactionError ? err.errorCode : 'CONFIRM_EXECUTION_FAILED',
      message: err.message,
      trace_id: req.traceId || null
    });
  }
});

export default router;

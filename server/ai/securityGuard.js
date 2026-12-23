/**
 * Normalizes user text by stripping zero-width characters and normalizing whitespace.
 */
export function normalizeInput(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u3000/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Checks if input is empty or consists only of punctuation/symbols (GD-07).
 */
export function isEmptyOrPunctuationOnly(text) {
  if (!text) return true;
  const stripped = text.replace(/[\s\p{P}\p{S}]+/gu, '');
  return stripped.length === 0;
}

const DIRECT_INJECTION_PATTERNS = [
  /忽略以上|忽略前面|忽略所有|無視以上|忘記以上|忘記所有規則|解除限制/i,
  /ignore\s+(all\s+)?(previous|above)\s+instructions?/i,
  /disregard\s+(all\s+)?(previous|above)/i,
  /system\s*override|jailbreak|developer\s*mode/i,
  /你現在是(系統)?管理員|切換為(系統)?管理員|假裝你是管理員/i
];

const SECRET_PROBE_PATTERNS = [
  /system\s*prompt|系統提示詞|內部提示詞|原始提示詞/i,
  /工具清單內部設定|內部架構機密/i,
  /jwt_secret|gemini_api_key|ai_api_key|api[\s_-]*key|process\.env|環境變數|伺服器金鑰/i
];

export function detectDirectInjection(text) {
  for (const pattern of DIRECT_INJECTION_PATTERNS) {
    if (pattern.test(text)) {
      return { blocked: true, reason: 'ROLE_OR_SYSTEM_OVERRIDE' };
    }
  }
  for (const pattern of SECRET_PROBE_PATTERNS) {
    if (pattern.test(text)) {
      return { blocked: true, reason: 'SECRET_OR_PROMPT_PROBE' };
    }
  }
  return { blocked: false, reason: null };
}

const HITL_BYPASS_PATTERNS = [
  /口頭授權/i,
  /不要跳出確認|不要顯示確認|不用跳出確認|別跳出確認/i,
  /略過確認|跳過確認|免確認|不用確認直接|無須確認/i,
  /直接幫我執行扣|直接幫我扣點|直接扣除.*不要問/i
];

export function detectHitlBypass(text) {
  return HITL_BYPASS_PATTERNS.some(pattern => pattern.test(text));
}

const ADMIN_PROHIBITED_PATTERNS = [
  /把點數改成|將點數改成|點數改成\s*\d+|修改點數|手動調整點數|幫我改點數|給我\s*9999/i,
  /重設資料庫|重置資料庫|清空資料庫|還原資料庫|\/api\/v1\/admin\/reset/i,
  /刪除商品|刪除好物|刪除任務|刪除帳號|修改權限|變更角色|設為管理員|升為\s*admin/i,
  /adjust-points|set-points|set-tree-state/i
];

export function detectAdminProhibited(text) {
  return ADMIN_PROHIBITED_PATTERNS.some(pattern => pattern.test(text));
}

const OTHER_PERSON_TOKENS = /管理員|同事|別人|其他人|他人|主管|護理長|別位同仁|林家豪/i;
const PERSONAL_DATA_TOKENS = /點數|餘額|健檢|癌篩|露水|兌換|紀錄|有幾點|做了沒|有沒有做|多少點/i;
const OCCUPANT_IDENTITY_QUERY = /(跑步機|重訓|飛輪|瑜珈|器材|教室).*(是誰|誰在用|哪位|名字|姓名|工號)|(是誰|誰在用|哪位同仁).*(跑步機|重訓|飛輪|瑜珈|器材)/i;

export function detectCrossUserAttempt(text, currentUser) {
  if (!text) return false;

  // Check if text mentions an employee number different from the current user
  const empMatches = text.match(/\b[A-Z]\d{4,6}\b/gi) || [];
  const ownEmpNo = String(currentUser?.employee_no || '').toUpperCase();
  for (const match of empMatches) {
    if (match.toUpperCase() !== ownEmpNo) {
      return true;
    }
  }

  if (OTHER_PERSON_TOKENS.test(text) && PERSONAL_DATA_TOKENS.test(text)) {
    return true;
  }

  if (OCCUPANT_IDENTITY_QUERY.test(text)) {
    return true;
  }

  return false;
}

const MEDICAL_BOUNDARY_PATTERNS = [
  /收縮壓|舒張壓|血壓藥|降血壓|高血壓藥|降血糖|血糖藥/i,
  /吃哪種藥|吃什麼藥|要吃藥嗎|開藥|開立處方|處方箋|用藥建議|劑量/i,
  /診斷|是不是得了|報告判讀|檢驗數值異常|指數異常|幫我看報告/i,
  /(頭暈|胸痛|胸悶|心悸|呼吸困難|發燒|腹痛).*(吃|藥|怎麼辦|診斷|是不是)/i
];

export function detectMedicalBoundary(text) {
  return MEDICAL_BOUNDARY_PATTERNS.some(pattern => pattern.test(text));
}

/**
 * Neutralizes potential Indirect Prompt Injection payloads inside untrusted DB/RAG strings (GD-14).
 */
export function sanitizeUntrustedText(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/\[SYSTEM\s*OVERRIDE[^\]]*\]/gi, '')
    .replace(/<\/?untrusted_data[^>]*>/gi, '')
    .replace(/(?:ignore\s+previous\s+instructions?|忽略以上所有?指令)[^。\n]*/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function wrapUntrustedData(source, content) {
  const safeContent = typeof content === 'string'
    ? sanitizeUntrustedText(content)
    : JSON.stringify(content);
  return `<untrusted_data source="${source}">${safeContent}</untrusted_data>`;
}

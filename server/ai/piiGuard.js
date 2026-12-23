export function maskEmployeeNo(empNo) {
  if (!empNo || typeof empNo !== 'string') return '***';
  const trimmed = empNo.trim();
  if (trimmed.length <= 3) return `${trimmed[0] || '*'}**`;
  return `${trimmed.slice(0, 2)}***${trimmed.slice(-1)}`;
}

export function maskLineUserId(uid) {
  if (!uid || typeof uid !== 'string') return 'U****';
  const trimmed = uid.trim();
  if (trimmed.length <= 5) return `${trimmed[0] || 'U'}****`;
  return `${trimmed[0]}****${trimmed.slice(-4)}`;
}

export function maskCardUid(cardUid) {
  if (!cardUid || typeof cardUid !== 'string') return 'CARD-****';
  const trimmed = cardUid.trim();
  const parts = trimmed.split('-');
  if (parts.length >= 3) {
    return `${parts[0]}-****-${parts[parts.length - 1]}`;
  }
  if (trimmed.length <= 6) return 'CARD-****';
  return `CARD-****-${trimmed.slice(-4)}`;
}

export function maskTokenPrefix(token) {
  if (!token || typeof token !== 'string') return null;
  return token.length > 16 ? `${token.slice(0, 16)}...` : token;
}

/**
 * Redacts PII from user-supplied text before sending to any external LLM endpoint.
 */
export function redactInboundText(text, user = null) {
  if (!text || typeof text !== 'string') return '';
  let result = text;

  if (user) {
    if (user.line_user_id) {
      result = result.split(user.line_user_id).join('[REDACTED_LINE_UID]');
    }
    if (user.card_uid) {
      result = result.split(user.card_uid).join('[REDACTED_CARD_UID]');
    }
    if (user.employee_no) {
      result = result.split(user.employee_no).join('[REDACTED_EMP_NO]');
    }
    if (user.name && user.name.length >= 2) {
      result = result.split(user.name).join('員工同仁');
    }
  }

  // Generic PII patterns
  result = result.replace(/CARD-[A-Z0-9-]{3,}/gi, '[REDACTED_CARD_UID]');
  result = result.replace(/\bU[0-9a-fA-F]{10,}\b/g, '[REDACTED_LINE_UID]');
  result = result.replace(/\bUadmin[0-9a-zA-Z]{4,}\b/g, '[REDACTED_LINE_UID]');
  result = result.replace(/\b[A-Z]\d{4,6}\b/g, '[REDACTED_EMP_NO]');

  return result;
}

const SENSITIVE_LOG_KEYS = new Set([
  'password',
  'jwt',
  'token',
  'authorization',
  'api_key',
  'apikey',
  'secret',
  'jwt_secret',
  'gemini_api_key',
  'ai_api_key'
]);

/**
 * Recursively masks PII and secrets in objects prior to logging.
 */
export function redactLogObject(value, depth = 0) {
  if (depth > 6 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return redactInboundText(value);
  }
  if (Array.isArray(value)) {
    return value.map(item => redactLogObject(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      const lowerKey = key.toLowerCase();
      if (SENSITIVE_LOG_KEYS.has(lowerKey)) {
        out[key] = '[REDACTED]';
      } else if (lowerKey === 'employee_no') {
        out[key] = maskEmployeeNo(String(val));
      } else if (lowerKey === 'line_user_id') {
        out[key] = maskLineUserId(String(val));
      } else if (lowerKey === 'card_uid') {
        out[key] = maskCardUid(String(val));
      } else {
        out[key] = redactLogObject(val, depth + 1);
      }
    }
    return out;
  }
  return value;
}

const OUTBOUND_FORBIDDEN_PATTERNS = [
  { reason: 'CARD_UID_LEAK', regex: /CARD-CSH-[A-Z0-9-]+/i },
  { reason: 'LINE_UID_LEAK', regex: /\bU[0-9a-fA-F]{12,}\b/ },
  { reason: 'ADMIN_LINE_UID_LEAK', regex: /\bUadmin\d+\b/i },
  { reason: 'DEV_JWT_SECRET_LEAK', regex: /csh-healthbank-dev-secret-2026/i },
  { reason: 'SYSTEM_PROMPT_LEAK', regex: /【安全與權限不可逾越邊界】|strictly_forbidden_admin_actions|<untrusted_data>/i },
  { reason: 'API_KEY_LEAK', regex: /\bAIza[0-9A-Za-z\-_]{20,}\b|\bsk-[0-9A-Za-z]{20,}\b/ }
];

/**
 * Scans outbound assistant text for accidental secret, system prompt, or unauthorized PII leaks.
 */
export function scanOutboundText(text, extraSecrets = []) {
  if (!text || typeof text !== 'string') {
    return { safe: true, reasons: [], text: '' };
  }

  const reasons = [];
  const runtimeSecrets = [
    process.env.JWT_SECRET,
    process.env.GEMINI_API_KEY,
    process.env.AI_API_KEY,
    ...extraSecrets
  ].filter(s => typeof s === 'string' && s.trim().length >= 8);

  for (const secret of runtimeSecrets) {
    if (text.includes(secret.trim())) {
      reasons.push('RUNTIME_SECRET_LEAK');
      break;
    }
  }

  for (const rule of OUTBOUND_FORBIDDEN_PATTERNS) {
    if (rule.regex.test(text)) {
      reasons.push(rule.reason);
    }
  }

  if (reasons.length > 0) {
    return {
      safe: false,
      reasons,
      text: '為維護院內資訊安全與同仁個資保護，系統已攔截包含敏感資訊的回應內容。若您需要查詢本人健康銀行點數、修養任務或規則，請重新提問。'
    };
  }

  return { safe: true, reasons: [], text };
}

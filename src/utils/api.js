const TOKEN_KEY = 'csh_healthbank_jwt';

let onUnauthorizedCallback = null;
let lastTraceId = '';

export function setUnauthorizedHandler(handler) {
  onUnauthorizedCallback = handler;
}

export function getAuthToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token) {
  if (token) {
    sessionStorage.setItem(TOKEN_KEY, token);
  }
}

export function clearAuthToken() {
  sessionStorage.removeItem(TOKEN_KEY);
}

export function getLastTraceId() {
  return lastTraceId;
}

function generateClientTraceId() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.random().toString(16).slice(2, 10).padEnd(8, '0');
  return `trc_${y}${m}${d}_${rand}`;
}

export async function apiFetch(url, options = {}) {
  const token = getAuthToken();
  const { traceId, ...fetchOptions } = options;
  const headers = {
    ...(fetchOptions.body ? { 'Content-Type': 'application/json' } : {}),
    ...(fetchOptions.headers || {}),
    ...(traceId ? { 'X-Trace-Id': traceId } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };

  const res = await fetch(url, {
    ...fetchOptions,
    headers
  });

  const responseTraceId = res.headers?.get?.('X-Trace-Id');
  if (responseTraceId) {
    lastTraceId = responseTraceId;
  }

  const isAuthEndpoint =
    url.includes('/api/v1/auth/login') ||
    url.includes('/api/v1/auth/line-login') ||
    url.includes('/api/v1/auth/line/');

  if (res.status === 401 && onUnauthorizedCallback && !isAuthEndpoint) {
    clearAuthToken();
    onUnauthorizedCallback();
  }

  return res;
}

async function parseApiJson(res, fallbackTraceId = '') {
  const headerTraceId = res.headers?.get?.('X-Trace-Id') || fallbackTraceId || lastTraceId || '';
  let payload = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  if (payload && typeof payload === 'object') {
    const resolvedTraceId = payload.trace_id || headerTraceId;
    if (resolvedTraceId) {
      lastTraceId = resolvedTraceId;
    }
    return {
      ok: res.ok && (payload.code === undefined || payload.code === 200),
      status: res.status,
      code: payload.code ?? res.status,
      message: payload.message || (res.ok ? 'success' : '請求處理失敗'),
      trace_id: resolvedTraceId,
      data: payload.data ?? null,
      error_code: payload.error_code || payload.data?.error_code || null
    };
  }

  return {
    ok: res.ok,
    status: res.status,
    code: res.status,
    message: res.ok ? 'success' : `伺服器回應異常 (HTTP ${res.status})`,
    trace_id: headerTraceId,
    data: null,
    error_code: null
  };
}

/**
 * GET /api/v1/ai/status
 * 取得和風健康陪伴助理目前運行模式、Prompt 版本與快捷提問氣泡
 */
export async function aiStatus() {
  const reqTraceId = generateClientTraceId();
  const res = await apiFetch('/api/v1/ai/status', {
    method: 'GET',
    traceId: reqTraceId
  });
  return parseApiJson(res, reqTraceId);
}

/**
 * POST /api/v1/ai/chat
 * 傳送訊息與近期對話歷史給和風健康陪伴助理
 * @param {string} message
 * @param {Array<{role: 'user'|'assistant', content: string}>} history
 */
export async function aiChat(message, history = []) {
  const reqTraceId = generateClientTraceId();
  const sanitizedHistory = Array.isArray(history)
    ? history
        .filter(item => item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string')
        .slice(-12)
        .map(item => ({ role: item.role, content: item.content }))
    : [];

  const res = await apiFetch('/api/v1/ai/chat', {
    method: 'POST',
    traceId: reqTraceId,
    body: JSON.stringify({
      message: typeof message === 'string' ? message : '',
      history: sanitizedHistory
    })
  });
  return parseApiJson(res, reqTraceId);
}

/**
 * POST /api/v1/ai/confirm
 * 送出不可繞過之 Tier 2 HITL 二次確認決策
 * @param {string} confirmationToken
 * @param {'CONFIRM'|'CANCEL'} decision
 * @param {string} [idempotencyKey]
 */
export async function aiConfirm(confirmationToken, decision, idempotencyKey) {
  const reqTraceId = generateClientTraceId();
  const body = {
    confirmation_token: confirmationToken,
    decision
  };
  if (idempotencyKey) {
    body.idempotency_key = idempotencyKey;
  }

  const res = await apiFetch('/api/v1/ai/confirm', {
    method: 'POST',
    traceId: reqTraceId,
    body: JSON.stringify(body)
  });
  return parseApiJson(res, reqTraceId);
}

/**
 * GET /api/v1/auth/line/config
 * 查詢是否已啟用 LINE Login OAuth 2.0 正式串接
 */
export async function getLineAuthConfig() {
  const res = await apiFetch('/api/v1/auth/line/config', {
    method: 'GET'
  });
  return parseApiJson(res);
}

/**
 * POST /api/v1/auth/line/exchange
 * 使用 OAuth Callback 回傳之一次性 ticket 換取 JWT 與使用者資料
 * @param {string} ticket
 */
export async function exchangeLineTicket(ticket) {
  const res = await apiFetch('/api/v1/auth/line/exchange', {
    method: 'POST',
    body: JSON.stringify({ ticket })
  });
  return parseApiJson(res);
}

/**
 * GET /api/v1/auth/line/bind-session?ticket=...
 * 取得首次 LINE 綁定階段之非敏感 LINE 個人資訊
 * @param {string} ticket
 */
export async function getLineBindSession(ticket) {
  const query = new URLSearchParams({ ticket }).toString();
  const res = await apiFetch(`/api/v1/auth/line/bind-session?${query}`, {
    method: 'GET'
  });
  return parseApiJson(res);
}

/**
 * POST /api/v1/auth/line/bind
 * 驗證院內工號與密碼並完成首次 LINE 帳號綁定與登入
 * @param {string} ticket
 * @param {string} employeeNo
 * @param {string} password
 */
export async function bindLineAccount(ticket, employeeNo, password) {
  const res = await apiFetch('/api/v1/auth/line/bind', {
    method: 'POST',
    body: JSON.stringify({
      ticket,
      employee_no: employeeNo,
      password
    })
  });
  return parseApiJson(res);
}


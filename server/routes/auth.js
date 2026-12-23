import crypto from 'crypto';
import express from 'express';
import db from '../db.js';
import { signUserToken, sanitizeUser, requireAuth } from '../middleware/auth.js';

const router = express.Router();

const DEFAULT_DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'csh1234';

// LINE Login OAuth 2.0 endpoints & TTL constants
const LINE_AUTHORIZE_ENDPOINT = 'https://access.line.me/oauth2/v2.1/authorize';
const LINE_TOKEN_ENDPOINT = 'https://api.line.me/oauth2/v2.1/token';
const LINE_PROFILE_ENDPOINT = 'https://api.line.me/v2/profile';

const OAUTH_STATE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const LINE_LOGIN_TICKET_TTL_MS = 60 * 1000; // 60 seconds
const LINE_BIND_TICKET_TTL_MS = 5 * 60 * 1000; // 5 minutes
const LINE_HTTP_TIMEOUT_MS = 10000; // 10 seconds

// In-memory one-time stores (single-instance; replaceable with Redis for multi-instance deployment)
const oauthStateStore = new Map();
const lineTicketStore = new Map();
const lineBindTicketStore = new Map();

function purgeExpiredEntries(store) {
  const now = Date.now();
  for (const [key, value] of store.entries()) {
    if (!value || now > value.expiresAt) {
      store.delete(key);
    }
  }
}

const cleanupInterval = setInterval(() => {
  purgeExpiredEntries(oauthStateStore);
  purgeExpiredEntries(lineTicketStore);
  purgeExpiredEntries(lineBindTicketStore);
}, 60 * 1000);
if (typeof cleanupInterval.unref === 'function') {
  cleanupInterval.unref();
}

function getLineOAuthConfig() {
  const channelId = (process.env.LINE_CHANNEL_ID || '').trim();
  const channelSecret = (process.env.LINE_CHANNEL_SECRET || '').trim();
  const railwayDomain = (process.env.RAILWAY_PUBLIC_DOMAIN || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const railwayOrigin = railwayDomain ? `https://${railwayDomain}` : '';

  const callbackUrl = (
    process.env.LINE_CALLBACK_URL ||
    (railwayOrigin ? `${railwayOrigin}/api/v1/auth/line/callback` : 'http://localhost:8080/api/v1/auth/line/callback')
  ).trim();
  const frontendUrl = (
    process.env.FRONTEND_URL ||
    railwayOrigin ||
    'http://localhost:5173'
  )
    .trim()
    .replace(/\/+$/, '');
  const oauthEnabled = Boolean(channelId && channelSecret);

  return {
    channelId,
    channelSecret,
    callbackUrl,
    frontendUrl,
    oauthEnabled
  };
}

function maskLineUserId(lineUserId) {
  if (!lineUserId || typeof lineUserId !== 'string') return '****';
  const trimmed = lineUserId.trim();
  if (trimmed.length <= 5) return `${trimmed.slice(0, 1)}****`;
  return `${trimmed.slice(0, 1)}****${trimmed.slice(-4)}`;
}

function buildFrontendRedirect(frontendUrl, params) {
  const query = new URLSearchParams(params);
  return `${frontendUrl}/?${query.toString()}`;
}

// GET /api/v1/auth/demo-accounts - List non-sensitive account info for quick demo login (disabled in production)
router.get('/demo-accounts', (req, res) => {
  if (process.env.NODE_ENV === 'production') {
    return res.json({
      code: 200,
      message: 'production mode',
      data: []
    });
  }

  const accounts = db.data.users
    .filter(u => u.is_active)
    .map(u => ({
      employee_no: u.employee_no,
      name: u.name,
      dept_code: u.dept_code,
      role: u.role,
      line_user_id: u.line_user_id
    }));

  return res.json({
    code: 200,
    message: 'success',
    data: accounts
  });
});

// POST /api/v1/auth/login - Employee No + Password login (Active Directory / Employee Credential)
router.post('/login', (req, res) => {
  try {
    const { employee_no, password } = req.body || {};

    if (!employee_no || !password) {
      return res.status(400).json({
        code: 400,
        message: '請輸入員工工號與登入密碼'
      });
    }

    const normalizedEmpNo = String(employee_no).trim().toUpperCase();
    const user = db.data.users.find(
      u => u.employee_no.toUpperCase() === normalizedEmpNo
    );

    if (!user) {
      return res.status(401).json({
        code: 401,
        message: `查無員工工號「${normalizedEmpNo}」`
      });
    }

    if (!user.is_active) {
      return res.status(403).json({
        code: 403,
        message: '此員工帳號已停用，請洽職安衛室或人資課'
      });
    }

    const expectedPassword = user.password || DEFAULT_DEMO_PASSWORD;
    if (String(password) !== expectedPassword) {
      return res.status(401).json({
        code: 401,
        message: '登入密碼錯誤，請再確認一次'
      });
    }

    const token = signUserToken(user);
    return res.json({
      code: 200,
      message: `歡迎回來，${user.name}`,
      data: {
        token,
        user: sanitizeUser(user)
      }
    });
  } catch (err) {
    return res.status(500).json({ code: 500, message: err.message });
  }
});

// ==============================================================================
// LINE Login OAuth 2.0 Authorization Code Flow & One-Time Ticket Binding
// ==============================================================================

// GET /api/v1/auth/line/config - Expose non-sensitive LINE OAuth configuration status
router.get('/line/config', (req, res) => {
  const { oauthEnabled, callbackUrl } = getLineOAuthConfig();
  const isProduction = process.env.NODE_ENV === 'production';
  return res.json({
    code: 200,
    message: 'success',
    data: {
      oauth_enabled: oauthEnabled,
      callback_url: callbackUrl,
      mode: oauthEnabled ? 'oauth' : isProduction ? 'disabled' : 'demo',
      is_production: isProduction
    }
  });
});

// GET /api/v1/auth/line/authorize - Initiate LINE Login OAuth 2.0 flow
router.get('/line/authorize', (req, res) => {
  const { channelId, callbackUrl, oauthEnabled } = getLineOAuthConfig();

  if (!oauthEnabled) {
    return res.status(503).json({
      code: 503,
      message:
        '尚未設定 LINE Login OAuth 憑證（LINE_CHANNEL_ID / LINE_CHANNEL_SECRET），請於 .env 完成設定後再試，或改用示範帳號登入。'
    });
  }

  purgeExpiredEntries(oauthStateStore);

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(16).toString('hex');
  const now = Date.now();

  oauthStateStore.set(state, {
    nonce,
    createdAt: now,
    expiresAt: now + OAUTH_STATE_TTL_MS
  });

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: channelId,
    redirect_uri: callbackUrl,
    state,
    scope: 'profile openid',
    nonce
  });
  const authorizeUrl = `${LINE_AUTHORIZE_ENDPOINT}?${params.toString()}`;

  if (req.query?.format === 'json') {
    return res.json({
      code: 200,
      message: 'success',
      data: {
        authorize_url: authorizeUrl
      }
    });
  }

  return res.redirect(authorizeUrl);
});

// GET /api/v1/auth/line/callback - Handle LINE OAuth 2.0 callback
router.get('/line/callback', async (req, res) => {
  const { channelId, channelSecret, callbackUrl, frontendUrl, oauthEnabled } = getLineOAuthConfig();

  if (!oauthEnabled) {
    return res.redirect(
      buildFrontendRedirect(frontendUrl, { line_error: 'OAUTH_NOT_CONFIGURED' })
    );
  }

  try {
    const { code, state, error, error_description: errorDescription } = req.query || {};

    if (error) {
      const reason = errorDescription ? `${error}: ${errorDescription}` : String(error);
      return res.redirect(buildFrontendRedirect(frontendUrl, { line_error: reason }));
    }

    if (!code || !state) {
      return res.redirect(
        buildFrontendRedirect(frontendUrl, { line_error: 'MISSING_CODE_OR_STATE' })
      );
    }

    // Validate and immediately consume one-time state (anti-CSRF & anti-replay)
    purgeExpiredEntries(oauthStateStore);
    const stateKey = String(state);
    const stateRecord = oauthStateStore.get(stateKey);
    oauthStateStore.delete(stateKey);

    if (!stateRecord || Date.now() > stateRecord.expiresAt) {
      return res.redirect(
        buildFrontendRedirect(frontendUrl, { line_error: 'INVALID_OR_EXPIRED_STATE' })
      );
    }

    // Exchange authorization code for access_token
    const tokenBody = new URLSearchParams({
      grant_type: 'authorization_code',
      code: String(code),
      redirect_uri: callbackUrl,
      client_id: channelId,
      client_secret: channelSecret
    });

    const tokenRes = await fetch(LINE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: tokenBody.toString(),
      signal: AbortSignal.timeout(LINE_HTTP_TIMEOUT_MS)
    });

    if (!tokenRes.ok) {
      console.warn(`[LINE OAuth] Token exchange failed with HTTP ${tokenRes.status}`);
      return res.redirect(
        buildFrontendRedirect(frontendUrl, { line_error: 'TOKEN_EXCHANGE_FAILED' })
      );
    }

    const tokenData = await tokenRes.json();
    const accessToken = tokenData?.access_token;
    if (!accessToken) {
      return res.redirect(
        buildFrontendRedirect(frontendUrl, { line_error: 'TOKEN_EXCHANGE_FAILED' })
      );
    }

    // Retrieve verified LINE profile using access_token
    const profileRes = await fetch(LINE_PROFILE_ENDPOINT, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`
      },
      signal: AbortSignal.timeout(LINE_HTTP_TIMEOUT_MS)
    });

    if (!profileRes.ok) {
      console.warn(`[LINE OAuth] Profile fetch failed with HTTP ${profileRes.status}`);
      return res.redirect(
        buildFrontendRedirect(frontendUrl, { line_error: 'PROFILE_FETCH_FAILED' })
      );
    }

    const profileData = await profileRes.json();
    const { userId, displayName, pictureUrl } = profileData || {};
    if (!userId) {
      return res.redirect(
        buildFrontendRedirect(frontendUrl, { line_error: 'PROFILE_INVALID' })
      );
    }

    const user = db.data.users.find(u => u.line_user_id === userId);
    const now = Date.now();

    if (user) {
      if (!user.is_active) {
        return res.redirect(
          buildFrontendRedirect(frontendUrl, { line_error: 'ACCOUNT_DISABLED' })
        );
      }

      // Bound & active: issue 60s one-time opaque ticket (never expose JWT or line_user_id in URL)
      purgeExpiredEntries(lineTicketStore);
      const ticket = crypto.randomBytes(32).toString('hex');
      lineTicketStore.set(ticket, {
        userId: user.id,
        lineUserId: userId,
        lineProfile: {
          display_name: displayName || user.name,
          picture_url: pictureUrl || null
        },
        createdAt: now,
        expiresAt: now + LINE_LOGIN_TICKET_TTL_MS
      });

      return res.redirect(buildFrontendRedirect(frontendUrl, { line_ticket: ticket }));
    }

    // Not yet bound: issue 5-minute one-time bind ticket
    purgeExpiredEntries(lineBindTicketStore);
    const bindTicket = crypto.randomBytes(32).toString('hex');
    lineBindTicketStore.set(bindTicket, {
      line_user_id: userId,
      display_name: displayName || 'LINE 使用者',
      picture_url: pictureUrl || null,
      createdAt: now,
      expiresAt: now + LINE_BIND_TICKET_TTL_MS
    });

    return res.redirect(buildFrontendRedirect(frontendUrl, { line_bind_ticket: bindTicket }));
  } catch (err) {
    console.error('[LINE OAuth] Callback error:', err?.message || err);
    return res.redirect(
      buildFrontendRedirect(frontendUrl, { line_error: 'OAUTH_CALLBACK_ERROR' })
    );
  }
});

// POST /api/v1/auth/line/exchange - Consume one-time line_ticket and issue JWT
router.post('/line/exchange', (req, res) => {
  try {
    const { ticket } = req.body || {};

    if (!ticket || typeof ticket !== 'string' || !ticket.trim()) {
      return res.status(400).json({
        code: 400,
        message: '缺少一次性 LINE 登入票券 (ticket)'
      });
    }

    purgeExpiredEntries(lineTicketStore);
    const ticketKey = ticket.trim();
    const record = lineTicketStore.get(ticketKey);
    // Immediately consume to prevent replay
    lineTicketStore.delete(ticketKey);

    if (!record || Date.now() > record.expiresAt) {
      return res.status(400).json({
        code: 400,
        message: 'LINE 登入票券無效或已過期，請重新進行 LINE 登入'
      });
    }

    const user = db.data.users.find(u => u.id === record.userId);
    if (!user || !user.is_active) {
      return res.status(403).json({
        code: 403,
        message: '此員工帳號不存在或已停用，請洽職安衛室或人資課'
      });
    }

    const token = signUserToken(user);
    const maskedLineUid = maskLineUserId(record.lineUserId);

    db.addAuditLog({
      actor: `${user.employee_no} (${user.name})`,
      action: 'LINE_OAUTH_LOGIN',
      targetType: 'USER',
      targetId: user.employee_no,
      reason: `LINE Login OAuth 2.0 單一登入成功（LINE UID: ${maskedLineUid}）`,
      afterVal: {
        employee_no: user.employee_no,
        masked_line_user_id: maskedLineUid,
        display_name: record.lineProfile?.display_name || null
      },
      traceId: req.traceId
    });

    return res.json({
      code: 200,
      message: `LINE 帳號登入成功，歡迎回來，${user.name}`,
      data: {
        token,
        user: sanitizeUser(user),
        line_profile: record.lineProfile
      }
    });
  } catch (err) {
    return res.status(500).json({ code: 500, message: err.message });
  }
});

// GET /api/v1/auth/line/bind-session - Fetch non-sensitive LINE info for pending bind ticket
router.get('/line/bind-session', (req, res) => {
  const rawTicket = req.query?.ticket;
  if (!rawTicket || typeof rawTicket !== 'string' || !rawTicket.trim()) {
    return res.status(400).json({
      code: 400,
      message: '缺少綁定工作階段票券 (ticket)'
    });
  }

  purgeExpiredEntries(lineBindTicketStore);
  const ticketKey = rawTicket.trim();
  const record = lineBindTicketStore.get(ticketKey);

  if (!record || Date.now() > record.expiresAt) {
    if (record) lineBindTicketStore.delete(ticketKey);
    return res.status(400).json({
      code: 400,
      message: 'LINE 綁定工作階段無效或已過期，請重新進行 LINE 登入'
    });
  }

  return res.json({
    code: 200,
    message: 'success',
    data: {
      display_name: record.display_name,
      picture_url: record.picture_url,
      expires_at: new Date(record.expiresAt).toISOString()
    }
  });
});

// POST /api/v1/auth/line/bind - Verify employee credentials & bind LINE account
router.post('/line/bind', (req, res) => {
  try {
    const { ticket, employee_no, password } = req.body || {};

    if (!ticket || typeof ticket !== 'string' || !ticket.trim()) {
      return res.status(400).json({
        code: 400,
        message: '缺少 LINE 綁定票券 (ticket)'
      });
    }

    if (!employee_no || !password) {
      return res.status(400).json({
        code: 400,
        message: '請輸入員工工號與登入密碼以完成 LINE 帳號綁定'
      });
    }

    purgeExpiredEntries(lineBindTicketStore);
    const ticketKey = ticket.trim();
    const record = lineBindTicketStore.get(ticketKey);

    if (!record || Date.now() > record.expiresAt) {
      if (record) lineBindTicketStore.delete(ticketKey);
      return res.status(400).json({
        code: 400,
        message: 'LINE 綁定票券無效或已過期，請重新進行 LINE 登入'
      });
    }

    const normalizedEmpNo = String(employee_no).trim().toUpperCase();
    let user = db.data.users.find(
      u => u.employee_no.toUpperCase() === normalizedEmpNo
    );

    // Ensure this line_user_id is not already occupied by another active account
    const conflictUser = db.data.users.find(
      u => u.line_user_id === record.line_user_id && u.is_active && (!user || u.id !== user.id)
    );
    if (conflictUser) {
      return res.status(409).json({
        code: 409,
        message: '此 LINE 帳號已綁定其他啟用中的帳號，請洽職安衛室或資訊室協助處理'
      });
    }

    const maskedLineUid = maskLineUserId(record.line_user_id);
    let isNewAccount = false;

    if (!user) {
      // Allow non-pre-registered / guest / new employee IDs to self-register as STAFF and bind LINE
      if (!/^[A-Z0-9_-]{2,32}$/.test(normalizedEmpNo)) {
        return res.status(400).json({
          code: 400,
          message: '帳號 / 工號格式僅允許 2～32 碼英數字、底線或連字號'
        });
      }
      if (String(password).length < 4) {
        return res.status(400).json({
          code: 400,
          message: '首次建立帳號請設定至少 4 碼的登入密碼'
        });
      }

      const now = new Date().toISOString();
      const newUserId = crypto.randomUUID();
      const customName = req.body?.name ? String(req.body.name).trim() : '';
      const customDept = req.body?.dept_code ? String(req.body.dept_code).trim() : '';

      user = {
        id: newUserId,
        employee_no: normalizedEmpNo,
        line_user_id: record.line_user_id,
        card_uid: null,
        name: customName || record.display_name || normalizedEmpNo,
        dept_code: customDept || 'LINE 綁定會員',
        role: 'STAFF',
        password: String(password),
        is_active: true,
        created_at: now,
        updated_at: now
      };

      db.data.users.push(user);
      db.data.tree_status[newUserId] = {
        user_id: newUserId,
        companion_type: 'BAMBOO',
        has_reached_lv5: false,
        current_level: 1,
        total_exp: 0,
        pending_dew: 2,
        last_watered_at: null,
        updated_at: now
      };
      db.data.habits_status[newUserId] = {
        vegetarian_today: false,
        vegetarian_time: null,
        gym_today: false,
        gym_time: null,
        education_enrolled: false,
        checkup_completed: false,
        cancer_screen_completed: false
      };
      db.save();

      isNewAccount = true;
      lineBindTicketStore.delete(ticketKey);

      db.addAuditLog({
        actor: `${user.employee_no} (${user.name})`,
        action: 'LINE_SELF_REGISTER_AND_BIND',
        targetType: 'USER',
        targetId: user.employee_no,
        reason: `首次以 LINE OAuth 自助建立帳號 ${user.employee_no} 並完成綁定（LINE UID: ${maskedLineUid}）`,
        beforeVal: null,
        afterVal: {
          employee_no: user.employee_no,
          name: user.name,
          dept_code: user.dept_code,
          role: user.role,
          masked_line_user_id: maskedLineUid
        },
        traceId: req.traceId
      });
    } else {
      if (!user.is_active) {
        return res.status(403).json({
          code: 403,
          message: '此員工帳號已停用，無法進行 LINE 綁定，請洽職安衛室或人資課'
        });
      }

      const expectedPassword = user.password || DEFAULT_DEMO_PASSWORD;
      if (String(password) !== expectedPassword) {
        return res.status(401).json({
          code: 401,
          message: '登入密碼錯誤，請再確認一次'
        });
      }

      const previousMaskedLineUid = user.line_user_id ? maskLineUserId(user.line_user_id) : null;
      user.line_user_id = record.line_user_id;
      user.updated_at = new Date().toISOString();
      db.save();

      // Consume bind ticket once binding succeeds
      lineBindTicketStore.delete(ticketKey);

      db.addAuditLog({
        actor: `${user.employee_no} (${user.name})`,
        action: 'LINE_ACCOUNT_BOUND',
        targetType: 'USER',
        targetId: user.employee_no,
        reason: `員工工號 ${user.employee_no} 透過 LINE OAuth 完成首次帳號綁定（LINE UID: ${maskedLineUid}）`,
        beforeVal: { masked_line_user_id: previousMaskedLineUid },
        afterVal: {
          employee_no: user.employee_no,
          masked_line_user_id: maskedLineUid,
          display_name: record.display_name
        },
        traceId: req.traceId
      });
    }

    const token = signUserToken(user);
    return res.json({
      code: 200,
      message: isNewAccount
        ? `已為您建立帳號 ${user.employee_no} 並完成 LINE 綁定，歡迎加入，${user.name}`
        : `LINE 帳號已成功綁定工號 ${user.employee_no}，歡迎回來，${user.name}`,
      data: {
        token,
        user: sanitizeUser(user),
        is_new_account: isNewAccount,
        line_profile: {
          display_name: record.display_name,
          picture_url: record.picture_url
        }
      }
    });
  } catch (err) {
    return res.status(500).json({ code: 500, message: err.message });
  }
});

// POST /api/v1/auth/line-login - Legacy/Demo LINE LIFF login (always blocked in production)
router.post('/line-login', (req, res) => {
  try {
    if (process.env.NODE_ENV === 'production') {
      return res.status(403).json({
        code: 403,
        message:
          '正式環境禁止使用未驗簽模擬登入端點，請改由 LINE Login OAuth 2.0 (/api/v1/auth/line/authorize) 登入'
      });
    }

    const { line_user_id, employee_no } = req.body || {};

    if (!line_user_id && !employee_no) {
      return res.status(400).json({
        code: 400,
        message: '缺少 LINE UID 或員工工號'
      });
    }

    let user = line_user_id
      ? db.data.users.find(u => u.line_user_id === line_user_id)
      : null;

    // Bind LINE UID to employee_no if not already linked
    if (!user && employee_no) {
      const normalizedEmpNo = String(employee_no).trim().toUpperCase();
      user = db.data.users.find(u => u.employee_no.toUpperCase() === normalizedEmpNo);
      if (!user) {
        return res.status(404).json({
          code: 404,
          message: `查無員工工號「${normalizedEmpNo}」，無法進行 LINE 綁定`
        });
      }
      if (line_user_id) {
        user.line_user_id = line_user_id;
        user.updated_at = new Date().toISOString();
        db.save();
      }
    }

    if (!user || !user.is_active) {
      return res.status(401).json({
        code: 401,
        message: 'LINE 帳號尚未綁定院內員工證號或已停用'
      });
    }

    const token = signUserToken(user);
    return res.json({
      code: 200,
      message: `LINE LIFF 單一登入成功：${user.name}`,
      data: {
        token,
        user: sanitizeUser(user)
      }
    });
  } catch (err) {
    return res.status(500).json({ code: 500, message: err.message });
  }
});

// GET /api/v1/auth/me - Validate current JWT session
router.get('/me', requireAuth, (req, res) => {
  return res.json({
    code: 200,
    message: 'success',
    data: sanitizeUser(req.user)
  });
});

export default router;


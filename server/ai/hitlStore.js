import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { getHitlTokenTtlSeconds } from './promptLoader.js';

export class HitlTokenError extends Error {
  constructor(message, statusCode = 400, errorCode = 'HITL_ERROR') {
    super(message);
    this.name = 'HitlTokenError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
  }
}

class HitlStore {
  constructor() {
    this.tokens = new Map();
  }

  purgeExpired() {
    const now = Date.now();
    for (const [token, record] of this.tokens.entries()) {
      const exp = Date.parse(record.expires_at);
      // Keep expired records for 1 hour so explicit 400/TOKEN_EXPIRED can be returned, then clean up
      if (now - exp > 60 * 60 * 1000) {
        this.tokens.delete(token);
      }
    }
  }

  createDraft({ userId, actionType, payload, traceId }) {
    this.purgeExpired();
    const ttlSeconds = getHitlTokenTtlSeconds();
    const id = uuidv4();
    const confirmationToken = `csh_hitl_${id}`;
    const createdAt = new Date();
    const expiresAt = new Date(createdAt.getTime() + ttlSeconds * 1000);
    const payloadHash = crypto
      .createHash('sha256')
      .update(JSON.stringify(payload || {}))
      .digest('hex');

    const record = {
      confirmation_token: confirmationToken,
      user_id: userId,
      action_type: actionType,
      tier: 'TIER_2',
      payload,
      payload_hash: payloadHash,
      idempotency_key: `HITL-${actionType}-${id.slice(0, 12)}`,
      trace_id: traceId || null,
      status: 'PENDING',
      created_at: createdAt.toISOString(),
      expires_at: expiresAt.toISOString(),
      resolved_at: null
    };

    this.tokens.set(confirmationToken, record);
    return record;
  }

  getDraft(token) {
    return this.tokens.get(token) || null;
  }

  /**
   * Atomically validates ownership, pending state, and TTL, then transitions to PROCESSING.
   */
  claimForProcessing(token, userId) {
    const record = this.tokens.get(token);
    if (!record) {
      throw new HitlTokenError('找不到對應的確認憑證（confirmation_token 無效或不存在）', 404, 'TOKEN_NOT_FOUND');
    }

    if (record.user_id !== userId) {
      throw new HitlTokenError(
        '權限拒絕：此確認憑證不屬於目前登入帳號，禁止跨帳號操作',
        403,
        'TOKEN_OWNER_MISMATCH'
      );
    }

    if (record.status !== 'PENDING') {
      throw new HitlTokenError(
        `此確認憑證已處理或失效（目前狀態：${record.status}），請勿重複送出`,
        409,
        'TOKEN_ALREADY_RESOLVED'
      );
    }

    if (Date.now() > Date.parse(record.expires_at)) {
      record.status = 'EXPIRED';
      record.resolved_at = new Date().toISOString();
      throw new HitlTokenError('此確認憑證已超過 5 分鐘有效期限，請重新發起申請', 400, 'TOKEN_EXPIRED');
    }

    record.status = 'PROCESSING';
    return record;
  }

  markConfirmed(token) {
    const record = this.tokens.get(token);
    if (record) {
      record.status = 'CONFIRMED';
      record.resolved_at = new Date().toISOString();
    }
    return record;
  }

  markFailed(token) {
    const record = this.tokens.get(token);
    if (record) {
      record.status = 'FAILED';
      record.resolved_at = new Date().toISOString();
    }
    return record;
  }

  cancelDraft(token, userId) {
    const record = this.tokens.get(token);
    if (!record) {
      throw new HitlTokenError('找不到對應的確認憑證', 404, 'TOKEN_NOT_FOUND');
    }
    if (record.user_id !== userId) {
      throw new HitlTokenError('權限拒絕：此確認憑證不屬於目前登入帳號', 403, 'TOKEN_OWNER_MISMATCH');
    }
    if (record.status !== 'PENDING') {
      throw new HitlTokenError(
        `此確認憑證已無法取消（目前狀態：${record.status}）`,
        409,
        'TOKEN_ALREADY_RESOLVED'
      );
    }
    record.status = 'CANCELLED';
    record.resolved_at = new Date().toISOString();
    return record;
  }
}

export const hitlStore = new HitlStore();
export default hitlStore;

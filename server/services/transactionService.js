import { v4 as uuidv4 } from 'uuid';
import db, { getTreeLevelInfo, COMPANION_DEFINITIONS, ALLOWED_COMPANIONS } from '../db.js';

export class DomainTransactionError extends Error {
  constructor(message, statusCode = 400, errorCode = 'TRANSACTION_ERROR') {
    super(message);
    this.name = 'DomainTransactionError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
  }
}

export const CHARITY_BENEFICIARY = '財團法人南投縣私立前山社會福利慈善事業基金會';

/**
 * Deterministic Tier 2 execution: Qianshan Foundation 1:2 matching charity donation.
 */
export function executeCharityDonation({
  userId,
  projectCode = 'QIAN_SHAN_2026',
  pointsToDonate = 100,
  idempotencyKey = null,
  traceId = null,
  actor = null,
  hitlTokenPrefix = null
}) {
  const user = db.getUser(userId);
  if (!user) {
    throw new DomainTransactionError('找不到對應員工帳號', 404, 'USER_NOT_FOUND');
  }

  const pointsNum = Number(pointsToDonate);
  if (!Number.isInteger(pointsNum) || pointsNum <= 0 || pointsNum % 100 !== 0) {
    throw new DomainTransactionError(
      '前山基金會專案每次捐贈需以 100 點為單位',
      400,
      'INVALID_DONATION_UNIT'
    );
  }

  const currentBalance = db.getUserBalance(user.id);
  if (currentBalance < pointsNum) {
    throw new DomainTransactionError(
      `點數餘額不足！目前餘額：${currentBalance} pt，需要：${pointsNum} pt`,
      400,
      'INSUFFICIENT_BALANCE'
    );
  }

  const matchingRatio = 2; // 100 pt -> NT$ 200
  const matchingFund = pointsNum * matchingRatio;
  const txDate = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  const transactionId = `TX-${txDate}-${randomSuffix}`;
  const resolvedKey = idempotencyKey || `CHARITY-${user.id}-${Date.now()}-${randomSuffix}`;

  const { newBalance } = db.addLedgerEntry({
    userId: user.id,
    transactionType: 'CHARITY_DONATE',
    points: -pointsNum,
    idempotencyKey: resolvedKey,
    sourceRefId: transactionId,
    notes: `南投縣私立前山社會福利慈善事業基金會 愛心加成捐贈 (醫院加碼代捐 NT$ ${matchingFund} 元)`
  });

  const nowIso = new Date().toISOString();
  const redemptionRecord = {
    id: uuidv4(),
    user_id: user.id,
    type: 'CHARITY_DONATION',
    item_name: '前山基金會・弱勢關懷加成捐贈',
    deducted_points: pointsNum,
    actual_cash_value: matchingFund,
    qr_voucher_code: transactionId,
    status: 'DONATED',
    used_at: nowIso,
    created_at: nowIso,
    metadata: {
      beneficiary: CHARITY_BENEFICIARY,
      project_code: projectCode,
      matching_fund: matchingFund,
      donor_name: user.name,
      employee_no: user.employee_no,
      ...(hitlTokenPrefix ? { hitl_token_prefix: hitlTokenPrefix } : {})
    }
  };

  db.data.redemptions.push(redemptionRecord);
  db.save();

  db.addNotification({
    title: '喜捨成蔭・前山善行結善緣',
    message: `感謝您呈獻 ${pointsNum} pt！竹山秀傳已為您加碼代捐 NT$ ${matchingFund} 元予前山基金會。`,
    type: 'charity'
  });

  if (hitlTokenPrefix || traceId) {
    db.addAuditLog({
      actor: actor || `${user.name} (${user.employee_no})`,
      action: hitlTokenPrefix ? 'HITL_CHARITY_DONATE' : 'CHARITY_DONATE',
      targetType: 'CHARITY_DONATION',
      targetId: transactionId,
      reason: hitlTokenPrefix
        ? `員工透過 AI 助理 HITL 確認 (${hitlTokenPrefix}) 捐贈 ${pointsNum} pt，醫院配對 NT$ ${matchingFund}`
        : `員工捐贈 ${pointsNum} pt，醫院配對 NT$ ${matchingFund}`,
      beforeVal: { balance: currentBalance },
      afterVal: { balance: newBalance, donated_points: pointsNum, matching_fund: matchingFund },
      traceId
    });
  }

  return {
    transaction_id: transactionId,
    donated_points: pointsNum,
    hospital_matching_fund: matchingFund,
    beneficiary: CHARITY_BENEFICIARY,
    current_balance: newBalance,
    certificate_badge_url: 'https://assets.csh.org.tw/badges/angel_tree_2026.svg',
    created_at: redemptionRecord.created_at
  };
}

/**
 * Deterministic Tier 2 execution: Catalog coupon redemption.
 */
export function executeCouponRedemption({
  userId,
  itemId,
  idempotencyKey = null,
  traceId = null,
  actor = null,
  hitlTokenPrefix = null
}) {
  const user = db.getUser(userId);
  if (!user) {
    throw new DomainTransactionError('找不到對應員工帳號', 404, 'USER_NOT_FOUND');
  }

  const item = (db.data.catalog_items || []).find(c => c.id === itemId);
  if (!item || item.is_active === false) {
    throw new DomainTransactionError('找不到此兌換項目或該好物已下架', 404, 'ITEM_NOT_FOUND');
  }

  if (typeof item.stock === 'number' && item.stock <= 0) {
    throw new DomainTransactionError(
      `「${item.name}」目前已兌換完畢（庫存為 0）`,
      400,
      'OUT_OF_STOCK'
    );
  }

  const currentBalance = db.getUserBalance(user.id);
  if (currentBalance < item.points) {
    throw new DomainTransactionError(
      `點數餘額不足！目前餘額：${currentBalance} pt，需要：${item.points} pt`,
      400,
      'INSUFFICIENT_BALANCE'
    );
  }

  const voucherCode = `CSH-VOUCHER-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
  const resolvedKey = idempotencyKey || `COUPON-${user.id}-${voucherCode}`;
  const stockBefore = item.stock;

  const { newBalance } = db.addLedgerEntry({
    userId: user.id,
    transactionType: 'REDEEM_COUPON',
    points: -item.points,
    idempotencyKey: resolvedKey,
    sourceRefId: voucherCode,
    notes: `生活禮遇兌換：${item.name}`
  });

  if (typeof item.stock === 'number') {
    item.stock = Math.max(0, item.stock - 1);
    item.updated_at = new Date().toISOString();
  }

  const voucher = {
    id: uuidv4(),
    user_id: user.id,
    type: 'INTERNAL_VOUCHER',
    item_id: item.id,
    item_name: item.name,
    deducted_points: item.points,
    actual_cash_value: item.cashValue,
    qr_voucher_code: voucherCode,
    status: 'ACTIVE',
    used_at: null,
    created_at: new Date().toISOString(),
    metadata: {
      category: item.category,
      description: item.description,
      ...(hitlTokenPrefix ? { hitl_token_prefix: hitlTokenPrefix } : {})
    }
  };

  db.data.redemptions.push(voucher);
  db.save();

  db.addNotification({
    title: '生活禮遇・兌換完成',
    message: `您已成功換取「${item.name}」，已生成專屬電子票券。`,
    type: 'success'
  });

  if (hitlTokenPrefix || traceId) {
    db.addAuditLog({
      actor: actor || `${user.name} (${user.employee_no})`,
      action: hitlTokenPrefix ? 'HITL_REDEEM_COUPON' : 'REDEEM_COUPON',
      targetType: 'COUPON_REDEMPTION',
      targetId: voucherCode,
      reason: hitlTokenPrefix
        ? `員工透過 AI 助理 HITL 確認 (${hitlTokenPrefix}) 兌換「${item.name}」(-${item.points} pt)`
        : `員工兌換「${item.name}」(-${item.points} pt)`,
      beforeVal: { balance: currentBalance, stock: stockBefore },
      afterVal: { balance: newBalance, stock: item.stock, voucher_code: voucherCode },
      traceId
    });
  }

  return {
    voucher,
    current_balance: newBalance
  };
}

/**
 * Deterministic Tier 2 execution: Lv.5 companion switch (resets EXP to 0 / Lv.1).
 */
export function executeCompanionSwitch({
  userId,
  companionType,
  traceId = null,
  actor = null,
  hitlTokenPrefix = null
}) {
  const normalizedType = String(companionType || '').trim().toUpperCase();
  if (!ALLOWED_COMPANIONS.includes(normalizedType)) {
    throw new DomainTransactionError(
      `不支援的滋養夥伴類型，請選擇：${ALLOWED_COMPANIONS.join(' / ')}`,
      400,
      'INVALID_COMPANION_TYPE'
    );
  }

  const user = db.getUser(userId);
  if (!user) {
    throw new DomainTransactionError('找不到對應員工帳號', 404, 'USER_NOT_FOUND');
  }

  const tree = db.getTreeStatus(user.id);
  const currentLevelInfo = getTreeLevelInfo(tree.total_exp, tree.companion_type || 'BAMBOO');
  const unlocked = Boolean(tree.has_reached_lv5 || currentLevelInfo.level >= 5);

  if (!unlocked) {
    throw new DomainTransactionError(
      '需先將預設竹子培養至 Lv.5 後，才能重新選擇成長夥伴',
      403,
      'COMPANION_LOCKED'
    );
  }

  const prevType = tree.companion_type || 'BAMBOO';
  const prevExp = tree.total_exp;
  const prevLevel = tree.current_level;

  tree.has_reached_lv5 = true;
  if (!Array.isArray(tree.completed_companions)) {
    tree.completed_companions = [];
  }
  if (currentLevelInfo.level >= 5 && !tree.completed_companions.includes(prevType)) {
    tree.completed_companions.push(prevType);
  }

  tree.companion_type = normalizedType;
  tree.total_exp = 0;
  tree.current_level = 1;
  tree.updated_at = new Date().toISOString();

  const levelInfo = getTreeLevelInfo(0, normalizedType);
  db.save();

  const companion = COMPANION_DEFINITIONS[normalizedType];
  db.addNotification({
    title: `庭園新緣・${companion.label}報到`,
    message: `${user.name} 迎來了「${companion.label}」(Lv.1 ${levelInfo.levelName})，讓我們一起用露水重新滋養成長！`,
    type: 'success'
  });

  if (hitlTokenPrefix || traceId) {
    db.addAuditLog({
      actor: actor || `${user.name} (${user.employee_no})`,
      action: hitlTokenPrefix ? 'HITL_SWITCH_COMPANION' : 'SWITCH_COMPANION',
      targetType: 'TREE_COMPANION',
      targetId: user.id,
      reason: hitlTokenPrefix
        ? `員工透過 AI 助理 HITL 確認 (${hitlTokenPrefix}) 切換夥伴為「${companion.label}」`
        : `員工切換夥伴為「${companion.label}」`,
      beforeVal: { companion_type: prevType, level: prevLevel, total_exp: prevExp },
      afterVal: { companion_type: normalizedType, level: 1, total_exp: 0 },
      traceId
    });
  }

  return {
    companion_type: levelInfo.companionType,
    companion_label: levelInfo.companionLabel,
    has_reached_lv5: true,
    can_reselect_companion: true,
    level_name: levelInfo.levelName,
    current_level: 1,
    current_exp: 0,
    pending_dew: tree.pending_dew
  };
}

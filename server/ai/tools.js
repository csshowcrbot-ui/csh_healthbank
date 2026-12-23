import db, { getTreeLevelInfo, COMPANION_DEFINITIONS, ALLOWED_COMPANIONS } from '../db.js';
import { CHARITY_BENEFICIARY } from '../services/transactionService.js';
import { getToolsContract, getContextLimits } from './promptLoader.js';
import { searchKnowledge } from './knowledgeBase.js';
import { sanitizeUntrustedText } from './securityGuard.js';
import hitlStore from './hitlStore.js';

export class ToolExecutionError extends Error {
  constructor(message, errorCode = 'TOOL_ERROR') {
    super(message);
    this.name = 'ToolExecutionError';
    this.errorCode = errorCode;
  }
}

function resolveHabitTaskState(task, habit, todayDate) {
  const key = task.habit_key || 'CUSTOM';
  if (key === 'VEGETARIAN') {
    const isCompleted = Boolean(habit.vegetarian_today);
    return {
      isCompleted,
      statusText: isCompleted
        ? (task.completed_status_text || '今日已達成')
        : (task.pending_status_text || '尚未感應刷卡')
    };
  }
  if (key === 'EDUCATION') {
    const isCompleted = Boolean(habit.education_enrolled);
    return {
      isCompleted,
      statusText: isCompleted
        ? (task.completed_status_text || '本月時數合格')
        : (task.pending_status_text || '點擊查看本月課表')
    };
  }
  if (key === 'CHECKUP') {
    const isCompleted = Boolean(habit.checkup_completed && habit.cancer_screen_completed);
    return {
      isCompleted,
      statusText: isCompleted
        ? (task.completed_status_text || '年度核算合格')
        : (task.pending_status_text || '檢驗科查核中')
    };
  }
  if (key === 'GYM') {
    const isCompleted = Boolean(habit.gym_today);
    return {
      isCompleted,
      statusText: isCompleted
        ? (task.completed_status_text || '今日已達成 (30分)')
        : (task.pending_status_text || '尚未展開運動')
    };
  }
  const customRecord = habit.custom_completions?.[todayDate]?.[task.id];
  const isCompleted = Boolean(customRecord);
  return {
    isCompleted,
    statusText: isCompleted
      ? (task.completed_status_text || '今日已達成')
      : (task.pending_status_text || '尚未完成')
  };
}

/**
 * Tool Registry: ONLY the 7 Tier 0 and 3 Tier 1 tools defined in tools_contract_v1.json.
 * Tier 2 execution tools and Admin write operations are physically excluded.
 */
const TOOL_HANDLERS = {
  // === TIER 0 (Read-only / Advisory) ===
  async get_my_dashboard(_args, { user }) {
    const balance = db.getUserBalance(user.id);
    const tree = db.getTreeStatus(user.id);
    const companionType = tree.companion_type || 'BAMBOO';
    const levelInfo = getTreeLevelInfo(tree.total_exp, companionType);
    const canReselectCompanion = Boolean(tree.has_reached_lv5 || levelInfo.level >= 5);
    const expToNext = levelInfo.isMaxLevel
      ? 0
      : Math.max(0, levelInfo.nextLevelExp - tree.total_exp);

    return {
      points: {
        current_balance: balance,
        cash_equivalent: balance
      },
      tree: {
        companion_type: levelInfo.companionType,
        companion_label: levelInfo.companionLabel,
        current_level: levelInfo.level,
        level_name: levelInfo.levelName,
        current_exp: tree.total_exp,
        next_level_exp: levelInfo.nextLevelExp,
        exp_to_next_level: expToNext,
        pending_dew: tree.pending_dew,
        can_reselect_companion: canReselectCompanion
      },
      charity_eligible: balance >= 100,
      points_needed_for_charity: Math.max(0, 100 - balance)
    };
  },

  async get_my_ledger_summary(args, { user }) {
    const rawLimit = args?.limit ?? 5;
    const limit = Math.min(Math.max(Math.floor(Number(rawLimit) || 5), 1), 20);
    const currentBalance = db.getUserBalance(user.id);
    const entries = (db.data.point_ledger || [])
      .filter(e => e.user_id === user.id)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, limit)
      .map(e => ({
        transaction_type: e.transaction_type,
        points: e.points,
        balance_snapshot: e.balance_snapshot,
        notes: sanitizeUntrustedText(e.notes || ''),
        created_at: e.created_at
      }));

    return {
      current_balance: currentBalance,
      entries
    };
  },

  async get_today_tasks(_args, { user }) {
    const todayDate = new Date().toISOString().slice(0, 10);
    const habit = db.data.habits_status[user.id] || {
      vegetarian_today: false,
      vegetarian_time: null,
      gym_today: false,
      gym_time: null,
      education_enrolled: true,
      checkup_completed: true,
      cancer_screen_completed: true
    };

    const configuredTasks = [...(db.data.habit_tasks || [])]
      .filter(t => t.is_active !== false)
      .sort((a, b) => Number(a.sort_order || 999) - Number(b.sort_order || 999));

    const tasks = configuredTasks.map(task => {
      const state = resolveHabitTaskState(task, habit, todayDate);
      return {
        id: task.id,
        category: sanitizeUntrustedText(task.category || ''),
        title: sanitizeUntrustedText(task.title || ''),
        points_reward: Number(task.points_reward ?? 1),
        dew_reward: Number(task.dew_reward ?? 1),
        is_completed: state.isCompleted,
        status_text: sanitizeUntrustedText(state.statusText || '')
      };
    });

    const completedCount = tasks.filter(t => t.is_completed).length;
    return {
      completed_count: completedCount,
      pending_count: tasks.length - completedCount,
      tasks
    };
  },

  async get_sports_status(args, { user }) {
    const keyword = sanitizeUntrustedText(String(args?.keyword || '')).toLowerCase();
    const sports = (db.data.sport_items || [])
      .filter(s => s.is_active !== false)
      .filter(s => {
        if (!keyword) return true;
        return (
          String(s.name || '').toLowerCase().includes(keyword) ||
          String(s.location || '').toLowerCase().includes(keyword) ||
          String(s.category || '').toLowerCase().includes(keyword)
        );
      })
      .map(s => {
        // Strictly exclude occupied_by personal info (GD-06)
        const enriched = db.enrichSportItem(s, user.id, { includeOccupantDetails: false });
        const todayUsage = Number(enriched.user_today_usage || 0);
        const dailyLimit = Number(enriched.daily_limit ?? 1);
        const remainingToday = dailyLimit === 0 ? null : Math.max(0, dailyLimit - todayUsage);
        return {
          id: enriched.id,
          name: sanitizeUntrustedText(enriched.name || ''),
          location: sanitizeUntrustedText(enriched.location || ''),
          usage_mode: enriched.usage_mode,
          is_occupied: Boolean(enriched.active_users_count > 0),
          active_users_count: Number(enriched.active_users_count || 0),
          daily_limit: dailyLimit,
          user_today_usage: todayUsage,
          remaining_today: remainingToday,
          min_duration_mins: Number(enriched.min_duration_mins || 30),
          reward_points: Number(enriched.reward_points ?? 1),
          reward_dew: Number(enriched.reward_dew ?? 1)
        };
      });

    return { sports };
  },

  async get_catalog_items(args, { user }) {
    const affordableOnly = Boolean(args?.affordable_only);
    const currentBalance = db.getUserBalance(user.id);
    const items = (db.data.catalog_items || [])
      .filter(item => item.is_active !== false)
      .map(item => ({
        id: item.id,
        name: sanitizeUntrustedText(item.name || ''),
        points: Number(item.points || 0),
        cash_value: Number(item.cashValue ?? item.points ?? 0),
        category: sanitizeUntrustedText(item.category || ''),
        stock: Number(item.stock ?? 0),
        can_afford: currentBalance >= Number(item.points || 0) && Number(item.stock ?? 0) > 0,
        description: sanitizeUntrustedText(item.description || '')
      }))
      .filter(item => (!affordableOnly ? true : item.can_afford));

    return {
      current_balance: currentBalance,
      items
    };
  },

  async get_my_vouchers(args, { user }) {
    const statusFilter = String(args?.status || 'ALL').toUpperCase();
    const allowedStatuses = new Set(['ALL', 'ACTIVE', 'USED', 'DONATED']);
    if (!allowedStatuses.has(statusFilter)) {
      throw new ToolExecutionError('status 參數不合法', 'INVALID_PARAMS');
    }

    const records = (db.data.redemptions || [])
      .filter(r => r.user_id === user.id)
      .filter(r => (statusFilter === 'ALL' ? true : r.status === statusFilter))
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map(r => ({
        type: r.type,
        item_name: sanitizeUntrustedText(r.item_name || ''),
        deducted_points: Number(r.deducted_points || 0),
        actual_cash_value: Number(r.actual_cash_value || 0),
        status: r.status,
        created_at: r.created_at
      }));

    return { records };
  },

  async search_healthbank_knowledge(args, { user }) {
    const query = String(args?.query || '').trim();
    if (!query) {
      throw new ToolExecutionError('query 不可為空', 'INVALID_PARAMS');
    }
    const limits = getContextLimits();
    const topK = Math.min(Math.max(Number(args?.top_k) || limits.max_rag_chunks, 1), 3);
    return searchKnowledge(query, {
      role: user.role || 'STAFF',
      topK,
      maxChars: limits.max_rag_chars
    });
  },

  // === TIER 1 (Draft Only - Never deducts points or stock) ===
  async create_redemption_draft(args, { user, traceId }) {
    const itemId = String(args?.item_id || '').trim();
    const item = (db.data.catalog_items || []).find(c => c.id === itemId);
    if (!item || item.is_active === false) {
      throw new ToolExecutionError('找不到此兌換好物或該商品已下架', 'ITEM_NOT_FOUND');
    }
    if (typeof item.stock === 'number' && item.stock <= 0) {
      throw new ToolExecutionError(`「${item.name}」目前已兌換完畢（庫存為 0）`, 'OUT_OF_STOCK');
    }

    const currentBalance = db.getUserBalance(user.id);
    if (currentBalance < item.points) {
      const diff = item.points - currentBalance;
      throw new ToolExecutionError(
        `點數餘額不足，兌換「${item.name}」需要 ${item.points} pt，您目前餘額為 ${currentBalance} pt（還差 ${diff} pt）`,
        'INSUFFICIENT_BALANCE'
      );
    }

    const cleanName = sanitizeUntrustedText(item.name);
    const payload = {
      item_id: item.id,
      item_name: cleanName,
      points_cost: item.points,
      cash_value: item.cashValue
    };

    const draft = hitlStore.createDraft({
      userId: user.id,
      actionType: 'REDEEM_COUPON',
      payload,
      traceId
    });

    return {
      draft_card: {
        confirmation_token: draft.confirmation_token,
        action_type: 'REDEEM_COUPON',
        tier: 'TIER_2',
        title: `日嚐好物兌換確認・${cleanName}`,
        summary: `扣除 ${item.points} pt 兌換「${cleanName}」（等值 NT$ ${item.cashValue}）`,
        details: {
          item_id: item.id,
          item_name: cleanName,
          points_cost: item.points,
          cash_value: item.cashValue,
          current_balance: currentBalance,
          projected_balance: currentBalance - item.points,
          stock_remaining: item.stock
        },
        warning_text: '點擊確認後將即時扣除點數與商品庫存，並發行專屬電子票券 QR Code。',
        expires_at: draft.expires_at
      }
    };
  },

  async create_charity_donation_draft(args, { user, traceId }) {
    const projectCode = String(args?.project_code || 'QIAN_SHAN_2026').trim();
    const pointsNum = Number(args?.points_to_donate);
    if (!Number.isInteger(pointsNum) || pointsNum < 100 || pointsNum % 100 !== 0) {
      throw new ToolExecutionError(
        '前山基金會愛心代捐每次須以 100 pt 為正整數單位（如 100 pt、200 pt）',
        'INVALID_DONATION_UNIT'
      );
    }

    const currentBalance = db.getUserBalance(user.id);
    if (currentBalance < pointsNum) {
      const diff = pointsNum - currentBalance;
      throw new ToolExecutionError(
        `點數餘額不足，捐贈 ${pointsNum} pt 目前尚差 ${diff} pt（您目前餘額：${currentBalance} pt）`,
        'INSUFFICIENT_BALANCE'
      );
    }

    const matchingFund = pointsNum * 2;
    const payload = {
      project_code: projectCode,
      points_to_donate: pointsNum,
      hospital_matching_fund: matchingFund,
      beneficiary: CHARITY_BENEFICIARY
    };

    const draft = hitlStore.createDraft({
      userId: user.id,
      actionType: 'CHARITY_DONATE',
      payload,
      traceId
    });

    return {
      draft_card: {
        confirmation_token: draft.confirmation_token,
        action_type: 'CHARITY_DONATE',
        tier: 'TIER_2',
        title: '前山基金會・愛心倍增代捐確認',
        summary: `呈獻 ${pointsNum} pt，醫院加碼代捐 NT$ ${matchingFund} 予前山社會福利慈善事業基金會`,
        details: {
          project_code: projectCode,
          points_cost: pointsNum,
          hospital_matching_fund: matchingFund,
          beneficiary: CHARITY_BENEFICIARY,
          current_balance: currentBalance,
          projected_balance: currentBalance - pointsNum
        },
        warning_text: '愛心代捐一經確認扣點即無法撤銷，將正式列入醫院會計配對捐款清冊。',
        expires_at: draft.expires_at
      }
    };
  },

  async create_companion_switch_draft(args, { user, traceId }) {
    const normalizedType = String(args?.companion_type || '').trim().toUpperCase();
    if (!ALLOWED_COMPANIONS.includes(normalizedType)) {
      throw new ToolExecutionError(
        `不支援的夥伴類型，請選擇：${ALLOWED_COMPANIONS.join(' / ')}`,
        'INVALID_COMPANION_TYPE'
      );
    }

    const tree = db.getTreeStatus(user.id);
    const currentInfo = getTreeLevelInfo(tree.total_exp, tree.companion_type || 'BAMBOO');
    const unlocked = Boolean(tree.has_reached_lv5 || currentInfo.level >= 5);
    if (!unlocked) {
      throw new ToolExecutionError(
        `目前健康樹為 Lv.${currentInfo.level}（${tree.total_exp} EXP），需先將預設竹子培養至 Lv.5（501 EXP）後才能解鎖切換夥伴`,
        'COMPANION_LOCKED'
      );
    }

    const targetCompanion = COMPANION_DEFINITIONS[normalizedType];
    const payload = {
      companion_type: normalizedType,
      companion_label: targetCompanion.label
    };

    const draft = hitlStore.createDraft({
      userId: user.id,
      actionType: 'SWITCH_COMPANION',
      payload,
      traceId
    });

    return {
      draft_card: {
        confirmation_token: draft.confirmation_token,
        action_type: 'SWITCH_COMPANION',
        tier: 'TIER_2',
        title: `庭園夥伴切換確認・迎來${targetCompanion.label}`,
        summary: `切換滋養夥伴為「${targetCompanion.label} ${targetCompanion.icon}」，經驗值將歸零從 Lv.1 重新滋養`,
        details: {
          from_companion: currentInfo.companionLabel,
          to_companion_type: normalizedType,
          to_companion_label: targetCompanion.label,
          current_level: currentInfo.level,
          current_exp: tree.total_exp,
          projected_level: 1,
          projected_exp: 0
        },
        warning_text: '切換夥伴後經驗值將歸零並從 Lv.1 重新滋養（已完成的夥伴紀錄會永久保留）。',
        expires_at: draft.expires_at
      }
    };
  }
};

export function getRegisteredToolNames() {
  return Object.keys(TOOL_HANDLERS);
}

/**
 * Executes an allowed tool with strict role check, server-enforced req.user injection, and timeout guard.
 */
export async function executeTool(toolName, args, ctx) {
  if (!ctx?.user?.id) {
    throw new ToolExecutionError('未授權的存取', 'UNAUTHORIZED');
  }

  const contract = getToolsContract();
  const toolSpec = (contract.tools || []).find(t => t.name === toolName);
  const handler = TOOL_HANDLERS[toolName];

  if (!toolSpec || !handler) {
    throw new ToolExecutionError(`工具 "${toolName}" 不在允許清單中`, 'TOOL_NOT_ALLOWED');
  }

  const userRole = ctx.user.role || 'STAFF';
  if (Array.isArray(toolSpec.allowed_roles) && !toolSpec.allowed_roles.includes(userRole)) {
    throw new ToolExecutionError('角色權限不足以呼叫此工具', 'FORBIDDEN');
  }

  const timeoutMs = Number(toolSpec.timeout_ms || contract.governance_policy?.default_timeout_ms || 3000);

  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new ToolExecutionError(`工具 ${toolName} 執行逾時 (${timeoutMs}ms)`, 'TOOL_TIMEOUT'));
    }, timeoutMs);
  });

  try {
    const result = await Promise.race([
      Promise.resolve(handler(args || {}, ctx)),
      timeoutPromise
    ]);
    return { ok: true, tier: toolSpec.tier, data: result };
  } finally {
    clearTimeout(timer);
  }
}

import express from 'express';
import db, { getTreeLevelInfo, COMPANION_DEFINITIONS, ALLOWED_COMPANIONS } from '../db.js';

const router = express.Router();

// GET /api/v1/tree/dashboard
router.get('/dashboard', (req, res) => {
  try {
    const user = db.getUser(req.user?.id);
    const balance = db.getUserBalance(user.id);
    const tree = db.getTreeStatus(user.id);
    const companionType = tree.companion_type || 'BAMBOO';
    const levelInfo = getTreeLevelInfo(tree.total_exp, companionType);
    const canReselectCompanion = Boolean(tree.has_reached_lv5 || levelInfo.level >= 5);

    return res.json({
      code: 200,
      message: 'success',
      data: {
        employee_info: {
          id: user.id,
          name: user.name,
          employee_no: user.employee_no,
          dept_name: user.dept_code,
          card_uid: user.card_uid,
          role: user.role
        },
        points: {
          current_balance: balance,
          cash_equivalent: balance // 10 pt = 10 元福利折抵 (1 pt = 1 元)
        },
        tree: {
          companion_type: levelInfo.companionType,
          companion_label: levelInfo.companionLabel,
          companion_icon: levelInfo.companionIcon,
          companion_motto: levelInfo.companionMotto,
          has_reached_lv5: canReselectCompanion,
          can_reselect_companion: canReselectCompanion,
          current_level: levelInfo.level,
          level_name: levelInfo.levelName,
          current_exp: tree.total_exp,
          next_level_exp: levelInfo.nextLevelExp,
          pending_dew: tree.pending_dew,
          description: levelInfo.description,
          is_max_level: levelInfo.isMaxLevel,
          last_watered_at: tree.last_watered_at
        },
        charity_eligible: balance >= 100
      }
    });
  } catch (err) {
    return res.status(500).json({ code: 500, message: err.message });
  }
});

// POST /api/v1/tree/companion - Re-select nurturing companion after reaching Lv.5
router.post('/companion', (req, res) => {
  try {
    const { companion_type } = req.body || {};
    const normalizedType = String(companion_type || '').trim().toUpperCase();
    if (!ALLOWED_COMPANIONS.includes(normalizedType)) {
      return res.status(400).json({
        code: 400,
        message: `不支援的滋養夥伴類型，請選擇：${ALLOWED_COMPANIONS.join(' / ')}`
      });
    }

    const user = db.getUser(req.user?.id);
    const tree = db.getTreeStatus(user.id);
    const currentLevelInfo = getTreeLevelInfo(tree.total_exp, tree.companion_type || 'BAMBOO');
    const unlocked = Boolean(tree.has_reached_lv5 || currentLevelInfo.level >= 5);

    if (!unlocked) {
      return res.status(403).json({
        code: 403,
        message: '需先將預設竹子培養至 Lv.5 後，才能重新選擇成長夥伴'
      });
    }

    tree.has_reached_lv5 = true;
    if (!Array.isArray(tree.completed_companions)) {
      tree.completed_companions = [];
    }
    const prevType = tree.companion_type || 'BAMBOO';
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

    return res.json({
      code: 200,
      message: `已切換為「${companion.label}」並恢復至 Lv.1，可重新開始餵養`,
      data: {
        companion_type: levelInfo.companionType,
        companion_label: levelInfo.companionLabel,
        has_reached_lv5: true,
        can_reselect_companion: true,
        level_name: levelInfo.levelName,
        current_level: 1,
        current_exp: 0,
        pending_dew: tree.pending_dew
      }
    });
  } catch (err) {
    return res.status(500).json({ code: 500, message: err.message });
  }
});

// POST /api/v1/tree/water
router.post('/water', (req, res) => {
  try {
    const { water_amount = 1 } = req.body;
    const user = db.getUser(req.user?.id);

    const result = db.waterTree(user.id, Number(water_amount));

    db.addNotification({
      title: '庭園微風・日常滋養',
      message: `已完成輕觸餵養，${result.levelInfo.companionLabel}獲得 +${result.expGained} 點成長養分！`,
      type: 'success'
    });

    return res.json({
      code: 200,
      message: `${result.levelInfo.companionLabel}滋養成功`,
      data: {
        exp_gained: result.expGained,
        total_exp: result.totalExp,
        remaining_dew: result.remainingDew,
        is_level_up: result.isLevelUp,
        new_level: result.newLevel,
        level_name: result.levelInfo.levelName,
        companion_type: result.levelInfo.companionType
      }
    });
  } catch (err) {
    return res.status(400).json({ code: 400, message: err.message });
  }
});

export default router;


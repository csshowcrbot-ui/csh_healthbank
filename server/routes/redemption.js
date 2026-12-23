import express from 'express';
import db from '../db.js';
import {
  executeCharityDonation,
  executeCouponRedemption,
  DomainTransactionError
} from '../services/transactionService.js';

const router = express.Router();

// GET /api/v1/redemption/catalog - Return active catalog items from persistent store
router.get('/catalog', (req, res) => {
  const items = (db.data.catalog_items || []).filter(item => item.is_active !== false);
  return res.json({
    code: 200,
    message: 'success',
    data: items
  });
});

// POST /api/v1/redemption/charity-donate
router.post('/charity-donate', (req, res) => {
  try {
    const { project_code = 'QIAN_SHAN_2026', points_to_donate = 100 } = req.body;
    const user = db.getUser(req.user?.id);
    const result = executeCharityDonation({
      userId: user.id,
      projectCode: project_code,
      pointsToDonate: points_to_donate,
      traceId: req.traceId || null
    });

    return res.json({
      code: 200,
      message: '愛心捐贈轉換完成，感謝同仁善行',
      data: result
    });
  } catch (err) {
    const status = err instanceof DomainTransactionError ? err.statusCode : 400;
    return res.status(status).json({ code: status, message: err.message });
  }
});

// POST /api/v1/redemption/coupon
router.post('/coupon', (req, res) => {
  try {
    const { item_id } = req.body;
    const user = db.getUser(req.user?.id);
    const result = executeCouponRedemption({
      userId: user.id,
      itemId: item_id,
      traceId: req.traceId || null
    });

    return res.json({
      code: 200,
      message: '兌換券發行成功',
      data: result
    });
  } catch (err) {
    const status = err instanceof DomainTransactionError ? err.statusCode : 400;
    return res.status(status).json({ code: status, message: err.message });
  }
});

// GET /api/v1/redemption/my-coupons
router.get('/my-coupons', (req, res) => {
  try {
    const user = db.getUser(req.user?.id);
    const records = db.data.redemptions
      .filter(r => r.user_id === user.id)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    return res.json({
      code: 200,
      message: 'success',
      data: records
    });
  } catch (err) {
    return res.status(500).json({ code: 500, message: err.message });
  }
});

// POST /api/v1/redemption/verify-coupon (Simulate scanning QR code by canteen / HR)
router.post('/verify-coupon', (req, res) => {
  try {
    const { qr_voucher_code } = req.body;
    const voucher = db.data.redemptions.find(v => v.qr_voucher_code === qr_voucher_code);

    if (!voucher) {
      return res.status(404).json({ code: 404, message: '查無此兌換憑證或條碼無效' });
    }

    if (voucher.status === 'USED') {
      return res.status(400).json({
        code: 400,
        message: `此票券已於 ${new Date(voucher.used_at).toLocaleString('zh-TW')} 核銷使用，不可重複兌換`
      });
    }

    if (voucher.status !== 'ACTIVE') {
      return res.status(400).json({
        code: 400,
        message: `票券狀態異常 (${voucher.status})`
      });
    }

    voucher.status = 'USED';
    voucher.used_at = new Date().toISOString();
    db.save();

    db.addNotification({
      title: '票券核銷成功',
      message: `您的「${voucher.item_name}」已於餐檯/窗口完成核銷折抵。`,
      type: 'info'
    });

    return res.json({
      code: 200,
      message: '票券核銷成功！折抵完成',
      data: voucher
    });
  } catch (err) {
    return res.status(500).json({ code: 500, message: err.message });
  }
});

export default router;


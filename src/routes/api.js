const crypto = require('crypto');
const config = require('../config');
const { getDb } = require('../db/neon');
const { ensureDbReady } = require('../db/bootstrap');
const { sendJson, sendHtml, sendError, parseJsonBody } = require('../utils/http');
const {
  hashPassword,
  verifyPassword,
  signToken,
  getAuthUser,
  generateEmailCode,
  generateDoorstepOtp,
  generateQrToken,
  hashCode,
  verifyCodeHash,
  generateReferralCode,
} = require('../utils/auth');
const { sendVerificationEmail } = require('../utils/email');
const { uploadImageToBlob } = require('../utils/blob');
const {
  getCityMultiplier,
  calculatePlatformFee,
  calculateCouponBonus,
  applyRateLockMax,
  computeInvoiceSplit,
  formatTimeAgo,
} = require('../services/pricing');
const {
  STEPPER_STEPS,
  CUSTOMER_CANCEL_FREE_BEFORE,
  canTransition,
  getStepIndex,
  getStatusLabel,
} = require('../services/stateMachine');

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function normalizePhone(phone) {
  return String(phone || '').replace(/[\s()-]/g, '').trim();
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function requireRoles(req, res, allowedRoles) {
  const user = getAuthUser(req);
  if (!user) {
    sendError(res, 401, 'Authentication required. Please log in.');
    return null;
  }
  if (!allowedRoles.includes(user.role)) {
    sendError(res, 403, 'You do not have permission to perform this action.');
    return null;
  }
  return user;
}

function generateUtr(mode = 'Cash') {
  const prefixMap = {
    Cash: 'CSH',
    JazzCash: 'JC',
    Easypaisa: 'EP',
    'Bank Transfer': 'PKB',
    Wallet: 'WLT',
  };
  const prefix = prefixMap[mode] || 'PKR';
  return `${prefix}-${Date.now().toString().slice(-6)}${crypto.randomInt(1000, 9999)}`;
}

async function logAudit(db, { actor, action, entityType, entityId, beforeData = null, afterData = null }) {
  try {
    await db.query(
      `INSERT INTO audit_logs (actor_id, actor_email, action, entity_type, entity_id, before_data, after_data)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb)`,
      [
        actor ? actor.sub : null,
        actor ? actor.email : 'system',
        action,
        entityType,
        entityId ? String(entityId) : null,
        beforeData ? JSON.stringify(beforeData) : null,
        afterData ? JSON.stringify(afterData) : null,
      ]
    );
  } catch (err) {
    console.error('[Audit]', err.message);
  }
}

async function recordOrderEvent(db, { pickupId, fromStatus, toStatus, actor, note = '', meta = {} }) {
  await db.query(
    `INSERT INTO order_events (pickup_id, from_status, to_status, actor_id, actor_role, note, meta)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [
      pickupId,
      fromStatus || null,
      toStatus,
      actor ? actor.sub : null,
      actor ? actor.role : 'system',
      note,
      JSON.stringify(meta || {}),
    ]
  );
}

async function fetchPickupFull(db, row) {
  if (!row) return null;
  const [itemsRes, eventsRes, weighRes, invRes, payRes, revRes, pickerRes] = await Promise.all([
    db.query('SELECT * FROM pickup_items WHERE pickup_id = $1 ORDER BY id ASC', [row.id]),
    db.query('SELECT * FROM order_events WHERE pickup_id = $1 ORDER BY created_at ASC', [row.id]),
    db.query('SELECT * FROM weighments WHERE pickup_id = $1 ORDER BY weighed_at DESC', [row.id]),
    db.queryOne('SELECT * FROM invoices WHERE pickup_id = $1', [row.id]),
    db.queryOne('SELECT * FROM payouts WHERE pickup_id = $1 ORDER BY created_at DESC LIMIT 1', [row.id]),
    db.queryOne('SELECT * FROM reviews WHERE pickup_id = $1', [row.id]),
    row.assigned_picker_id
      ? db.queryOne(
          `SELECT u.id, u.name, u.phone, u.email, p.vehicle_no, p.rating
           FROM users u LEFT JOIN pickers p ON p.user_id = u.id
           WHERE u.id = $1`,
          [row.assigned_picker_id]
        )
      : Promise.resolve(null),
  ]);

  const items = itemsRes.rows.map((it) => ({
    id: it.id,
    itemId: it.item_id,
    name: it.item_name,
    unit: it.unit,
    declaredQty: Number(it.declared_qty),
    estQty: Number(it.declared_qty),
    actualQty: it.actual_qty !== null ? Number(it.actual_qty) : null,
    rateSnapshot: Number(it.rate_snapshot),
    unitRate: Number(it.final_rate ?? it.rate_snapshot),
    finalRate: it.final_rate !== null ? Number(it.final_rate) : null,
    amount: it.amount !== null ? Number(it.amount) : null,
  }));

  const latestPhotoByItem = {};
  for (const w of weighRes.rows) {
    if (!latestPhotoByItem[w.item_id] && w.scale_photo_url) {
      latestPhotoByItem[w.item_id] = w.scale_photo_url;
    }
  }

  return {
    id: row.id,
    bookingCode: row.order_no,
    orderNo: row.order_no,
    userId: row.user_id,
    sellerName: row.seller_name,
    sellerEmail: row.seller_email,
    phone: row.phone,
    city: row.city,
    address: row.address,
    landmark: row.landmark,
    floor: row.floor,
    pickupType: row.pickup_type,
    slotDate: String(row.slot_date).slice(0, 10),
    slotWindow: row.slot_window,
    status: row.status,
    statusLabel: getStatusLabel(row.status),
    stepIndex: getStepIndex(row.status),
    stepperSteps: STEPPER_STEPS.map((s) => ({ key: s.key, label: s.label })),
    estWeightKg: Number(row.est_weight_kg),
    estimatedTotal: Number(row.est_amount),
    platformFee: Number(row.platform_fee),
    couponCode: row.coupon_code,
    couponDiscount: Number(row.coupon_discount),
    giftChoice: row.gift_choice,
    workingSparesIncluded: Boolean(row.working_spares_included),
    sparePartBonus: Number(row.spare_part_bonus),
    qrToken: row.qr_token,
    otpCode: row.otp_code,
    payoutMethod: row.payout_method,
    payoutAccount: row.payout_account,
    assignedPickerId: row.assigned_picker_id,
    picker: pickerRes
      ? {
          id: pickerRes.id,
          name: pickerRes.name,
          phone: pickerRes.phone,
          vehicleNo: pickerRes.vehicle_no,
          rating: Number(pickerRes.rating || 5),
        }
      : null,
    instructions: row.instructions,
    crewNote: row.crew_note,
    cancelledReason: row.cancelled_reason,
    rescheduleCount: Number(row.reschedule_count || 0),
    itemPhotoUrl: row.item_photo_url,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    canCancelFree: CUSTOMER_CANCEL_FREE_BEFORE.has(row.status),
    canReschedule:
      CUSTOMER_CANCEL_FREE_BEFORE.has(row.status) &&
      Number(row.reschedule_count || 0) < config.MAX_RESCHEDULES,
    slaOverdue:
      ['CREATED', 'SEARCHING_PICKER'].includes(row.status) &&
      Date.now() - new Date(row.created_at).getTime() > 2 * 60 * 60 * 1000,
    items: items.map((it) => ({
      ...it,
      scalePhotoUrl: latestPhotoByItem[it.itemId] || null,
    })),
    events: eventsRes.rows.map((e) => ({
      id: e.id,
      fromStatus: e.from_status,
      toStatus: e.to_status,
      toLabel: getStatusLabel(e.to_status),
      actorRole: e.actor_role,
      note: e.note,
      createdAt: e.created_at,
    })),
    invoice: invRes
      ? {
          id: invRes.id,
          invoiceNo: invRes.invoice_no,
          grossAmount: Number(invRes.gross_amount),
          sparePartBonus: Number(invRes.spare_part_bonus),
          platformFee: Number(invRes.platform_fee),
          deductions: invRes.deductions || [],
          deductionTotal: Number(invRes.deduction_total),
          couponDiscount: Number(invRes.coupon_discount),
          netPayout: Number(invRes.net_payout),
          createdAt: invRes.created_at,
        }
      : null,
    finalPayout: invRes ? Number(invRes.net_payout) : null,
    payout: payRes
      ? {
          id: payRes.id,
          amount: Number(payRes.amount),
          mode: payRes.mode,
          accountRef: payRes.account_ref,
          utr: payRes.utr,
          status: payRes.status,
          paidAt: payRes.paid_at,
        }
      : null,
    review: revRes
      ? { rating: revRes.rating, comment: revRes.comment, createdAt: revRes.created_at }
      : null,
  };
}

async function resolveLiveRate(db, itemId, city) {
  const row = await db.queryOne(
    `SELECT price_per_unit, effective_from
     FROM rate_cards
     WHERE item_id = $1 AND city IN ($2, 'All Cities')
       AND effective_to IS NULL
     ORDER BY CASE WHEN city = $2 THEN 0 ELSE 1 END, effective_from DESC
     LIMIT 1`,
    [itemId, city]
  );
  if (!row) return { price: 0, updatedAt: null };
  const isCitySpecific = false;
  const multiplier = isCitySpecific ? 1 : getCityMultiplier(city);
  return {
    price: Math.round(Number(row.price_per_unit) * multiplier),
    updatedAt: row.effective_from,
  };
}

async function findPickupRow(db, idOrCode) {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrCode);
  if (isUuid) {
    return db.queryOne('SELECT * FROM pickups WHERE id = $1', [idOrCode]);
  }
  return db.queryOne('SELECT * FROM pickups WHERE UPPER(order_no) = UPPER($1)', [idOrCode]);
}

async function finalizeInvoiceAndPayout(db, pickupRow, actor, { deductions = null, bonusOverride = null } = {}) {
  const itemsRes = await db.query(
    'SELECT * FROM pickup_items WHERE pickup_id = $1 ORDER BY id ASC',
    [pickupRow.id]
  );

  // Apply Rate Lock Guarantee: max(booking_rate_snapshot, current_live_rate)
  const lineItems = [];
  for (const it of itemsRes.rows) {
    const live = await resolveLiveRate(db, it.item_id, pickupRow.city);
    const finalRate = applyRateLockMax(it.rate_snapshot, live.price);
    const qty = Number(it.actual_qty ?? it.declared_qty);
    const lineAmount = Math.round(qty * finalRate);

    await db.query(
      'UPDATE pickup_items SET actual_qty = $1, final_rate = $2, amount = $3 WHERE id = $4',
      [qty, finalRate, lineAmount, it.id]
    );
    lineItems.push({
      itemId: it.item_id,
      name: it.item_name,
      unit: it.unit,
      actualQty: qty,
      rateSnapshot: Number(it.rate_snapshot),
      finalRate,
    });
  }

  // Pull optional pending deductions from last WEIGHING event meta
  let pendingDeductions = deductions;
  if (!pendingDeductions) {
    const ev = await db.queryOne(
      `SELECT meta FROM order_events
       WHERE pickup_id = $1 AND to_status = 'WEIGHING'
       ORDER BY created_at DESC LIMIT 1`,
      [pickupRow.id]
    );
    if (ev && ev.meta && Array.isArray(ev.meta.deductions)) {
      pendingDeductions = ev.meta.deductions;
    } else {
      pendingDeductions = [];
    }
  }

  const sparePartBonus =
    bonusOverride !== null && bonusOverride !== undefined
      ? Math.max(0, Number(bonusOverride))
      : Number(pickupRow.spare_part_bonus || 0);

  const split = computeInvoiceSplit({
    lineItems,
    sparePartBonus,
    platformFee: Number(pickupRow.platform_fee || 0),
    deductions: pendingDeductions,
    couponBonus: Number(pickupRow.coupon_discount || 0),
  });

  const existingInv = await db.queryOne('SELECT * FROM invoices WHERE pickup_id = $1', [pickupRow.id]);
  let invoice;
  if (existingInv) {
    invoice = await db.queryOne(
      `UPDATE invoices
       SET gross_amount = $1, spare_part_bonus = $2, platform_fee = $3,
           deductions = $4::jsonb, deduction_total = $5, coupon_discount = $6, net_payout = $7
       WHERE id = $8 RETURNING *`,
      [
        split.grossAmount,
        split.sparePartBonus,
        split.platformFee,
        JSON.stringify(split.deductions),
        split.deductionTotal,
        split.couponBonus,
        split.netPayout,
        existingInv.id,
      ]
    );
  } else {
    const invNo = `INV-${new Date().getFullYear()}-${String(pickupRow.order_no).replace(/[^0-9]/g, '') || crypto.randomInt(1000, 9999)}`;
    invoice = await db.queryOne(
      `INSERT INTO invoices (invoice_no, pickup_id, gross_amount, spare_part_bonus, platform_fee, deductions, deduction_total, coupon_discount, net_payout)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9) RETURNING *`,
      [
        invNo,
        pickupRow.id,
        split.grossAmount,
        split.sparePartBonus,
        split.platformFee,
        JSON.stringify(split.deductions),
        split.deductionTotal,
        split.couponBonus,
        split.netPayout,
      ]
    );
  }

  // Record payout (Wallet credits real DB wallet_balance!)
  const existingPayout = await db.queryOne('SELECT * FROM payouts WHERE invoice_id = $1', [invoice.id]);
  let payout = existingPayout;
  if (!existingPayout) {
    const utr = generateUtr(pickupRow.payout_method);
    const isWallet = pickupRow.payout_method === 'Wallet' && pickupRow.user_id;
    payout = await db.queryOne(
      `INSERT INTO payouts (invoice_id, pickup_id, user_id, amount, mode, account_ref, utr, status, paid_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'SUCCESS',NOW()) RETURNING *`,
      [
        invoice.id,
        pickupRow.id,
        pickupRow.user_id,
        split.netPayout,
        pickupRow.payout_method,
        pickupRow.payout_account || pickupRow.phone,
        utr,
      ]
    );

    if (isWallet) {
      const u = await db.queryOne(
        'UPDATE users SET wallet_balance = wallet_balance + $1 WHERE id = $2 RETURNING wallet_balance',
        [split.netPayout, pickupRow.user_id]
      );
      await db.query(
        `INSERT INTO wallet_txns (user_id, type, amount, ref_type, ref_id, description, balance_after)
         VALUES ($1, 'credit', $2, 'pickup_payout', $3, $4, $5)`,
        [
          pickupRow.user_id,
          split.netPayout,
          pickupRow.order_no,
          `Instant scrap payout for ${pickupRow.order_no}`,
          u ? u.wallet_balance : split.netPayout,
        ]
      );
    }
  }

  // Mark pickup completed + increment picker counter
  await db.query(
    `UPDATE pickups SET status = 'COMPLETED', spare_part_bonus = $1, updated_at = NOW() WHERE id = $2`,
    [sparePartBonus, pickupRow.id]
  );
  if (pickupRow.assigned_picker_id) {
    await db.query(
      'UPDATE pickers SET total_pickups = total_pickups + 1 WHERE user_id = $1',
      [pickupRow.assigned_picker_id]
    );
  }
  await recordOrderEvent(db, {
    pickupId: pickupRow.id,
    fromStatus: pickupRow.status,
    toStatus: 'COMPLETED',
    actor,
    note: `Invoice ${invoice.invoice_no} issued & Rs. ${split.netPayout.toLocaleString()} paid via ${pickupRow.payout_method} (UTR: ${payout.utr}).`,
    meta: { invoiceNo: invoice.invoice_no, utr: payout.utr, netPayout: split.netPayout },
  });

  return { invoice, payout, split };
}

function buildPrintableInvoiceHtml(p) {
  const inv = p.invoice;
  const rowsHtml = p.items
    .map((it) => {
      const qty = it.actualQty !== null ? it.actualQty : it.declaredQty;
      const rate = it.finalRate !== null ? it.finalRate : it.rateSnapshot;
      const amt = Math.round(qty * rate);
      return `
        <tr>
          <td>${escapeHtml(it.name)}</td>
          <td style="text-align:center">${qty} ${escapeHtml(it.unit)}</td>
          <td style="text-align:right">Rs. ${rate.toLocaleString()}</td>
          <td style="text-align:right"><strong>Rs. ${amt.toLocaleString()}</strong></td>
        </tr>`;
    })
    .join('');

  const deductionsHtml = (inv.deductions || [])
    .map(
      (d) =>
        `<tr><td colspan="3">${escapeHtml(d.reason)}</td><td style="text-align:right;color:#b91c1c">- Rs. ${Number(d.amount).toLocaleString()}</td></tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Invoice ${escapeHtml(inv.invoiceNo)} — puranaKart</title>
<style>
  body{font-family:Arial,Helvetica,sans-serif;background:#f4faf5;color:#0b331c;margin:0;padding:24px}
  .card{max-width:720px;margin:0 auto;background:#fff;border:1px solid #cbe2d3;border-radius:16px;padding:32px;box-shadow:0 8px 24px rgba(11,70,37,.08)}
  .top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0b4625;padding-bottom:16px;margin-bottom:20px}
  h1{margin:0;color:#0b4625;font-size:24px}
  .muted{color:#4a6856;font-size:13px}
  table{width:100%;border-collapse:collapse;margin:16px 0}
  th,td{padding:10px 8px;border-bottom:1px solid #e2eee6;font-size:14px}
  th{background:#f4faf5;text-align:left;color:#0b4625}
  .total-row td{font-size:18px;font-weight:800;color:#0b4625;border-top:2px solid #0b4625;background:#d8ede0}
  .meta-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:18px;font-size:13px}
  .print-btn{background:#0b4625;color:#fff;border:0;padding:10px 18px;border-radius:10px;font-weight:700;cursor:pointer}
  @media print{.no-print{display:none}body{background:#fff;padding:0}.card{box-shadow:none;border:none}}
</style>
</head>
<body>
  <div class="card">
    <div class="no-print" style="text-align:right;margin-bottom:12px">
      <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
    </div>
    <div class="top">
      <div>
        <h1>puranaKart</h1>
        <div class="muted">Recycle • Reuse • Renew — Digital Scale Verified Receipt</div>
      </div>
      <div style="text-align:right">
        <div style="font-weight:800;font-size:15px">${escapeHtml(inv.invoiceNo)}</div>
        <div class="muted">Order: ${escapeHtml(p.orderNo)}</div>
        <div class="muted">Date: ${new Date(inv.createdAt).toLocaleString()}</div>
      </div>
    </div>
    <div class="meta-grid">
      <div>
        <strong>Seller Details</strong><br/>
        ${escapeHtml(p.sellerName)}<br/>
        ${escapeHtml(p.phone)}<br/>
        ${escapeHtml(p.address)}, ${escapeHtml(p.city)}
      </div>
      <div style="text-align:right">
        <strong>Payout Details</strong><br/>
        Method: ${escapeHtml(p.payoutMethod)}<br/>
        Account: ${escapeHtml(p.payoutAccount || p.phone)}<br/>
        UTR / Ref: <code>${escapeHtml(p.payout ? p.payout.utr : 'PENDING')}</code>
      </div>
    </div>
    <table>
      <thead>
        <tr>
          <th>Item</th>
          <th style="text-align:center">Verified Qty</th>
          <th style="text-align:right">Rate Applied</th>
          <th style="text-align:right">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        <tr><td colspan="3"><strong>Gross Scrap Value</strong></td><td style="text-align:right"><strong>Rs. ${inv.grossAmount.toLocaleString()}</strong></td></tr>
        ${inv.sparePartBonus > 0 ? `<tr><td colspan="3">Working Spare-Part Bonus</td><td style="text-align:right;color:#158a24">+ Rs. ${inv.sparePartBonus.toLocaleString()}</td></tr>` : ''}
        ${inv.couponDiscount > 0 ? `<tr><td colspan="3">Promo / Coupon Bonus (${escapeHtml(p.couponCode || 'PROMO')})</td><td style="text-align:right;color:#158a24">+ Rs. ${inv.couponDiscount.toLocaleString()}</td></tr>` : ''}
        <tr><td colspan="3">Platform Pickup Fee (Upfront)</td><td style="text-align:right">${inv.platformFee > 0 ? `- Rs. ${inv.platformFee.toLocaleString()}` : 'FREE'}</td></tr>
        ${deductionsHtml}
        <tr class="total-row"><td colspan="3">Net Paid to Seller</td><td style="text-align:right">Rs. ${inv.netPayout.toLocaleString()}</td></tr>
      </tbody>
    </table>
    <div class="muted" style="margin-top:16px;text-align:center">
      Guaranteed rate protection: max(booking rate, pickup-day live rate) applied. Verified digitally by puranaKart.
    </div>
  </div>
</body>
</html>`;
}

function createApiHandler() {
  return async function handleApi(req, res, parsedUrl) {
    const pathname = parsedUrl.pathname;
    const method = req.method.toUpperCase();

    try {
      await ensureDbReady();
      const db = getDb();

      // 1. Health & Platform Configuration
      if (pathname === '/api/health' && method === 'GET') {
        const dbHealth = await db.healthCheck();
        const counts = await db.queryOne(`
          SELECT
            (SELECT COUNT(*)::int FROM items WHERE is_active = TRUE) AS rates,
            (SELECT COUNT(*)::int FROM spare_parts WHERE is_active = TRUE) AS spare_parts,
            (SELECT COUNT(*)::int FROM pickups) AS pickups,
            (SELECT COUNT(*)::int FROM factory_rfqs) AS rfqs,
            (SELECT COUNT(*)::int FROM users) AS users
        `);
        return sendJson(res, 200, {
          ok: true,
          service: 'puranaKart',
          database: dbHealth,
          blobConfigured: Boolean(config.BLOB_READ_WRITE_TOKEN),
          emailProvider: config.RESEND_API_KEY ? 'resend' : 'demo',
          currency: config.CURRENCY_SYMBOL,
          currencyCode: config.CURRENCY_CODE,
          platformFeeFlat: config.PLATFORM_FEE_FLAT,
          platformFeeWaiveAbove: config.PLATFORM_FEE_WAIVE_ABOVE,
          minFreePickupKg: config.MIN_FREE_PICKUP_KG,
          serviceCities: config.SERVICE_CITIES,
          payoutMethods: config.PAYOUT_METHODS,
          freeGifts: config.FREE_GIFTS,
          rejectList: config.REJECT_LIST,
          theme: config.THEME,
          counts: {
            rates: counts.rates,
            spareParts: counts.spare_parts,
            pickups: counts.pickups,
            rfqs: counts.rfqs,
            users: counts.users,
          },
        });
      }

      // 2. Email Signup + Verification Code Flow
      if (pathname === '/api/auth/signup/request-code' && method === 'POST') {
        const body = await parseJsonBody(req);
        const name = String(body.name || '').trim();
        const email = normalizeEmail(body.email);
        const password = String(body.password || '');
        const phone = normalizePhone(body.phone || '');
        const city = config.SERVICE_CITIES.includes(body.city) ? body.city : 'Lahore';

        if (!name || name.length < 2) {
          return sendError(res, 400, 'Please enter your full name.');
        }
        if (!isValidEmail(email)) {
          return sendError(res, 400, 'Please enter a valid email address.');
        }
        if (password.length < 6) {
          return sendError(res, 400, 'Password must be at least 6 characters long.');
        }

        const existingUser = await db.queryOne('SELECT id FROM users WHERE email = $1', [email]);
        if (existingUser) {
          return sendError(res, 409, 'An account with this email already exists. Please log in instead.');
        }

        // Rate limit: max 3 codes per 10 minutes
        const rateCheck = await db.queryOne(
          `SELECT COUNT(*)::int AS cnt FROM email_verification_codes
           WHERE email = $1 AND purpose = 'signup' AND created_at > NOW() - INTERVAL '10 minutes'`,
          [email]
        );
        if (rateCheck && rateCheck.cnt >= 3) {
          return sendError(res, 429, 'Too many verification requests. Please wait a few minutes and try again.');
        }

        const code = generateEmailCode();
        const codeHash = hashCode(email, code);
        const passwordHash = hashPassword(password);

        await db.query(
          `INSERT INTO email_verification_codes
             (email, purpose, code_hash, pending_name, pending_phone, pending_city, pending_password_hash, expires_at)
           VALUES ($1, 'signup', $2, $3, $4, $5, $6, NOW() + INTERVAL '10 minutes')`,
          [email, codeHash, name, phone, city, passwordHash]
        );

        const mailResult = await sendVerificationEmail({ to: email, name, code, purpose: 'signup' });
        const response = {
          ok: true,
          email,
          deliveryMode: mailResult.deliveryMode,
          message: mailResult.message,
          expiresInMinutes: 10,
        };
        if (!mailResult.sent && config.DEMO_AUTH_CODE_FALLBACK) {
          response.demoVerificationCode = code;
        }
        return sendJson(res, 200, response);
      }

      if (pathname === '/api/auth/signup/verify' && method === 'POST') {
        const body = await parseJsonBody(req);
        const email = normalizeEmail(body.email);
        const code = String(body.code || '').trim();

        if (!isValidEmail(email) || !/^\d{6}$/.test(code)) {
          return sendError(res, 400, 'Please enter a valid email and 6-digit verification code.');
        }

        const entry = await db.queryOne(
          `SELECT * FROM email_verification_codes
           WHERE email = $1 AND purpose = 'signup' AND consumed_at IS NULL
           ORDER BY created_at DESC LIMIT 1`,
          [email]
        );
        if (!entry) {
          return sendError(res, 404, 'No pending verification code found for this email. Please sign up again.');
        }
        if (new Date(entry.expires_at).getTime() < Date.now()) {
          return sendError(res, 400, 'Verification code has expired. Please request a new code.');
        }
        if (entry.attempts >= 5) {
          return sendError(res, 429, 'Too many wrong attempts. Please request a new verification code.');
        }

        if (!verifyCodeHash(email, code, entry.code_hash)) {
          await db.query('UPDATE email_verification_codes SET attempts = attempts + 1 WHERE id = $1', [entry.id]);
          return sendError(res, 401, 'Invalid verification code. Please check and try again.');
        }

        await db.query('UPDATE email_verification_codes SET consumed_at = NOW() WHERE id = $1', [entry.id]);

        // Create verified user account
        const user = await db.queryOne(
          `INSERT INTO users (email, password_hash, name, phone, city, role, email_verified, referral_code, wallet_balance)
           VALUES ($1, $2, $3, $4, $5, 'customer', TRUE, $6, 0)
           ON CONFLICT (email) DO UPDATE SET email_verified = TRUE
           RETURNING id, email, name, phone, city, role, email_verified, wallet_balance, referral_code`,
          [
            email,
            entry.pending_password_hash,
            entry.pending_name,
            entry.pending_phone || '',
            entry.pending_city || 'Lahore',
            generateReferralCode(entry.pending_name),
          ]
        );

        const token = signToken({
          sub: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
        });

        return sendJson(res, 201, {
          ok: true,
          message: 'Email verified! Your puranaKart account is now active.',
          token,
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            phone: user.phone,
            city: user.city,
            role: user.role,
            emailVerified: user.email_verified,
            walletBalance: Number(user.wallet_balance),
            referralCode: user.referral_code,
          },
        });
      }

      // 3. Login with Email + Password (All roles: customer / picker / admin)
      if ((pathname === '/api/auth/login' || pathname === '/api/auth/admin-login') && method === 'POST') {
        const body = await parseJsonBody(req);
        const email = normalizeEmail(body.email);
        const password = String(body.password || '');

        if (!isValidEmail(email) || !password) {
          return sendError(res, 400, 'Email and password are required.');
        }

        const user = await db.queryOne('SELECT * FROM users WHERE email = $1 AND is_active = TRUE', [email]);
        if (!user || !verifyPassword(password, user.password_hash)) {
          return sendError(res, 401, 'Invalid email or password.');
        }
        if (!user.email_verified) {
          return sendError(res, 403, 'Please verify your email address before logging in.');
        }
        if (pathname === '/api/auth/admin-login' && user.role !== 'admin') {
          return sendError(res, 403, 'Admin privileges required.');
        }

        const token = signToken({
          sub: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
        });

        return sendJson(res, 200, {
          ok: true,
          token,
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            phone: user.phone,
            city: user.city,
            role: user.role,
            emailVerified: user.email_verified,
            walletBalance: Number(user.wallet_balance),
            referralCode: user.referral_code,
          },
        });
      }

      if (pathname === '/api/auth/me' && method === 'GET') {
        const auth = getAuthUser(req);
        if (!auth) return sendError(res, 401, 'Not logged in.');
        const user = await db.queryOne(
          'SELECT id, email, name, phone, city, role, email_verified, wallet_balance, referral_code FROM users WHERE id = $1',
          [auth.sub]
        );
        if (!user) return sendError(res, 401, 'Account not found.');
        return sendJson(res, 200, {
          ok: true,
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            phone: user.phone,
            city: user.city,
            role: user.role,
            emailVerified: user.email_verified,
            walletBalance: Number(user.wallet_balance),
            referralCode: user.referral_code,
          },
        });
      }

      if (pathname === '/api/wallet' && method === 'GET') {
        const auth = requireRoles(req, res, ['customer', 'picker', 'admin', 'hub_manager', 'support', 'b2b_client']);
        if (!auth) return;
        const user = await db.queryOne('SELECT wallet_balance, referral_code FROM users WHERE id = $1', [auth.sub]);
        const txns = await db.query(
          'SELECT id, type, amount, ref_type, ref_id, description, balance_after, created_at FROM wallet_txns WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30',
          [auth.sub]
        );
        return sendJson(res, 200, {
          ok: true,
          balance: Number(user ? user.wallet_balance : 0),
          referralCode: user ? user.referral_code : null,
          transactions: txns.rows.map((t) => ({
            id: t.id,
            type: t.type,
            amount: Number(t.amount),
            refType: t.ref_type,
            refId: t.ref_id,
            description: t.description,
            balanceAfter: Number(t.balance_after),
            createdAt: t.created_at,
          })),
        });
      }

      // 4. Vercel Blob Photo Upload (Scale proof & item photos)
      if (pathname === '/api/uploads/photo' && method === 'POST') {
        const auth = requireRoles(req, res, ['customer', 'picker', 'admin']);
        if (!auth) return;
        const body = await parseJsonBody(req);
        try {
          const uploaded = await uploadImageToBlob({
            dataUrl: body.dataUrl,
            folder: body.folder || (auth.role === 'picker' ? 'scale-photos' : 'item-photos'),
            fileName: body.fileName || auth.role,
          });
          return sendJson(res, 201, { ok: true, ...uploaded });
        } catch (err) {
          if (err.message === 'BLOB_NOT_CONFIGURED') {
            return sendError(res, 503, 'Blob storage token is not configured.');
          }
          if (err.message === 'INVALID_IMAGE_DATA' || err.message === 'UNSUPPORTED_IMAGE_TYPE') {
            return sendError(res, 400, 'Please upload a valid JPG, PNG, or WebP image.');
          }
          if (err.message === 'IMAGE_SIZE_INVALID') {
            return sendError(res, 400, 'Image must be smaller than 4 MB.');
          }
          return sendError(res, 500, 'Photo upload failed.');
        }
      }

      // 5. Scrap Rates Catalog (Live Pakistani Rate Cards)
      if (pathname === '/api/rates' && method === 'GET') {
        const category = parsedUrl.searchParams.get('category') || '';
        const q = (parsedUrl.searchParams.get('q') || '').trim().toLowerCase();
        const city = parsedUrl.searchParams.get('city') || 'All Cities';
        const popularOnly = parsedUrl.searchParams.get('popular') === 'true';
        const multiplier = getCityMultiplier(city);

        const rowsRes = await db.query(`
          SELECT
            i.id, i.code, i.name, i.unit, i.min_qty, i.base_rate, i.spare_bonus_max,
            i.badge, i.note, i.reject_note, i.factory_output, i.icon_key, i.popular,
            c.name AS category_name,
            COALESCE(rc.price_per_unit, i.base_rate) AS live_rate,
            rc.effective_from AS rate_updated_at
          FROM items i
          JOIN categories c ON c.id = i.category_id
          LEFT JOIN LATERAL (
            SELECT price_per_unit, effective_from
            FROM rate_cards
            WHERE item_id = i.id AND city IN ($1, 'All Cities') AND effective_to IS NULL
            ORDER BY CASE WHEN city = $1 THEN 0 ELSE 1 END, effective_from DESC
            LIMIT 1
          ) rc ON TRUE
          WHERE i.is_active = TRUE
          ORDER BY c.sort_order ASC, i.id ASC
        `, [city]);

        let latestUpdate = null;
        let items = rowsRes.rows.map((r) => {
          if (r.rate_updated_at && (!latestUpdate || new Date(r.rate_updated_at) > new Date(latestUpdate))) {
            latestUpdate = r.rate_updated_at;
          }
          const currentRate = Math.round(Number(r.live_rate) * multiplier);
          return {
            id: r.code,
            itemId: r.id,
            name: r.name,
            category: r.category_name,
            unit: r.unit,
            minQty: Number(r.min_qty),
            baseRate: Math.round(Number(r.base_rate) * multiplier),
            currentRate: Number(r.live_rate),
            effectiveRate: currentRate,
            spareBonusMax: Number(r.spare_bonus_max),
            badge: r.badge,
            note: r.note,
            rejectNote: r.reject_note,
            factoryOutput: r.factory_output,
            iconKey: r.icon_key,
            popular: Boolean(r.popular),
            city,
            updatedAt: r.rate_updated_at,
            updatedAgo: formatTimeAgo(r.rate_updated_at),
          };
        });

        const categories = ['All', ...new Set(items.map((r) => r.category))];
        if (category && category !== 'All') {
          items = items.filter((r) => r.category === category);
        }
        if (popularOnly) {
          items = items.filter((r) => r.popular);
        }
        if (q) {
          items = items.filter(
            (r) =>
              r.name.toLowerCase().includes(q) ||
              r.category.toLowerCase().includes(q) ||
              (r.note && r.note.toLowerCase().includes(q)) ||
              (r.factoryOutput && r.factoryOutput.toLowerCase().includes(q))
          );
        }

        return sendJson(res, 200, {
          ok: true,
          currency: config.CURRENCY_SYMBOL,
          city,
          zones: ['All Cities', ...config.SERVICE_CITIES],
          categories,
          rejectList: config.REJECT_LIST,
          minFreePickupKg: config.MIN_FREE_PICKUP_KG,
          platformFeeFlat: config.PLATFORM_FEE_FLAT,
          platformFeeWaiveAbove: config.PLATFORM_FEE_WAIVE_ABOVE,
          lastUpdatedAt: latestUpdate,
          lastUpdatedAgo: formatTimeAgo(latestUpdate),
          items,
        });
      }

      if (pathname === '/api/rates' && method === 'POST') {
        const actor = requireRoles(req, res, ['admin']);
        if (!actor) return;
        const body = await parseJsonBody(req);
        const name = String(body.name || '').trim();
        const categoryName = String(body.category || '').trim();
        const unit = body.unit === 'unit' ? 'unit' : 'kg';
        const currentRate = Number(body.currentRate);
        const baseRate = Number(body.baseRate || Math.round(currentRate * 0.85));
        const spareBonusMax = Math.max(0, Number(body.spareBonusMax || 0));

        if (!name || !categoryName || !Number.isFinite(currentRate) || currentRate <= 0) {
          return sendError(res, 400, 'Name, category, and a positive currentRate are required.');
        }

        const slug = categoryName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        const cat = await db.queryOne(
          `INSERT INTO categories (slug, name, sort_order) VALUES ($1, $2, 99)
           ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name RETURNING id, name`,
          [slug, categoryName]
        );
        const code = `rate-${Date.now().toString().slice(-6)}`;
        const created = await db.queryOne(
          `INSERT INTO items (code, category_id, name, unit, min_qty, base_rate, spare_bonus_max, badge, note, reject_note, factory_output, icon_key, popular)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
          [
            code, cat.id, name, unit, Math.max(1, Number(body.minQty || 1)),
            baseRate, spareBonusMax, String(body.badge || 'Updated').trim(),
            String(body.note || '').trim(), String(body.rejectNote || '').trim(),
            String(body.factoryOutput || 'Sorted industrial feedstock').trim(),
            String(body.iconKey || 'tools').trim(), Boolean(body.popular),
          ]
        );
        await db.query(
          `INSERT INTO rate_cards (item_id, city, price_per_unit, effective_from, updated_by)
           VALUES ($1, 'All Cities', $2, NOW(), $3)`,
          [created.id, currentRate, actor.sub]
        );
        await logAudit(db, {
          actor, action: 'CREATE_RATE', entityType: 'item', entityId: created.code,
          afterData: { name, category: cat.name, currentRate, unit },
        });
        return sendJson(res, 201, { ok: true, item: { id: created.code, name, category: cat.name, currentRate, effectiveRate: currentRate, unit } });
      }

      const rateMatch = pathname.match(/^\/api\/rates\/([^/]+)$/);
      if (rateMatch && (method === 'PUT' || method === 'PATCH')) {
        const actor = requireRoles(req, res, ['admin']);
        if (!actor) return;
        const rateCode = decodeURIComponent(rateMatch[1]);
        const body = await parseJsonBody(req);
        const prev = await db.queryOne('SELECT * FROM items WHERE code = $1', [rateCode]);
        if (!prev) return sendError(res, 404, 'Rate item not found.');

        const nextRate = body.currentRate !== undefined ? Number(body.currentRate) : null;
        if (nextRate !== null && (!Number.isFinite(nextRate) || nextRate <= 0)) {
          return sendError(res, 400, 'currentRate must be a positive number.');
        }

        const updated = await db.queryOne(
          `UPDATE items
           SET name = COALESCE($1, name),
               base_rate = COALESCE($2, base_rate),
               spare_bonus_max = COALESCE($3, spare_bonus_max),
               badge = COALESCE($4, badge),
               note = COALESCE($5, note),
               popular = COALESCE($6, popular)
           WHERE id = $7 RETURNING *`,
          [
            body.name !== undefined ? String(body.name).trim() : null,
            body.baseRate !== undefined ? Number(body.baseRate) : null,
            body.spareBonusMax !== undefined ? Math.max(0, Number(body.spareBonusMax)) : null,
            body.badge !== undefined ? String(body.badge).trim() : null,
            body.note !== undefined ? String(body.note).trim() : null,
            body.popular !== undefined ? Boolean(body.popular) : null,
            prev.id,
          ]
        );

        if (nextRate !== null) {
          await db.query(
            `UPDATE rate_cards SET effective_to = NOW() WHERE item_id = $1 AND city = 'All Cities' AND effective_to IS NULL`,
            [prev.id]
          );
          await db.query(
            `INSERT INTO rate_cards (item_id, city, price_per_unit, effective_from, updated_by)
             VALUES ($1, 'All Cities', $2, NOW(), $3)`,
            [prev.id, nextRate, actor.sub]
          );
        }

        await logAudit(db, {
          actor, action: 'UPDATE_RATE', entityType: 'item', entityId: rateCode,
          beforeData: { name: prev.name, baseRate: prev.base_rate },
          afterData: { name: updated.name, currentRate: nextRate },
        });
        return sendJson(res, 200, { ok: true, item: { id: updated.code, name: updated.name, currentRate: nextRate } });
      }

      if (rateMatch && method === 'DELETE') {
        const actor = requireRoles(req, res, ['admin']);
        if (!actor) return;
        const rateCode = decodeURIComponent(rateMatch[1]);
        const removed = await db.queryOne(
          'UPDATE items SET is_active = FALSE WHERE code = $1 RETURNING code, name',
          [rateCode]
        );
        if (!removed) return sendError(res, 404, 'Rate item not found.');
        await logAudit(db, { actor, action: 'DELETE_RATE', entityType: 'item', entityId: rateCode, beforeData: removed });
        return sendJson(res, 200, { ok: true, deleted: removed });
      }

      // 6. Coupons
      if (pathname === '/api/coupons' && method === 'GET') {
        const auth = getAuthUser(req);
        const isAdmin = auth && auth.role === 'admin';
        const rows = (await db.query(
          isAdmin
            ? 'SELECT * FROM coupons ORDER BY created_at DESC'
            : 'SELECT code, description, type, value, min_order, max_discount, valid_till FROM coupons WHERE is_active = TRUE AND (valid_till IS NULL OR valid_till > NOW()) ORDER BY id ASC'
        )).rows;
        return sendJson(res, 200, { ok: true, items: rows });
      }

      if (pathname === '/api/coupons/validate' && method === 'POST') {
        const body = await parseJsonBody(req);
        const code = String(body.code || '').trim().toUpperCase();
        const grossAmount = Number(body.grossAmount || 0);
        if (!code) return sendError(res, 400, 'Please enter a coupon code.');

        const coupon = await db.queryOne(
          'SELECT * FROM coupons WHERE UPPER(code) = $1 AND is_active = TRUE',
          [code]
        );
        if (!coupon) return sendError(res, 404, 'Invalid or inactive coupon code.');
        if (coupon.valid_till && new Date(coupon.valid_till).getTime() < Date.now()) {
          return sendError(res, 400, 'This coupon has expired.');
        }
        if (grossAmount < Number(coupon.min_order || 0)) {
          return sendError(res, 400, `Minimum pickup estimate of Rs. ${Number(coupon.min_order).toLocaleString()} required for ${coupon.code}.`);
        }
        const bonus = calculateCouponBonus(coupon, grossAmount);
        return sendJson(res, 200, {
          ok: true,
          coupon: {
            code: coupon.code,
            description: coupon.description,
            type: coupon.type,
            value: Number(coupon.value),
            bonusAmount: bonus,
          },
        });
      }

      if (pathname === '/api/admin/coupons' && method === 'POST') {
        const actor = requireRoles(req, res, ['admin']);
        if (!actor) return;
        const body = await parseJsonBody(req);
        const code = String(body.code || '').trim().toUpperCase();
        const type = body.type === 'percent' ? 'percent' : 'flat';
        const value = Number(body.value);
        if (!code || !Number.isFinite(value) || value <= 0) {
          return sendError(res, 400, 'Valid code and positive value are required.');
        }
        const row = await db.queryOne(
          `INSERT INTO coupons (code, description, type, value, min_order, max_discount, valid_till, is_active)
           VALUES ($1,$2,$3,$4,$5,$6, NOW() + INTERVAL '180 days', TRUE)
           ON CONFLICT (code) DO UPDATE SET value = EXCLUDED.value, min_order = EXCLUDED.min_order, is_active = TRUE
           RETURNING *`,
          [code, String(body.description || '').trim(), type, value, Math.max(0, Number(body.minOrder || 0)), body.maxDiscount ? Number(body.maxDiscount) : null]
        );
        await logAudit(db, { actor, action: 'UPSERT_COUPON', entityType: 'coupon', entityId: code, afterData: row });
        return sendJson(res, 201, { ok: true, coupon: row });
      }

      // 7. Pickups (List / Track / Create)
      if (pathname === '/api/pickups' && method === 'GET') {
        const auth = getAuthUser(req);
        const code = (parsedUrl.searchParams.get('code') || '').trim().toUpperCase();
        const phone = normalizePhone(parsedUrl.searchParams.get('phone') || '');
        const mine = parsedUrl.searchParams.get('mine') === 'true';

        let rows = [];
        if (auth && auth.role === 'admin' && !code && !phone && !mine) {
          rows = (await db.query('SELECT * FROM pickups ORDER BY created_at DESC LIMIT 100')).rows;
        } else if (mine && auth) {
          rows = (await db.query(
            'SELECT * FROM pickups WHERE user_id = $1 OR LOWER(seller_email) = LOWER($2) ORDER BY created_at DESC LIMIT 50',
            [auth.sub, auth.email]
          )).rows;
        } else if (code) {
          rows = (await db.query('SELECT * FROM pickups WHERE UPPER(order_no) = $1', [code])).rows;
        } else if (phone) {
          const suffix = phone.slice(-10);
          rows = (await db.query(
            "SELECT * FROM pickups WHERE RIGHT(REGEXP_REPLACE(phone, '[^0-9]', '', 'g'), 10) = RIGHT($1, 10) ORDER BY created_at DESC LIMIT 20",
            [suffix]
          )).rows;
        } else {
          return sendError(res, 400, 'Provide booking code, mobile number, or log in to view your pickups.');
        }

        const hydrated = await Promise.all(rows.map((r) => fetchPickupFull(db, r)));
        return sendJson(res, 200, { ok: true, items: hydrated });
      }

      if (pathname === '/api/pickups' && method === 'POST') {
        const auth = getAuthUser(req);
        const body = await parseJsonBody(req);
        const sellerName = String(body.sellerName || (auth && auth.name) || '').trim();
        const sellerEmail = normalizeEmail(body.sellerEmail || (auth && auth.email) || '');
        const phone = normalizePhone(body.phone);
        const city = config.SERVICE_CITIES.includes(body.city) ? body.city : 'Lahore';
        const address = String(body.address || '').trim();
        const landmark = String(body.landmark || '').trim();
        const floor = String(body.floor || '').trim();
        const pickupType = ['home', 'society_gate', 'office', 'workshop'].includes(body.pickupType)
          ? body.pickupType
          : 'home';
        const slotDate = String(body.slotDate || '').trim();
        const slotWindow = String(body.slotWindow || '11:00 AM - 01:00 PM').trim();
        const payoutMethod = config.PAYOUT_METHODS.includes(body.payoutMethod) ? body.payoutMethod : 'Cash';
        const payoutAccount = String(body.payoutAccount || phone).trim();
        const giftChoice = String(body.giftChoice || 'none').trim();
        const workingSparesIncluded = Boolean(body.workingSparesIncluded);
        const rawItems = Array.isArray(body.items) ? body.items : [];

        if (!sellerName || phone.length < 7 || !address || !slotDate || rawItems.length === 0) {
          return sendError(
            res,
            400,
            'Name, valid phone (+92), address, slot date, and at least one scrap item are required.'
          );
        }

        const resolvedItems = [];
        let estAmount = 0;
        let estWeightKg = 0;
        let maxBonus = 0;

        for (const entry of rawItems) {
          const item = await db.queryOne('SELECT * FROM items WHERE code = $1 AND is_active = TRUE', [entry.rateId]);
          const qty = Number(entry.estQty);
          if (!item || !Number.isFinite(qty) || qty <= 0) continue;
          const live = await resolveLiveRate(db, item.id, city);
          const rateSnapshot = live.price || Math.round(Number(item.base_rate) * getCityMultiplier(city));
          estAmount += Math.round(rateSnapshot * qty);
          if (item.unit === 'kg') estWeightKg += qty;
          else if (item.unit === 'quintal') estWeightKg += qty * 100;
          if (workingSparesIncluded && Number(item.spare_bonus_max) > 0) {
            maxBonus += Math.round(Number(item.spare_bonus_max) * Math.min(qty, 5));
          }
          resolvedItems.push({
            itemId: item.id,
            name: item.name,
            unit: item.unit,
            declaredQty: qty,
            rateSnapshot,
          });
        }

        if (resolvedItems.length === 0) {
          return sendError(res, 400, 'No valid scrap items with positive quantity were provided.');
        }

        const platformFee = calculatePlatformFee(estAmount);
        let couponCode = null;
        let couponDiscount = 0;
        let couponRow = null;
        if (body.couponCode) {
          const code = String(body.couponCode).trim().toUpperCase();
          couponRow = await db.queryOne(
            'SELECT * FROM coupons WHERE UPPER(code) = $1 AND is_active = TRUE AND (valid_till IS NULL OR valid_till > NOW())',
            [code]
          );
          if (couponRow && estAmount >= Number(couponRow.min_order || 0)) {
            couponCode = couponRow.code;
            couponDiscount = calculateCouponBonus(couponRow, estAmount);
          }
        }

        const hub = await db.queryOne(
          'SELECT id FROM hubs WHERE city = $1 ORDER BY id ASC LIMIT 1',
          [city]
        );
        const seqRes = await db.queryOne('SELECT COUNT(*)::int AS cnt FROM pickups');
        const orderNo = `PKP-${1001 + (seqRes ? seqRes.cnt : 0) + crypto.randomInt(0, 9)}`;
        const qrToken = generateQrToken();
        const otpCode = generateDoorstepOtp();
        const sparePartBonus = workingSparesIncluded ? Math.round(maxBonus * 0.5) : 0;

        // Ensure unique orderNo on rare collision
        const finalOrderNo = (await db.queryOne('SELECT 1 FROM pickups WHERE order_no = $1', [orderNo]))
          ? `PKP-${Date.now().toString().slice(-5)}`
          : orderNo;

        const created = await db.queryOne(
          `INSERT INTO pickups (
             order_no, user_id, seller_name, seller_email, phone, city, address, landmark, floor,
             pickup_type, slot_date, slot_window, status, est_weight_kg, est_amount, platform_fee,
             coupon_code, coupon_discount, gift_choice, working_spares_included, spare_part_bonus,
             qr_token, otp_code, payout_method, payout_account, hub_id, instructions, crew_note, item_photo_url
           ) VALUES (
             $1,$2,$3,$4,$5,$6,$7,$8,$9,
             $10,$11::date,$12,'CREATED',$13,$14,$15,
             $16,$17,$18,$19,$20,
             $21,$22,$23,$24,$25,$26,$27,$28
           ) RETURNING *`,
          [
            finalOrderNo,
            auth ? auth.sub : null,
            sellerName,
            sellerEmail || null,
            phone,
            city,
            address,
            landmark,
            floor,
            pickupType,
            slotDate,
            slotWindow,
            estWeightKg,
            estAmount,
            platformFee,
            couponCode,
            couponDiscount,
            giftChoice,
            workingSparesIncluded,
            sparePartBonus,
            qrToken,
            otpCode,
            payoutMethod,
            payoutAccount,
            hub ? hub.id : null,
            String(body.notes || '').trim(),
            'Pending Scrap Hero assignment & digital scale inspection.',
            body.itemPhotoUrl ? String(body.itemPhotoUrl) : null,
          ]
        );

        for (const it of resolvedItems) {
          await db.query(
            `INSERT INTO pickup_items (pickup_id, item_id, item_name, unit, declared_qty, rate_snapshot)
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [created.id, it.itemId, it.name, it.unit, it.declaredQty, it.rateSnapshot]
          );
        }

        if (couponRow && couponDiscount > 0) {
          await db.query(
            `INSERT INTO coupon_redemptions (coupon_id, user_id, pickup_id, discount_amount)
             VALUES ($1, $2, $3, $4)`,
            [couponRow.id, auth ? auth.sub : null, created.id, couponDiscount]
          );
          await db.query('UPDATE coupons SET used_count = used_count + 1 WHERE id = $1', [couponRow.id]);
        }

        await recordOrderEvent(db, {
          pickupId: created.id,
          fromStatus: null,
          toStatus: 'CREATED',
          actor: auth,
          note: `Pickup booked for ${slotDate} (${slotWindow}). Rate snapshot locked.`,
        });

        const hydrated = await fetchPickupFull(db, created);
        return sendJson(res, 201, { ok: true, pickup: hydrated });
      }

      // 8. Pickup Actions (Cancel, Reschedule, Confirm Weight, Review, Dispute, Admin Patch)
      const pickupActionMatch = pathname.match(/^\/api\/pickups\/([^/]+)\/(cancel|reschedule|confirm-weight|review|dispute)$/);
      if (pickupActionMatch && method === 'POST') {
        const idOrCode = decodeURIComponent(pickupActionMatch[1]);
        const action = pickupActionMatch[2];
        const body = await parseJsonBody(req);
        const auth = getAuthUser(req);
        const row = await findPickupRow(db, idOrCode);
        if (!row) return sendError(res, 404, 'Pickup order not found.');

        if (action === 'cancel') {
          if (!CUSTOMER_CANCEL_FREE_BEFORE.has(row.status) && !(auth && auth.role === 'admin')) {
            return sendError(res, 400, 'Picker is already on the way or order is completed. Contact support to cancel.');
          }
          const updated = await db.queryOne(
            `UPDATE pickups SET status = 'CANCELLED_BY_USER', cancelled_reason = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
            [String(body.reason || 'Cancelled by seller').trim(), row.id]
          );
          await recordOrderEvent(db, {
            pickupId: row.id, fromStatus: row.status, toStatus: 'CANCELLED_BY_USER', actor: auth,
            note: String(body.reason || 'Cancelled free before picker dispatch.'),
          });
          return sendJson(res, 200, { ok: true, pickup: await fetchPickupFull(db, updated) });
        }

        if (action === 'reschedule') {
          if (!CUSTOMER_CANCEL_FREE_BEFORE.has(row.status)) {
            return sendError(res, 400, 'Order can only be rescheduled before the picker starts travelling.');
          }
          if (Number(row.reschedule_count || 0) >= config.MAX_RESCHEDULES) {
            return sendError(res, 400, `Maximum ${config.MAX_RESCHEDULES} reschedules reached for this pickup.`);
          }
          const slotDate = String(body.slotDate || '').trim();
          const slotWindow = String(body.slotWindow || row.slot_window).trim();
          if (!slotDate) return sendError(res, 400, 'Please select a new slot date.');

          const updated = await db.queryOne(
            `UPDATE pickups SET status = 'RESCHEDULED', slot_date = $1::date, slot_window = $2, reschedule_count = reschedule_count + 1, updated_at = NOW() WHERE id = $3 RETURNING *`,
            [slotDate, slotWindow, row.id]
          );
          await recordOrderEvent(db, {
            pickupId: row.id, fromStatus: row.status, toStatus: 'RESCHEDULED', actor: auth,
            note: `Rescheduled to ${slotDate} (${slotWindow}).`,
          });
          return sendJson(res, 200, { ok: true, pickup: await fetchPickupFull(db, updated) });
        }

        if (action === 'confirm-weight') {
          if (!['WEIGHING', 'VERIFIED', 'ARRIVED', 'WEIGHT_CONFIRMED'].includes(row.status)) {
            return sendError(res, 400, 'Weights are not ready for confirmation yet.');
          }
          await db.query('UPDATE weighments SET is_confirmed_by_user = TRUE WHERE pickup_id = $1', [row.id]);
          await recordOrderEvent(db, {
            pickupId: row.id, fromStatus: row.status, toStatus: 'WEIGHT_CONFIRMED', actor: auth,
            note: 'Customer confirmed live digital scale weights.',
          });
          row.status = 'WEIGHT_CONFIRMED';
          await finalizeInvoiceAndPayout(db, row, auth);
          const refreshed = await findPickupRow(db, row.id);
          return sendJson(res, 200, { ok: true, pickup: await fetchPickupFull(db, refreshed) });
        }

        if (action === 'review') {
          const rating = Number(body.rating);
          if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
            return sendError(res, 400, 'Rating must be an integer between 1 and 5.');
          }
          await db.query(
            `INSERT INTO reviews (pickup_id, user_id, picker_id, rating, comment)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (pickup_id) DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment`,
            [row.id, auth ? auth.sub : row.user_id, row.assigned_picker_id, rating, String(body.comment || '').trim()]
          );
          if (row.assigned_picker_id) {
            await db.query(
              `UPDATE pickers SET rating = COALESCE((SELECT ROUND(AVG(rating)::numeric, 2) FROM reviews WHERE picker_id = $1), 5.00) WHERE user_id = $1`,
              [row.assigned_picker_id]
            );
          }
          return sendJson(res, 201, { ok: true, pickup: await fetchPickupFull(db, row) });
        }

        if (action === 'dispute') {
          const reason = String(body.reason || '').trim();
          if (reason.length < 5) {
            return sendError(res, 400, 'Please describe the issue (at least 5 characters).');
          }
          await db.query(
            `INSERT INTO disputes (pickup_id, raised_by, raised_by_email, reason, evidence, status)
             VALUES ($1, $2, $3, $4, $5::jsonb, 'OPEN')`,
            [row.id, auth ? auth.sub : null, auth ? auth.email : row.seller_email, reason, JSON.stringify(body.evidence || {})]
          );
          const updated = await db.queryOne(
            `UPDATE pickups SET status = 'DISPUTED', updated_at = NOW() WHERE id = $1 RETURNING *`,
            [row.id]
          );
          await recordOrderEvent(db, {
            pickupId: row.id, fromStatus: row.status, toStatus: 'DISPUTED', actor: auth, note: reason,
          });
          return sendJson(res, 201, { ok: true, pickup: await fetchPickupFull(db, updated) });
        }
      }

      const pickupMatch = pathname.match(/^\/api\/pickups\/([^/]+)$/);
      if (pickupMatch && method === 'PATCH') {
        const actor = requireRoles(req, res, ['admin']);
        if (!actor) return;
        const idOrCode = decodeURIComponent(pickupMatch[1]);
        const row = await findPickupRow(db, idOrCode);
        if (!row) return sendError(res, 404, 'Pickup order not found.');
        const body = await parseJsonBody(req);

        // Map legacy status strings smoothly if sent
        const legacyMap = {
          Scheduled: 'CREATED',
          'Crew Assigned': 'ASSIGNED',
          'Weighed & Inspected': 'WEIGHING',
          'Paid & Completed': 'COMPLETED',
          Cancelled: 'CANCELLED_BY_USER',
        };
        const nextStatus = legacyMap[body.status] || body.status || row.status;
        const sparePartBonus =
          body.sparePartBonus !== undefined ? Math.max(0, Number(body.sparePartBonus)) : Number(row.spare_part_bonus);

        if (Array.isArray(body.actualWeights)) {
          for (const w of body.actualWeights) {
            if (!Number.isFinite(Number(w.actualQty))) continue;
            await db.query(
              `UPDATE pickup_items SET actual_qty = $1
               WHERE pickup_id = $2 AND item_id = (SELECT id FROM items WHERE code = $3 LIMIT 1)`,
              [Number(w.actualQty), row.id, w.rateId]
            );
          }
        }

        const updated = await db.queryOne(
          `UPDATE pickups
           SET status = $1, spare_part_bonus = $2,
               crew_note = COALESCE($3, crew_note),
               assigned_picker_id = COALESCE($4, assigned_picker_id),
               updated_at = NOW()
           WHERE id = $5 RETURNING *`,
          [
            nextStatus,
            sparePartBonus,
            body.crewNote !== undefined ? String(body.crewNote).trim() : null,
            body.assignedPickerId || null,
            row.id,
          ]
        );

        if (nextStatus !== row.status) {
          await recordOrderEvent(db, {
            pickupId: row.id, fromStatus: row.status, toStatus: nextStatus, actor,
            note: String(body.crewNote || `Status updated by admin to ${getStatusLabel(nextStatus)}`),
          });
        }

        if (nextStatus === 'COMPLETED' || nextStatus === 'PAID') {
          await finalizeInvoiceAndPayout(db, updated, actor, { bonusOverride: sparePartBonus });
        }

        await logAudit(db, {
          actor, action: 'PATCH_PICKUP', entityType: 'pickup', entityId: row.order_no,
          beforeData: { status: row.status }, afterData: { status: nextStatus, sparePartBonus },
        });
        const finalRow = await findPickupRow(db, row.id);
        return sendJson(res, 200, { ok: true, pickup: await fetchPickupFull(db, finalRow) });
      }

      // 9. Invoices (Full Split JSON + Printable HTML PDF)
      const invPrintMatch = pathname.match(/^\/api\/invoices\/([^/]+)\/print$/);
      if (invPrintMatch && method === 'GET') {
        const row = await findPickupRow(db, decodeURIComponent(invPrintMatch[1]));
        if (!row) return sendError(res, 404, 'Pickup not found.');
        const full = await fetchPickupFull(db, row);
        if (!full.invoice) return sendError(res, 404, 'Invoice has not been generated for this pickup yet.');
        return sendHtml(res, 200, buildPrintableInvoiceHtml(full));
      }

      const invMatch = pathname.match(/^\/api\/invoices\/([^/]+)$/);
      if (invMatch && method === 'GET') {
        const row = await findPickupRow(db, decodeURIComponent(invMatch[1]));
        if (!row) return sendError(res, 404, 'Pickup not found.');
        const full = await fetchPickupFull(db, row);
        if (!full.invoice) return sendError(res, 404, 'Invoice not generated yet.');
        return sendJson(res, 200, { ok: true, invoice: full.invoice, payout: full.payout, orderNo: full.orderNo });
      }

      // 10. Picker Portal ("Scrap Heroes")
      if (pathname === '/api/picker/orders' && method === 'GET') {
        const actor = requireRoles(req, res, ['picker', 'admin']);
        if (!actor) return;
        const rows =
          actor.role === 'admin'
            ? (await db.query('SELECT * FROM pickups WHERE status NOT IN (\'COMPLETED\',\'CANCELLED_BY_USER\',\'REJECTED\') ORDER BY slot_date ASC, created_at DESC LIMIT 50')).rows
            : (await db.query(
                `SELECT * FROM pickups
                 WHERE assigned_picker_id = $1
                   AND status NOT IN ('CANCELLED_BY_USER', 'REJECTED')
                 ORDER BY CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END, slot_date ASC, created_at DESC LIMIT 50`,
                [actor.sub]
              )).rows;
        const hydrated = await Promise.all(rows.map((r) => fetchPickupFull(db, r)));
        return sendJson(res, 200, { ok: true, items: hydrated });
      }

      const pickerMatch = pathname.match(/^\/api\/picker\/orders\/([^/]+)\/(status|verify|weigh)$/);
      if (pickerMatch && method === 'POST') {
        const actor = requireRoles(req, res, ['picker', 'admin']);
        if (!actor) return;
        const row = await findPickupRow(db, decodeURIComponent(pickerMatch[1]));
        if (!row) return sendError(res, 404, 'Pickup not found.');
        if (actor.role === 'picker' && row.assigned_picker_id !== actor.sub) {
          return sendError(res, 403, 'This pickup is not assigned to you.');
        }
        const action = pickerMatch[2];
        const body = await parseJsonBody(req);

        if (action === 'status') {
          const nextStatus = String(body.status || '').toUpperCase();
          if (!['PICKER_ON_THE_WAY', 'ARRIVED', 'CANCELLED_BY_PICKER', 'NO_SHOW'].includes(nextStatus)) {
            return sendError(res, 400, 'Invalid picker status.');
          }
          if (!canTransition(row.status, nextStatus, actor.role)) {
            return sendError(res, 400, `Cannot transition from ${row.status} to ${nextStatus}.`);
          }
          const updated = await db.queryOne(
            `UPDATE pickups SET status = $1, crew_note = COALESCE($2, crew_note), updated_at = NOW() WHERE id = $3 RETURNING *`,
            [nextStatus, body.note ? String(body.note).trim() : null, row.id]
          );
          await recordOrderEvent(db, {
            pickupId: row.id, fromStatus: row.status, toStatus: nextStatus, actor,
            note: String(body.note || `Picker marked order as ${getStatusLabel(nextStatus)}`),
          });
          return sendJson(res, 200, { ok: true, pickup: await fetchPickupFull(db, updated) });
        }

        if (action === 'verify') {
          const otpInput = String(body.otpCode || '').trim();
          const qrInput = String(body.qrToken || '').trim().toUpperCase();
          const okOtp = otpInput && otpInput === String(row.otp_code).trim();
          const okQr = qrInput && qrInput === String(row.qr_token).trim().toUpperCase();
          if (!okOtp && !okQr) {
            return sendError(res, 401, 'OTP or QR token does not match this pickup.');
          }
          const updated = await db.queryOne(
            `UPDATE pickups SET status = 'VERIFIED', updated_at = NOW() WHERE id = $1 RETURNING *`,
            [row.id]
          );
          await recordOrderEvent(db, {
            pickupId: row.id, fromStatus: row.status, toStatus: 'VERIFIED', actor,
            note: okQr ? 'Customer QR token verified at doorstep.' : 'Customer 4-digit OTP verified at doorstep.',
          });
          return sendJson(res, 200, { ok: true, pickup: await fetchPickupFull(db, updated) });
        }

        if (action === 'weigh') {
          const weights = Array.isArray(body.weights) ? body.weights : [];
          if (weights.length === 0) return sendError(res, 400, 'Please enter at least one item weight.');

          for (const w of weights) {
            const actualQty = Number(w.actualQty);
            if (!Number.isFinite(actualQty) || actualQty <= 0) continue;
            const itemRow = await db.queryOne(
              'SELECT * FROM pickup_items WHERE pickup_id = $1 AND item_id = $2',
              [row.id, Number(w.itemId)]
            );
            if (!itemRow) continue;
            const live = await resolveLiveRate(db, itemRow.item_id, row.city);
            const finalRate = applyRateLockMax(itemRow.rate_snapshot, live.price);
            await db.query(
              'UPDATE pickup_items SET actual_qty = $1, final_rate = $2, amount = $3 WHERE id = $4',
              [actualQty, finalRate, Math.round(actualQty * finalRate), itemRow.id]
            );
            await db.query(
              `INSERT INTO weighments (pickup_id, item_id, weight_kg, scale_photo_url, weighed_by)
               VALUES ($1, $2, $3, $4, $5)`,
              [row.id, itemRow.item_id, actualQty, w.scalePhotoUrl || null, actor.sub]
            );
          }

          const deductions = Array.isArray(body.deductions)
            ? body.deductions.filter((d) => Number(d.amount) > 0)
            : [];
          const bonus = body.sparePartBonus !== undefined ? Math.max(0, Number(body.sparePartBonus)) : Number(row.spare_part_bonus);

          const updated = await db.queryOne(
            `UPDATE pickups SET status = 'WEIGHING', spare_part_bonus = $1, crew_note = COALESCE($2, crew_note), updated_at = NOW()
             WHERE id = $3 RETURNING *`,
            [bonus, body.note ? String(body.note).trim() : 'Digital scale weights uploaded — awaiting customer confirmation.', row.id]
          );
          await recordOrderEvent(db, {
            pickupId: row.id, fromStatus: row.status, toStatus: 'WEIGHING', actor,
            note: 'Digital scale weights submitted. Waiting for customer confirmation.',
            meta: { deductions, sparePartBonus: bonus },
          });
          return sendJson(res, 200, { ok: true, pickup: await fetchPickupFull(db, updated) });
        }
      }

      // 11. Admin Operations Hub
      if (pathname === '/api/admin/dashboard' && method === 'GET') {
        const actor = requireRoles(req, res, ['admin']);
        if (!actor) return;
        const stats = await db.queryOne(`
          SELECT
            (SELECT COUNT(*)::int FROM pickups WHERE created_at::date = CURRENT_DATE) AS today_orders,
            (SELECT COUNT(*)::int FROM pickups) AS total_orders,
            (SELECT COUNT(*)::int FROM pickups WHERE status = 'COMPLETED') AS completed_orders,
            (SELECT COUNT(*)::int FROM pickups WHERE status IN ('CREATED','SEARCHING_PICKER') AND created_at < NOW() - INTERVAL '2 hours') AS sla_overdue,
            (SELECT COALESCE(SUM(net_payout), 0)::numeric FROM invoices) AS total_paid_pkr,
            (SELECT COALESCE(SUM(actual_qty), 0)::numeric FROM pickup_items WHERE unit = 'kg' AND actual_qty IS NOT NULL) AS total_kg_collected,
            (SELECT COUNT(*)::int FROM disputes WHERE status = 'OPEN') AS open_disputes,
            (SELECT COUNT(*)::int FROM factory_rfqs WHERE status = 'Under Review') AS pending_rfqs,
            (SELECT COUNT(*)::int FROM pickers WHERE is_online = TRUE) AS online_pickers,
            (SELECT COUNT(*)::int FROM users WHERE role = 'customer') AS customers
        `);
        return sendJson(res, 200, {
          ok: true,
          stats: {
            todayOrders: stats.today_orders,
            totalOrders: stats.total_orders,
            completedOrders: stats.completed_orders,
            completionPct: stats.total_orders > 0 ? Math.round((stats.completed_orders / stats.total_orders) * 100) : 0,
            slaOverdue: stats.sla_overdue,
            totalPaidPkr: Number(stats.total_paid_pkr),
            totalKgCollected: Number(stats.total_kg_collected),
            openDisputes: stats.open_disputes,
            pendingRfqs: stats.pending_rfqs,
            onlinePickers: stats.online_pickers,
            customers: stats.customers,
          },
        });
      }

      if (pathname === '/api/admin/pickers' && method === 'GET') {
        const actor = requireRoles(req, res, ['admin']);
        if (!actor) return;
        const rows = (await db.query(`
          SELECT u.id, u.name, u.email, u.phone, u.city, u.kyc_status,
                 p.vehicle_no, p.rating, p.is_online, p.total_pickups, h.name AS hub_name
          FROM users u
          JOIN pickers p ON p.user_id = u.id
          LEFT JOIN hubs h ON h.id = p.hub_id
          ORDER BY p.is_online DESC, u.name ASC
        `)).rows;
        return sendJson(res, 200, { ok: true, items: rows });
      }

      const assignMatch = pathname.match(/^\/api\/admin\/pickups\/([^/]+)\/assign$/);
      if (assignMatch && method === 'POST') {
        const actor = requireRoles(req, res, ['admin']);
        if (!actor) return;
        const row = await findPickupRow(db, decodeURIComponent(assignMatch[1]));
        if (!row) return sendError(res, 404, 'Pickup not found.');
        const body = await parseJsonBody(req);
        const picker = await db.queryOne(
          "SELECT id, name FROM users WHERE id = $1 AND role = 'picker'",
          [body.pickerId]
        );
        if (!picker) return sendError(res, 404, 'Picker not found.');

        const updated = await db.queryOne(
          `UPDATE pickups SET assigned_picker_id = $1, status = 'ASSIGNED', crew_note = $2, updated_at = NOW() WHERE id = $3 RETURNING *`,
          [picker.id, `${picker.name} assigned with calibrated digital scale.`, row.id]
        );
        await recordOrderEvent(db, {
          pickupId: row.id, fromStatus: row.status, toStatus: 'ASSIGNED', actor,
          note: `Assigned to ${picker.name}.`,
        });
        await logAudit(db, {
          actor, action: 'ASSIGN_PICKER', entityType: 'pickup', entityId: row.order_no,
          afterData: { pickerId: picker.id, pickerName: picker.name },
        });
        return sendJson(res, 200, { ok: true, pickup: await fetchPickupFull(db, updated) });
      }

      if (pathname === '/api/admin/disputes' && method === 'GET') {
        const actor = requireRoles(req, res, ['admin']);
        if (!actor) return;
        const rows = (await db.query(`
          SELECT d.*, p.order_no, p.seller_name, p.phone
          FROM disputes d JOIN pickups p ON p.id = d.pickup_id
          ORDER BY d.created_at DESC LIMIT 50
        `)).rows;
        return sendJson(res, 200, { ok: true, items: rows });
      }

      const dispMatch = pathname.match(/^\/api\/admin\/disputes\/([^/]+)\/resolve$/);
      if (dispMatch && method === 'POST') {
        const actor = requireRoles(req, res, ['admin']);
        if (!actor) return;
        const disputeId = Number(dispMatch[1]);
        const body = await parseJsonBody(req);
        const resolution = String(body.resolution || '').trim();
        const walletCredit = Math.max(0, Number(body.walletCredit || 0));

        const d = await db.queryOne(
          `UPDATE disputes SET status = 'RESOLVED', resolution = $1, resolved_by = $2, resolved_at = NOW()
           WHERE id = $3 RETURNING *`,
          [resolution || 'Resolved by admin support.', actor.sub, disputeId]
        );
        if (!d) return sendError(res, 404, 'Dispute not found.');

        if (walletCredit > 0 && d.raised_by) {
          const u = await db.queryOne(
            'UPDATE users SET wallet_balance = wallet_balance + $1 WHERE id = $2 RETURNING wallet_balance',
            [walletCredit, d.raised_by]
          );
          await db.query(
            `INSERT INTO wallet_txns (user_id, type, amount, ref_type, ref_id, description, balance_after)
             VALUES ($1, 'credit', $2, 'dispute_adjustment', $3, $4, $5)`,
            [d.raised_by, walletCredit, String(d.id), `Dispute resolution credit: ${resolution}`, u ? u.wallet_balance : walletCredit]
          );
        }
        await db.query("UPDATE pickups SET status = 'COMPLETED', updated_at = NOW() WHERE id = $1", [d.pickup_id]);
        await logAudit(db, { actor, action: 'RESOLVE_DISPUTE', entityType: 'dispute', entityId: String(d.id), afterData: { resolution, walletCredit } });
        return sendJson(res, 200, { ok: true, dispute: d });
      }

      if (pathname === '/api/admin/audit-logs' && method === 'GET') {
        const actor = requireRoles(req, res, ['admin']);
        if (!actor) return;
        const rows = (await db.query('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 50')).rows;
        return sendJson(res, 200, { ok: true, items: rows });
      }

      // 12. Factory Spare Parts & B2B RFQs (Migrated to Neon Postgres!)
      if (pathname === '/api/spare-parts' && method === 'GET') {
        const grade = parsedUrl.searchParams.get('grade') || '';
        const category = parsedUrl.searchParams.get('category') || '';
        const q = (parsedUrl.searchParams.get('q') || '').trim().toLowerCase();

        const rows = (await db.query('SELECT * FROM spare_parts WHERE is_active = TRUE ORDER BY id ASC')).rows;
        let items = rows.map((p) => ({
          id: p.code,
          partDbId: p.id,
          sku: p.sku,
          title: p.title,
          category: p.category,
          grade: p.grade,
          sourceOrigin: p.source_origin,
          targetIndustry: p.target_industry,
          unit: p.unit,
          pricePerUnit: Number(p.price_per_unit),
          availableQty: Number(p.available_qty),
          minOrderQty: Number(p.min_order_qty),
          testedSpec: p.tested_spec,
        }));

        const categories = ['All', ...new Set(items.map((p) => p.category))];
        if (grade && grade !== 'All') items = items.filter((p) => p.grade === grade);
        if (category && category !== 'All') items = items.filter((p) => p.category === category);
        if (q) {
          items = items.filter(
            (p) =>
              p.title.toLowerCase().includes(q) ||
              p.sku.toLowerCase().includes(q) ||
              p.targetIndustry.toLowerCase().includes(q) ||
              p.sourceOrigin.toLowerCase().includes(q)
          );
        }
        return sendJson(res, 200, {
          ok: true,
          currency: config.CURRENCY_SYMBOL,
          categories,
          grades: ['All', 'Grade A', 'Grade B', 'Grade C'],
          items,
        });
      }

      if (pathname === '/api/spare-parts' && method === 'POST') {
        const actor = requireRoles(req, res, ['admin']);
        if (!actor) return;
        const body = await parseJsonBody(req);
        const title = String(body.title || '').trim();
        const pricePerUnit = Number(body.pricePerUnit);
        const availableQty = Number(body.availableQty);
        if (!title || !Number.isFinite(pricePerUnit) || pricePerUnit <= 0 || !Number.isFinite(availableQty)) {
          return sendError(res, 400, 'Title, valid pricePerUnit, and availableQty are required.');
        }
        const code = `part-${Date.now().toString().slice(-5)}`;
        const sku = String(body.sku || `SP-HUB-${crypto.randomInt(400, 999)}`).trim().toUpperCase();
        const p = await db.queryOne(
          `INSERT INTO spare_parts (code, sku, title, category, grade, source_origin, target_industry, unit, price_per_unit, available_qty, min_order_qty, tested_spec)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
          [
            code, sku, title, String(body.category || 'Motors & Mechanical').trim(),
            ['Grade A', 'Grade B', 'Grade C'].includes(body.grade) ? body.grade : 'Grade A',
            String(body.sourceOrigin || 'Extracted & tested at puranaKart Sorting Hub').trim(),
            String(body.targetIndustry || 'Manufacturing & Industrial Plants').trim(),
            body.unit === 'kg' ? 'kg' : 'unit',
            pricePerUnit, Math.max(0, availableQty), Math.max(1, Number(body.minOrderQty || 1)),
            String(body.testedSpec || 'Inspected & graded by hub engineers').trim(),
          ]
        );
        return sendJson(res, 201, { ok: true, item: { id: p.code, sku: p.sku, title: p.title, pricePerUnit: Number(p.price_per_unit) } });
      }

      if (pathname === '/api/factory-rfqs' && method === 'GET') {
        const actor = requireRoles(req, res, ['admin']);
        if (!actor) return;
        const rows = (await db.query('SELECT * FROM factory_rfqs ORDER BY created_at DESC LIMIT 100')).rows;
        return sendJson(res, 200, {
          ok: true,
          items: rows.map((r) => ({
            id: r.id,
            rfqCode: r.rfq_code,
            companyName: r.company_name,
            contactPerson: r.contact_person,
            phone: r.phone,
            email: r.email,
            industryType: r.industry_type,
            partTitle: r.part_title,
            requestedQty: Number(r.requested_qty),
            unit: r.unit,
            targetPrice: Number(r.target_price),
            deliveryCity: r.delivery_city,
            notes: r.notes,
            status: r.status,
            createdAt: r.created_at,
          })),
        });
      }

      if (pathname === '/api/factory-rfqs' && method === 'POST') {
        const auth = getAuthUser(req);
        const body = await parseJsonBody(req);
        const companyName = String(body.companyName || '').trim();
        const contactPerson = String(body.contactPerson || '').trim();
        const phone = normalizePhone(body.phone);
        const partCode = String(body.partId || '').trim();
        const requestedQty = Number(body.requestedQty);
        if (!companyName || !contactPerson || phone.length < 7 || !partCode || !Number.isFinite(requestedQty) || requestedQty <= 0) {
          return sendError(res, 400, 'Company name, contact person, valid phone, part selection, and positive quantity are required.');
        }

        const part = await db.queryOne('SELECT * FROM spare_parts WHERE code = $1', [partCode]);
        if (!part) return sendError(res, 404, 'Selected spare part was not found.');

        const rfqCode = `RFQ-${200 + crypto.randomInt(10, 99)}${Date.now().toString().slice(-2)}`;
        const created = await db.queryOne(
          `INSERT INTO factory_rfqs (rfq_code, user_id, company_name, contact_person, phone, email, industry_type, part_id, part_title, requested_qty, unit, target_price, delivery_city, notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
          [
            rfqCode, auth ? auth.sub : null, companyName, contactPerson, phone,
            String(body.email || '').trim(),
            String(body.industryType || 'Manufacturing Industry').trim(),
            part.id, part.title, requestedQty, part.unit,
            Number(body.targetPrice || part.price_per_unit),
            String(body.deliveryCity || 'Lahore').trim(),
            String(body.notes || '').trim(),
          ]
        );
        return sendJson(res, 201, {
          ok: true,
          rfq: { id: created.id, rfqCode: created.rfq_code, status: created.status, partTitle: created.part_title },
        });
      }

      const rfqMatch = pathname.match(/^\/api\/factory-rfqs\/([^/]+)$/);
      if (rfqMatch && method === 'PATCH') {
        const actor = requireRoles(req, res, ['admin']);
        if (!actor) return;
        const rfqId = decodeURIComponent(rfqMatch[1]);
        const body = await parseJsonBody(req);
        const allowed = ['Under Review', 'Quoted', 'Approved & Dispatched', 'Rejected'];
        if (!allowed.includes(body.status)) return sendError(res, 400, 'Invalid RFQ status.');

        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rfqId);
        const rfq = await db.queryOne(
          isUuid ? 'SELECT * FROM factory_rfqs WHERE id = $1' : 'SELECT * FROM factory_rfqs WHERE rfq_code = $1',
          [rfqId]
        );
        if (!rfq) return sendError(res, 404, 'RFQ not found.');

        if (body.status === 'Approved & Dispatched' && rfq.status !== 'Approved & Dispatched') {
          await db.query(
            'UPDATE spare_parts SET available_qty = GREATEST(0, available_qty - $1) WHERE id = $2',
            [rfq.requested_qty, rfq.part_id]
          );
        }
        const updated = await db.queryOne(
          'UPDATE factory_rfqs SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
          [body.status, rfq.id]
        );
        await logAudit(db, { actor, action: 'UPDATE_RFQ', entityType: 'factory_rfq', entityId: rfq.rfq_code, beforeData: { status: rfq.status }, afterData: { status: body.status } });
        return sendJson(res, 200, { ok: true, rfq: { id: updated.id, rfqCode: updated.rfq_code, status: updated.status } });
      }

      // 13. Public Analytics Summary
      if (pathname === '/api/analytics' && method === 'GET') {
        const stats = await db.queryOne(`
          SELECT
            (SELECT COUNT(*)::int FROM categories) AS total_categories,
            (SELECT COUNT(*)::int FROM items WHERE is_active = TRUE) AS total_rate_items,
            (SELECT COUNT(*)::int FROM pickups) AS total_pickups,
            (SELECT COUNT(*)::int FROM pickups WHERE status = 'COMPLETED') AS completed_pickups,
            (SELECT COALESCE(SUM(net_payout), 0)::numeric FROM invoices) AS total_seller_paid,
            (SELECT COUNT(*)::int FROM spare_parts WHERE is_active = TRUE) AS spare_part_skus,
            (SELECT COALESCE(SUM(price_per_unit * available_qty), 0)::numeric FROM spare_parts WHERE is_active = TRUE) AS total_spare_value,
            (SELECT COUNT(*)::int FROM factory_rfqs) AS active_rfqs,
            (SELECT COUNT(*)::int FROM factory_rfqs WHERE status = 'Approved & Dispatched') AS approved_rfqs
        `);
        return sendJson(res, 200, {
          ok: true,
          stats: {
            totalCategories: stats.total_categories,
            totalRateItems: stats.total_rate_items,
            totalPickups: stats.total_pickups,
            completedPickups: stats.completed_pickups,
            totalSellerPaid: Number(stats.total_seller_paid),
            sparePartSkus: stats.spare_part_skus,
            totalSpareValue: Number(stats.total_spare_value),
            activeRfqs: stats.active_rfqs,
            approvedRfqs: stats.approved_rfqs,
          },
        });
      }

      return sendError(res, 404, `API route not found: ${method} ${pathname}`);
    } catch (err) {
      if (err.message === 'INVALID_JSON') return sendError(res, 400, 'Malformed JSON request body.');
      if (err.message === 'PAYLOAD_TOO_LARGE') return sendError(res, 413, 'Request body exceeds limit.');
      console.error('[API Error]', method, pathname, err.message);
      return sendError(res, 500, 'Internal server error.', process.env.NODE_ENV === 'production' ? null : err.message);
    }
  };
}

module.exports = { createApiHandler };

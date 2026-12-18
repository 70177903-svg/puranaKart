const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../server');
const { getDb } = require('../src/db/neon');
const {
  calculatePlatformFee,
  calculateCouponBonus,
  applyRateLockMax,
  computeInvoiceSplit,
} = require('../src/services/pricing');
const { canTransition, getStepIndex } = require('../src/services/stateMachine');
const { hashPassword, verifyPassword, signToken, verifyToken } = require('../src/utils/auth');

async function startTestServer() {
  const { server } = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    cleanup: async () => {
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

test('Unit tests: pricing engine, rate lock, state machine, and password/JWT auth', () => {
  // Platform fee logic (PKR)
  assert.equal(calculatePlatformFee(0), 0);
  assert.equal(calculatePlatformFee(1200), 100);
  assert.equal(calculatePlatformFee(2500), 0);

  // Coupon bonus calculation
  assert.equal(calculateCouponBonus({ is_active: true, type: 'flat', value: 100, min_order: 500 }, 400), 0);
  assert.equal(calculateCouponBonus({ is_active: true, type: 'flat', value: 100, min_order: 500 }, 800), 100);
  assert.equal(
    calculateCouponBonus({ is_active: true, type: 'percent', value: 10, min_order: 2000, max_discount: 500 }, 8000),
    500
  );

  // Rate lock always favors seller
  assert.equal(applyRateLockMax(62, 70), 70);
  assert.equal(applyRateLockMax(62, 55), 62);

  // Invoice full split formula
  const split = computeInvoiceSplit({
    lineItems: [
      { actualQty: 12, finalRate: 62 }, // 744
      { actualQty: 5, finalRate: 152 }, // 760
    ],
    sparePartBonus: 200,
    platformFee: 100,
    deductions: [{ reason: 'Moisture', amount: 50 }],
    couponBonus: 100,
  });
  assert.equal(split.grossAmount, 1504);
  assert.equal(split.deductionTotal, 50);
  assert.equal(split.netPayout, 1504 + 200 + 100 - 100 - 50);

  // State machine transitions
  assert.equal(canTransition('CREATED', 'ASSIGNED', 'admin'), true);
  assert.equal(canTransition('ASSIGNED', 'PICKER_ON_THE_WAY', 'picker'), true);
  assert.equal(canTransition('COMPLETED', 'CREATED', 'picker'), false);
  assert.equal(getStepIndex('CREATED'), 0);
  assert.equal(getStepIndex('COMPLETED'), 5);

  // Password hashing & JWT
  const hash = hashPassword('secret123');
  assert.equal(verifyPassword('secret123', hash), true);
  assert.equal(verifyPassword('wrong', hash), false);
  const token = signToken({ sub: 'u1', role: 'customer', email: 'a@b.pk' });
  const decoded = verifyToken(token);
  assert.equal(decoded.email, 'a@b.pk');
  assert.equal(decoded.role, 'customer');
});

test('Integration tests (Neon Postgres): email signup verification, full pickup lifecycle, invoice, B2B RFQ, and RBAC', async () => {
  const { baseUrl, cleanup } = await startTestServer();
  const db = getDb();
  const testEmail = `test-${Date.now()}@puranakart.pk`;
  let createdPickupId = null;
  let createdOrderNo = null;
  let createdRfqId = null;

  try {
    // 1. Health & Neon connectivity
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.currency, 'Rs.');
    assert.equal(health.database.connected, true);
    assert.equal(health.blobConfigured, true);

    // 2. Rates catalog (Pakistani PKR rates + freshness + reject list)
    const ratesRes = await fetch(`${baseUrl}/api/rates?city=Karachi`);
    assert.equal(ratesRes.status, 200);
    const ratesData = await ratesRes.json();
    assert.ok(ratesData.items.length >= 24);
    assert.ok(ratesData.rejectList.length >= 3);
    assert.ok(ratesData.lastUpdatedAgo);

    // 3. Email Signup -> 6-digit verification code -> Verified account creation
    const reqCodeRes = await fetch(`${baseUrl}/api/auth/signup/request-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Smoke Test User',
        email: testEmail,
        phone: '+923009998877',
        city: 'Lahore',
        password: 'password123',
      }),
    });
    assert.equal(reqCodeRes.status, 200);
    const reqCodeData = await reqCodeRes.json();
    assert.ok(reqCodeData.demoVerificationCode, 'Expected demoVerificationCode when RESEND_API_KEY is unset');

    // Wrong code rejected
    const badVerifyRes = await fetch(`${baseUrl}/api/auth/signup/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, code: '000000' }),
    });
    assert.equal(badVerifyRes.status, 401);

    // Correct code creates verified account
    const verifyRes = await fetch(`${baseUrl}/api/auth/signup/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, code: reqCodeData.demoVerificationCode }),
    });
    assert.equal(verifyRes.status, 201);
    const verifyData = await verifyRes.json();
    assert.equal(verifyData.user.emailVerified, true);
    assert.equal(verifyData.user.role, 'customer');
    const customerToken = verifyData.token;

    // 4. Coupon validation
    const cpnRes = await fetch(`${baseUrl}/api/coupons/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'FIRST100', grossAmount: 1000 }),
    });
    assert.equal(cpnRes.status, 200);
    const cpnData = await cpnRes.json();
    assert.equal(cpnData.coupon.bonusAmount, 100);

    // 5. Create pickup booking with coupon, gift, and Wallet payout
    const pickupRes = await fetch(`${baseUrl}/api/pickups`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerToken}`,
      },
      body: JSON.stringify({
        sellerName: 'Smoke Test User',
        phone: '+923009998877',
        city: 'Lahore',
        pickupType: 'home',
        address: 'House 12, Model Town',
        landmark: 'Near Park',
        floor: 'Ground',
        slotDate: '2026-12-25',
        slotWindow: '11:00 AM - 01:00 PM',
        payoutMethod: 'Wallet',
        giftChoice: 'jute-bag',
        couponCode: 'FIRST100',
        workingSparesIncluded: true,
        items: [{ rateId: 'rate-1', estQty: 15 }],
      }),
    });
    assert.equal(pickupRes.status, 201);
    const createdPickup = await pickupRes.json();
    createdPickupId = createdPickup.pickup.id;
    createdOrderNo = createdPickup.pickup.orderNo;
    assert.match(createdOrderNo, /^PKP-\d+$/);
    assert.match(createdPickup.pickup.otpCode, /^\d{4}$/);
    assert.match(createdPickup.pickup.qrToken, /^PKQ-/);
    assert.equal(createdPickup.pickup.couponDiscount, 100);

    // 6. Unauthorized admin route rejected
    const unauthRes = await fetch(`${baseUrl}/api/admin/dashboard`);
    assert.equal(unauthRes.status, 401);

    // 7. Admin login & assign picker1
    const adminLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@puranakart.pk', password: 'admin123' }),
    });
    assert.equal(adminLoginRes.status, 200);
    const adminLogin = await adminLoginRes.json();
    const adminToken = adminLogin.token;

    const pickersRes = await fetch(`${baseUrl}/api/admin/pickers`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(pickersRes.status, 200);
    const pickersData = await pickersRes.json();
    const picker1 = pickersData.items.find((p) => p.email === 'picker1@puranakart.pk');
    assert.ok(picker1);

    const assignRes = await fetch(`${baseUrl}/api/admin/pickups/${createdPickupId}/assign`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ pickerId: picker1.id }),
    });
    assert.equal(assignRes.status, 200);

    // 8. Picker login -> On the way -> Arrived -> Verify OTP -> Submit live weight
    const pickerLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'picker1@puranakart.pk', password: 'picker123' }),
    });
    assert.equal(pickerLoginRes.status, 200);
    const pickerToken = (await pickerLoginRes.json()).token;

    const onWayRes = await fetch(`${baseUrl}/api/picker/orders/${createdPickupId}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${pickerToken}` },
      body: JSON.stringify({ status: 'PICKER_ON_THE_WAY' }),
    });
    assert.equal(onWayRes.status, 200);

    const verifyOtpRes = await fetch(`${baseUrl}/api/picker/orders/${createdPickupId}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${pickerToken}` },
      body: JSON.stringify({ otpCode: createdPickup.pickup.otpCode }),
    });
    assert.equal(verifyOtpRes.status, 200);

    const itemId = createdPickup.pickup.items[0].itemId;
    const weighRes = await fetch(`${baseUrl}/api/picker/orders/${createdPickupId}/weigh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${pickerToken}` },
      body: JSON.stringify({
        weights: [{ itemId, actualQty: 16.5 }],
        sparePartBonus: 50,
        deductions: [],
      }),
    });
    assert.equal(weighRes.status, 200);

    // 9. Customer confirms weight -> auto-generates invoice + instant Wallet credit
    const confirmRes = await fetch(`${baseUrl}/api/pickups/${createdPickupId}/confirm-weight`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({}),
    });
    assert.equal(confirmRes.status, 200);
    const confirmed = await confirmRes.json();
    assert.equal(confirmed.pickup.status, 'COMPLETED');
    assert.ok(confirmed.pickup.invoice);
    assert.ok(confirmed.pickup.payout.utr);

    // Printable HTML invoice endpoint works
    const printRes = await fetch(`${baseUrl}/api/invoices/${createdOrderNo}/print`);
    assert.equal(printRes.status, 200);
    const printHtml = await printRes.text();
    assert.match(printHtml, /puranaKart/);
    assert.match(printHtml, /Net Paid to Seller/);

    // Wallet credited
    const walletRes = await fetch(`${baseUrl}/api/wallet`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.equal(walletRes.status, 200);
    const walletData = await walletRes.json();
    assert.equal(walletData.balance, confirmed.pickup.invoice.netPayout);

    // 10. Factory Spare Parts & B2B RFQ
    const sparesRes = await fetch(`${baseUrl}/api/spare-parts?grade=Grade%20A`);
    assert.equal(sparesRes.status, 200);
    const spares = await sparesRes.json();
    assert.ok(spares.items.length >= 1);

    const rfqRes = await fetch(`${baseUrl}/api/factory-rfqs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyName: 'Test Engineering Works',
        contactPerson: 'Engr. Test',
        phone: '+923224445566',
        partId: spares.items[0].id,
        requestedQty: 2,
        deliveryCity: 'Lahore',
      }),
    });
    assert.equal(rfqRes.status, 201);
    createdRfqId = (await rfqRes.json()).rfq.id;
  } finally {
    // Cleanup temporary smoke-test rows from Neon
    if (createdPickupId) {
      await db.query('DELETE FROM pickups WHERE id = $1', [createdPickupId]).catch(() => {});
    }
    if (createdRfqId) {
      await db.query('DELETE FROM factory_rfqs WHERE id = $1', [createdRfqId]).catch(() => {});
    }
    await db.query('DELETE FROM email_verification_codes WHERE email = $1', [testEmail]).catch(() => {});
    await db.query('DELETE FROM users WHERE email = $1', [testEmail]).catch(() => {});
    await cleanup();
  }
});

test('Serverless handler (api/[...slug].js & server.js default export) works with Vercel catch-all', async () => {
  const serverHandler = require('../server');
  const apiHandler = require('../api/[...slug]');

  function createMockRes() {
    const headers = {};
    let statusCode = 200;
    let body = Buffer.alloc(0);
    return {
      setHeader(k, v) { headers[k.toLowerCase()] = v; },
      writeHead(code, hdrs = {}) {
        statusCode = code;
        for (const [k, v] of Object.entries(hdrs)) headers[k.toLowerCase()] = v;
      },
      end(chunk) {
        if (chunk) {
          body = Buffer.concat([body, Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))]);
        }
      },
      get statusCode() { return statusCode; },
      get text() { return body.toString('utf8'); },
    };
  }

  const homeRes = createMockRes();
  await serverHandler({ url: '/', method: 'GET', headers: { host: 'puranakart.vercel.app' } }, homeRes);
  assert.equal(homeRes.statusCode, 200);
  assert.match(homeRes.text, /puranaKart/);

  const rewriteRes = createMockRes();
  await apiHandler(
    {
      url: '/api/[...slug]?city=Lahore',
      query: { slug: ['rates'], city: 'Lahore' },
      method: 'GET',
      headers: { host: 'puranakart.vercel.app' },
    },
    rewriteRes
  );
  assert.equal(rewriteRes.statusCode, 200);
  const rewriteJson = JSON.parse(rewriteRes.text);
  assert.equal(rewriteJson.ok, true);
  assert.equal(rewriteJson.city, 'Lahore');
});

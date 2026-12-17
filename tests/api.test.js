const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

async function startTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'revalora-test-'));
  const dataFile = path.join(tmpDir, 'db.json');
  const { server } = createServer({ dataFile });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    cleanup: async () => {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

test('Full-stack API flow: health, rates, pickup, tracking, factory RFQ, and admin updates', async () => {
  const { baseUrl, cleanup } = await startTestServer();
  try {
    // 1. Health & Theme verification
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.theme.primaryTeal, '#0B4625');
    assert.equal(health.theme.copperAccent, '#158A24');
    assert.equal(health.theme.warmSand, '#D8EDE0');
    assert.equal(health.theme.creamSurface, '#F4FAF5');

    // 2. Rates cover newspapers, books, boxes, clothes, tools, electronics
    const ratesRes = await fetch(`${baseUrl}/api/rates?city=Karachi`);
    assert.equal(ratesRes.status, 200);
    const ratesData = await ratesRes.json();
    assert.ok(ratesData.items.length >= 20);
    for (const cat of [
      'Newspapers',
      'Books & Pages',
      'Boxes & Packaging',
      'Clothes & Textiles',
      'Tools & Hardware',
      'Electronics & E-Waste',
    ]) {
      assert.ok(ratesData.categories.includes(cat), `Missing category: ${cat}`);
    }

    // 3. Seller OTP flow
    const otpReq = await fetch(`${baseUrl}/api/auth/otp/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '+923001112233' }),
    });
    const otpData = await otpReq.json();
    assert.equal(otpReq.status, 200);
    assert.ok(otpData.demoOtp);

    const otpVerify = await fetch(`${baseUrl}/api/auth/otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '+923001112233', code: otpData.demoOtp }),
    });
    assert.equal(otpVerify.status, 200);

    // 4. Create pickup booking & track it
    const pickupRes = await fetch(`${baseUrl}/api/pickups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sellerName: 'Bilal Book Store',
        phone: '+923001112233',
        city: 'Lahore',
        address: 'Shop 9, Urdu Bazar',
        slotDate: '2026-12-10',
        slotWindow: '11:00 AM - 01:00 PM',
        payoutMethod: 'Bank Transfer',
        workingSparesIncluded: true,
        items: [
          { rateId: 'rate-2', estQty: 30 },
          { rateId: 'rate-6', estQty: 1 },
        ],
      }),
    });
    assert.equal(pickupRes.status, 201);
    const createdPickup = await pickupRes.json();
    assert.match(createdPickup.pickup.bookingCode, /^PKP-\d+$/);

    const trackRes = await fetch(`${baseUrl}/api/pickups?code=${createdPickup.pickup.bookingCode}`);
    assert.equal(trackRes.status, 200);
    const tracked = await trackRes.json();
    assert.equal(tracked.items.length, 1);
    assert.equal(tracked.items[0].sellerName, 'Bilal Book Store');

    // 5. Factory Spare Parts & B2B RFQ submission
    const sparesRes = await fetch(`${baseUrl}/api/spare-parts?grade=Grade%20A`);
    assert.equal(sparesRes.status, 200);
    const spares = await sparesRes.json();
    assert.ok(spares.items.length >= 1);

    const rfqRes = await fetch(`${baseUrl}/api/factory-rfqs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyName: 'Lahore Precision Industries',
        contactPerson: 'Engr. Usman',
        phone: '+923224445566',
        partId: spares.items[0].id,
        requestedQty: 5,
        deliveryCity: 'Lahore',
      }),
    });
    assert.equal(rfqRes.status, 201);
    const rfqData = await rfqRes.json();
    assert.match(rfqData.rfq.rfqCode, /^RFQ-\d+$/);

    // 6. Unauthorized admin route rejected, then authorized admin updates pickup & RFQ
    const unauthRes = await fetch(`${baseUrl}/api/factory-rfqs`);
    assert.equal(unauthRes.status, 401);

    const loginRes = await fetch(`${baseUrl}/api/auth/admin-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@puranakart.local', password: 'admin123' }),
    });
    const loginData = await loginRes.json();
    assert.equal(loginRes.status, 200);
    assert.ok(loginData.token);

    const patchPickup = await fetch(`${baseUrl}/api/pickups/${createdPickup.pickup.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${loginData.token}`,
      },
      body: JSON.stringify({ status: 'Paid & Completed', sparePartBonus: 500 }),
    });
    assert.equal(patchPickup.status, 200);
    const patchedPickup = await patchPickup.json();
    assert.equal(patchedPickup.pickup.status, 'Paid & Completed');
    assert.ok(patchedPickup.pickup.finalPayout > 0);
  } finally {
    await cleanup();
  }
});

test('Serverless handler (api/[...slug].js & server.js default export) handles static and pre-parsed JSON body', async () => {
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
      get headers() { return headers; },
      get text() { return body.toString('utf8'); },
    };
  }

  // Test server.js default handler serving "/"
  const homeRes = createMockRes();
  await serverHandler({ url: '/', method: 'GET', headers: { host: 'puranakart.vercel.app' } }, homeRes);
  assert.equal(homeRes.statusCode, 200);
  assert.match(homeRes.text, /puranaKart/);

  // Test api/index.js handling "/api/health" and pre-parsed req.body POST
  const healthRes = createMockRes();
  await apiHandler({ url: '/api/health', method: 'GET', headers: { host: 'puranakart.vercel.app' } }, healthRes);
  assert.equal(healthRes.statusCode, 200);
  assert.equal(JSON.parse(healthRes.text).service, 'puranaKart');

  const otpRes = createMockRes();
  await apiHandler(
    {
      url: '/api/auth/otp/request',
      method: 'POST',
      headers: { host: 'puranakart.vercel.app' },
      body: { phone: '+923001112233' },
    },
    otpRes
  );
  assert.equal(otpRes.statusCode, 200);
  assert.equal(JSON.parse(otpRes.text).ok, true);

  // Test Vercel catch-all [...slug] restoration with query parameters
  const rewriteRes = createMockRes();
  await apiHandler(
    {
      url: '/api/[...slug]?city=Karachi',
      query: { slug: ['rates'], city: 'Karachi' },
      method: 'GET',
      headers: { host: 'puranakart.vercel.app' },
    },
    rewriteRes
  );
  assert.equal(rewriteRes.statusCode, 200);
  const rewriteJson = JSON.parse(rewriteRes.text);
  assert.equal(rewriteJson.ok, true);
  assert.equal(rewriteJson.city, 'Karachi');
});

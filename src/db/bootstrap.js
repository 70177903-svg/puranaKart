const fs = require('fs');
const path = require('path');
const config = require('../config');
const { getDb } = require('./neon');
const {
  hashPassword,
  generateDoorstepOtp,
  generateQrToken,
  generateReferralCode,
} = require('../utils/auth');

const CATEGORIES = [
  { slug: 'newspapers', name: 'Newspapers', sort: 1 },
  { slug: 'books-pages', name: 'Books & Pages', sort: 2 },
  { slug: 'boxes-packaging', name: 'Boxes & Packaging', sort: 3 },
  { slug: 'clothes-textiles', name: 'Clothes & Textiles', sort: 4 },
  { slug: 'tools-hardware', name: 'Tools & Hardware', sort: 5 },
  { slug: 'electronics', name: 'Electronics & E-Waste', sort: 6 },
  { slug: 'appliances', name: 'Home Appliances', sort: 7 },
  { slug: 'metals', name: 'Metals', sort: 8 },
  { slug: 'plastics', name: 'Plastics', sort: 9 },
  { slug: 'vehicles-heavy', name: 'Vehicles & Heavy Scrap', sort: 10 },
];

const ITEMS_SEED = [
  { code: 'rate-1', cat: 'newspapers', name: 'Newspaper (Akhbar — Clean & Dry)', unit: 'kg', minQty: 3, baseRate: 48, currentRate: 62, spareBonusMax: 0, badge: 'Popular', note: 'Keep dry and stacked for top PKR rate', rejectNote: 'Wet/oily paper pays less or rejected', factoryOutput: 'Paper mills & molded packaging trays', iconKey: 'newspaper', popular: true },
  { code: 'rate-2', cat: 'books-pages', name: 'Books, Registers & Loose Pages', unit: 'kg', minQty: 3, baseRate: 40, currentRate: 55, spareBonusMax: 15, badge: 'High Demand', note: 'Textbooks, notebooks, A4 office pages & exam copies', rejectNote: 'Remove heavy plastic spiral bindings', factoryOutput: 'White pulp paper & tissue mills', iconKey: 'books', popular: true },
  { code: 'rate-3', cat: 'boxes-packaging', name: 'Corrugated Boxes & Cartons (Gatta)', unit: 'kg', minQty: 5, baseRate: 34, currentRate: 48, spareBonusMax: 20, badge: 'Bulk Bonus', note: 'Intact flattened cartons earn reuse bonus', rejectNote: 'Thermocol & wet cartons not accepted', factoryOutput: 'Packaging mills & e-commerce reuse', iconKey: 'boxes', popular: true },
  { code: 'rate-4', cat: 'clothes-textiles', name: 'Clothes, Denim & Cotton Textiles', unit: 'kg', minQty: 5, baseRate: 20, currentRate: 32, spareBonusMax: 25, badge: 'Min 5 kg / Combo', note: 'Picked with other items or 5+ kg; cotton pays higher', rejectNote: 'Torn wet rags rejected', factoryOutput: 'Industrial cotton wiping rags & fiber mills', iconKey: 'clothes', popular: true },
  { code: 'rate-5', cat: 'tools-hardware', name: 'Hand Tools (Wrenches, Pliers, Hammers)', unit: 'kg', minQty: 2, baseRate: 150, currentRate: 200, spareBonusMax: 250, badge: 'Spare-Part Bonus', note: 'Usable forged steel tools earn per-piece bonus', rejectNote: '', factoryOutput: 'Workshop tool refurbishers & steel foundries', iconKey: 'tools', popular: true },
  { code: 'rate-6', cat: 'tools-hardware', name: 'Power Tools (Drills, Grinders, Motors)', unit: 'unit', minQty: 1, baseRate: 700, currentRate: 1050, spareBonusMax: 1500, badge: '2x If Motor Works', note: 'Tested copper armature & chuck raise payout', rejectNote: '', factoryOutput: 'Factory maintenance & motor rewind units', iconKey: 'power-tool', popular: true },
  { code: 'rate-7', cat: 'electronics', name: 'Computer CPU / Desktop Tower', unit: 'unit', minQty: 1, baseRate: 950, currentRate: 1450, spareBonusMax: 1800, badge: 'Data Wipe Included', note: 'Working PSU, RAM, fans & motherboard priced higher', rejectNote: '', factoryOutput: 'PCB recyclers & IT spare-part suppliers', iconKey: 'cpu', popular: true },
  { code: 'rate-8', cat: 'electronics', name: 'Laptop (Dead or Working)', unit: 'unit', minQty: 1, baseRate: 1500, currentRate: 2300, spareBonusMax: 4500, badge: 'High Spare Value', note: 'Screens, hinges, batteries & boards evaluated at pickup', rejectNote: '', factoryOutput: 'Certified electronics repair & PCB recovery', iconKey: 'laptop', popular: false },
  { code: 'rate-9', cat: 'electronics', name: 'UPS & Inverter Unit', unit: 'unit', minQty: 1, baseRate: 600, currentRate: 920, spareBonusMax: 950, badge: 'Copper Transformer', note: 'Pure copper transformer UPS units get top tier rate', rejectNote: '', factoryOutput: 'Transformer winding & power electronics units', iconKey: 'ups', popular: false },
  { code: 'rate-10', cat: 'electronics', name: 'UPS / Vehicle Battery (Lead-Acid)', unit: 'kg', minQty: 5, baseRate: 220, currentRate: 280, spareBonusMax: 0, badge: 'Top Rate', note: 'Safe acid-free handling by trained crew', rejectNote: 'Leaking cracked casings need prior notice', factoryOutput: 'Authorized lead-acid smelting plants', iconKey: 'battery', popular: false },
  { code: 'rate-11', cat: 'appliances', name: 'Window / Split AC (1.5 - 2 Ton)', unit: 'unit', minQty: 1, baseRate: 17500, currentRate: 23000, spareBonusMax: 6500, badge: 'FREE Deinstallation', note: 'Working compressor & copper condenser pay max', rejectNote: '', factoryOutput: 'HVAC spare-part assemblers & copper mills', iconKey: 'ac', popular: true },
  { code: 'rate-12', cat: 'appliances', name: 'Double Door Fridge / Deep Freezer', unit: 'unit', minQty: 1, baseRate: 6500, currentRate: 9000, spareBonusMax: 3000, badge: 'Compressor Bonus', note: 'Doorstep pickup from any floor', rejectNote: '', factoryOutput: 'Compressor rebuilders & sheet-steel mills', iconKey: 'fridge', popular: false },
  { code: 'rate-13', cat: 'appliances', name: 'Washing Machine (Semi / Auto)', unit: 'unit', minQty: 1, baseRate: 3600, currentRate: 4900, spareBonusMax: 1800, badge: 'Motor Reusable', note: 'Spin & wash motors tested for Grade-A reuse', rejectNote: '', factoryOutput: 'Appliance motor suppliers & plastic recyclers', iconKey: 'washer', popular: false },
  { code: 'rate-14', cat: 'appliances', name: 'Microwave Oven', unit: 'unit', minQty: 1, baseRate: 1000, currentRate: 1450, spareBonusMax: 700, badge: 'Magnetron & Trafo', note: 'Includes turntable & intact magnetron bonus', rejectNote: '', factoryOutput: 'High-voltage transformer & steel scrap', iconKey: 'microwave', popular: false },
  { code: 'rate-15', cat: 'metals', name: 'Copper Wire & Coils (Tamba)', unit: 'kg', minQty: 1, baseRate: 1750, currentRate: 2150, spareBonusMax: 250, badge: 'Premium Metal', note: 'Bare bright copper pays highest PKR rate', rejectNote: '', factoryOutput: 'Cable manufacturers & motor winding factories', iconKey: 'metal', popular: false },
  { code: 'rate-16', cat: 'metals', name: 'Iron, Steel & Workshop Scrap (Loha)', unit: 'kg', minQty: 5, baseRate: 120, currentRate: 152, spareBonusMax: 40, badge: 'Digital Scale', note: 'Pipes, rods, shafts, bearings & hardware pieces', rejectNote: 'Cement-filled pipes excluded', factoryOutput: 'Steel rolling mills & machinery foundries', iconKey: 'metal', popular: false },
  { code: 'rate-17', cat: 'metals', name: 'Brass (Pital) & Aluminum Parts', unit: 'kg', minQty: 1, baseRate: 440, currentRate: 580, spareBonusMax: 120, badge: 'Valve & Fitting Bonus', note: 'Brass valves, aluminum heatsinks, window frames', rejectNote: '', factoryOutput: 'Die-casting factories & valve manufacturers', iconKey: 'metal', popular: false },
  { code: 'rate-18', cat: 'plastics', name: 'Hard Plastic (HDPE / Crates / Drums)', unit: 'kg', minQty: 5, baseRate: 68, currentRate: 92, spareBonusMax: 15, badge: 'Clean Sorted', note: 'Buckets, crates, PVC pipes, industrial cans', rejectNote: 'Burnt or chemical drums not accepted', factoryOutput: 'Plastic granule & pipe extrusion factories', iconKey: 'plastic', popular: false },
  { code: 'rate-19', cat: 'plastics', name: 'PET Bottles & Clear Packaging', unit: 'kg', minQty: 5, baseRate: 58, currentRate: 82, spareBonusMax: 0, badge: 'Eco Impact', note: 'Crushed & cap-separated bottles', rejectNote: 'No food/liquid inside', factoryOutput: 'Polyester fiber & textile packaging plants', iconKey: 'plastic', popular: false },
  { code: 'rate-20', cat: 'vehicles-heavy', name: 'Old Motorcycle / Bike & Parts', unit: 'unit', minQty: 1, baseRate: 15000, currentRate: 21000, spareBonusMax: 8500, badge: 'Spare-Part Goldmine', note: 'Engine block, rims, forks & carburetors priced separately', rejectNote: 'CNIC & ownership docs required', factoryOutput: 'Auto spare-part remanufacturers & foundries', iconKey: 'bike', popular: false },
  { code: 'rate-21', cat: 'vehicles-heavy', name: 'Gym Equipment & Heavy Machinery', unit: 'kg', minQty: 10, baseRate: 130, currentRate: 175, spareBonusMax: 1500, badge: 'Pulley & Motor Reuse', note: 'Treadmill DC motors, weight plates & steel frames', rejectNote: '', factoryOutput: 'Fitness equipment rebuilders & steel plants', iconKey: 'gym', popular: false },
  { code: 'rate-22', cat: 'boxes-packaging', name: 'Duplex Board & Office File Folders', unit: 'kg', minQty: 5, baseRate: 28, currentRate: 40, spareBonusMax: 0, badge: 'Office Clearance', note: 'Shoe boxes, cereal cartons, archive folders', rejectNote: '', factoryOutput: 'Board & packaging manufacturers', iconKey: 'boxes', popular: false },
  { code: 'rate-23', cat: 'tools-hardware', name: 'Industrial Nuts, Bolts & Bearings', unit: 'kg', minQty: 2, baseRate: 165, currentRate: 230, spareBonusMax: 300, badge: 'Workshop Grade', note: 'Intact ball bearings & stainless fasteners pay premium', rejectNote: '', factoryOutput: 'Machinery assembly & hardware distributors', iconKey: 'tools', popular: false },
  { code: 'rate-24', cat: 'books-pages', name: 'Printed Magazines & Catalogs', unit: 'kg', minQty: 3, baseRate: 36, currentRate: 48, spareBonusMax: 0, badge: 'Clean Paper', note: 'Glossy magazines, brochures & course packs', rejectNote: '', factoryOutput: 'Recycled paper & carton board mills', iconKey: 'books', popular: false },
];

const SPARE_PARTS_SEED = [
  { code: 'part-1', sku: 'SP-MTR-401', title: 'Refurbished Single-Phase AC Induction Motors (0.5 - 1.5 HP)', category: 'Motors & Mechanical', grade: 'Grade A', sourceOrigin: 'Extracted from washing machines & workshop tools', targetIndustry: 'Conveyor, fan & light machinery manufacturers', unit: 'unit', pricePerUnit: 3400, availableQty: 42, minOrderQty: 5, testedSpec: 'Insulation resistance > 100 MOhm, new bearings fitted, 220V load tested' },
  { code: 'part-2', sku: 'SP-CMP-209', title: 'Rotary & Reciprocating HVAC Compressors (1.5 Ton)', category: 'HVAC & Cooling Spares', grade: 'Grade A', sourceOrigin: 'Salvaged from Split/Window ACs & commercial chillers', targetIndustry: 'Commercial refrigeration & chiller assembly units', unit: 'unit', pricePerUnit: 9500, availableQty: 18, minOrderQty: 2, testedSpec: 'Pressure-tested up to 350 PSI, copper stubs sealed, oil checked' },
  { code: 'part-3', sku: 'SP-COP-118', title: 'Pure Enameled Copper Winding Coils & Transformer Cores', category: 'Electrical & Windings', grade: 'Grade B', sourceOrigin: 'Dismantled from UPS units, microwaves & motors', targetIndustry: 'Transformer, stabilizer & motor rewinding factories', unit: 'kg', pricePerUnit: 2450, availableQty: 310, minOrderQty: 25, testedSpec: '99.4% Cu purity verified, sorted by gauge thickness' },
  { code: 'part-4', sku: 'SP-PCB-502', title: 'Tested SMPS Power Supply Units & Control Relays', category: 'Electronics & PCBs', grade: 'Grade A', sourceOrigin: 'Recovered from desktop CPUs & industrial panels', targetIndustry: 'LED lighting, automation panels & repair workshops', unit: 'unit', pricePerUnit: 820, availableQty: 95, minOrderQty: 10, testedSpec: '12V/5V rail load tested for 30 mins, fans cleaned' },
  { code: 'part-5', sku: 'SP-HDW-307', title: 'Sorted Industrial Ball Bearings, Chucks & Forged Wrenches', category: 'Tools & Hardware', grade: 'Grade B', sourceOrigin: 'Collected from workshops, tools & heavy equipment', targetIndustry: 'Agricultural implements & machine maintenance units', unit: 'kg', pricePerUnit: 450, availableQty: 540, minOrderQty: 20, testedSpec: 'Ultrasonic degreased, anti-rust oiled, sorted by bore size' },
  { code: 'part-6', sku: 'RM-RAG-701', title: 'Pre-Washed Cotton Industrial Wiping Rags (Baled)', category: 'Textiles & Fiber', grade: 'Grade C', sourceOrigin: 'Sorted & sanitized from cotton clothes & denim', targetIndustry: 'Printing presses, auto plants & machine workshops', unit: 'kg', pricePerUnit: 125, availableQty: 1400, minOrderQty: 100, testedSpec: 'Buttons/zippers removed, high-absorbency 100% cotton cut pieces' },
  { code: 'part-7', sku: 'RM-OCC-804', title: 'Hydraulic-Pressed OCC Corrugated Cardboard Bales', category: 'Paper & Packaging Feedstock', grade: 'Grade C', sourceOrigin: 'Collected from boxes, cartons & commercial packaging', targetIndustry: 'Kraft paper mills & corrugated box factories', unit: 'kg', pricePerUnit: 62, availableQty: 4800, minOrderQty: 500, testedSpec: 'Moisture < 10%, zero plastic tape contamination' },
  { code: 'part-8', sku: 'RM-PPL-809', title: 'De-inked White Book & Office Paper Pulp Stock', category: 'Paper & Packaging Feedstock', grade: 'Grade C', sourceOrigin: 'Sorted from textbooks, loose A4 pages & newspapers', targetIndustry: 'Tissue, notebook & recycled stationery mills', unit: 'kg', pricePerUnit: 74, availableQty: 3200, minOrderQty: 300, testedSpec: 'Hardcovers & spiral bindings stripped, graded white stock' },
];

const HUBS_SEED = [
  { code: 'HUB-LHR', name: 'Lahore Central Sorting Hub', city: 'Lahore', address: 'Quaid-e-Azam Industrial Estate, Kot Lakhpat' },
  { code: 'HUB-KHI', name: 'Karachi SITE Recycling Hub', city: 'Karachi', address: 'SITE Industrial Area, Sector 15' },
  { code: 'HUB-ISB', name: 'Islamabad / Pindi Hub', city: 'Islamabad / Rawalpindi', address: 'I-9 Industrial Area, Islamabad' },
  { code: 'HUB-FSD', name: 'Faisalabad Mill Supply Hub', city: 'Faisalabad', address: 'Sargodha Road Industrial Zone' },
];

const COUPONS_SEED = [
  { code: 'FIRST100', description: 'Rs. 100 bonus on your first pickup above Rs. 500', type: 'flat', value: 100, minOrder: 500, maxDiscount: 100 },
  { code: 'BULK10', description: 'Extra 10% bonus payout on orders above Rs. 2,000 (up to Rs. 500)', type: 'percent', value: 10, minOrder: 2000, maxDiscount: 500 },
  { code: 'CLEAN50', description: 'Rs. 50 eco-sorting bonus on dry separated scrap', type: 'flat', value: 50, minOrder: 300, maxDiscount: 50 },
];

let initPromise = null;

function splitSqlStatements(sql) {
  const lines = sql
    .split(/\r?\n/)
    .filter((l) => !l.trim().startsWith('--'));
  return lines
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}

async function applySchema(db) {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  const statements = splitSqlStatements(sql);
  for (const stmt of statements) {
    await db.query(stmt);
  }
}

async function seedDatabase(db) {
  // 1. Seed Admin + Demo Pickers
  const adminEmail = config.ADMIN_EMAIL;
  await db.query(
    `INSERT INTO users (email, password_hash, name, phone, city, role, email_verified, referral_code, kyc_status)
     VALUES ($1, $2, $3, $4, $5, 'admin', TRUE, $6, 'verified')
     ON CONFLICT (email) DO NOTHING`,
    [adminEmail, hashPassword(config.ADMIN_PASSWORD), 'Hub Operations Admin', '+923000007277', 'Lahore', 'PKADMIN1']
  );

  // Also ensure demo hubs exist
  for (const h of HUBS_SEED) {
    await db.query(
      `INSERT INTO hubs (code, name, city, address)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (code) DO NOTHING`,
      [h.code, h.name, h.city, h.address]
    );
  }
  const hubRows = (await db.query('SELECT id, code, city FROM hubs')).rows;
  const hubByCode = Object.fromEntries(hubRows.map((h) => [h.code, h]));

  const pickerSpecs = [
    { email: 'picker1@puranakart.pk', name: 'Bilal Ahmed (Scrap Hero)', phone: '+923004441122', city: 'Lahore', vehicle: 'LEB-4821 Loader', hub: 'HUB-LHR', ref: 'HERO01' },
    { email: 'picker2@puranakart.pk', name: 'Usman Tariq (Scrap Hero)', phone: '+923215553344', city: 'Karachi', vehicle: 'KHI-9012 Mini Van', hub: 'HUB-KHI', ref: 'HERO02' },
  ];
  for (const p of pickerSpecs) {
    const userRes = await db.query(
      `INSERT INTO users (email, password_hash, name, phone, city, role, email_verified, referral_code, kyc_status)
       VALUES ($1, $2, $3, $4, $5, 'picker', TRUE, $6, 'verified')
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [p.email, hashPassword('picker123'), p.name, p.phone, p.city, p.ref]
    );
    const hubId = hubByCode[p.hub] ? hubByCode[p.hub].id : null;
    await db.query(
      `INSERT INTO pickers (user_id, hub_id, vehicle_no, rating, is_online)
       VALUES ($1, $2, $3, 4.9, TRUE)
       ON CONFLICT (user_id) DO NOTHING`,
      [userRes.rows[0].id, hubId, p.vehicle]
    );
  }

  // Demo customer account
  const demoCustomer = await db.queryOne(
    `INSERT INTO users (email, password_hash, name, phone, city, role, email_verified, wallet_balance, referral_code)
     VALUES ($1, $2, $3, $4, $5, 'customer', TRUE, 250, $6)
     ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
     RETURNING id`,
    ['demo@puranakart.pk', hashPassword('demo123'), 'Tariq Mehmood', '+923001234567', 'Lahore', generateReferralCode('TARIQ')]
  );

  // 2. Seed Categories & Items + Active Rate Cards
  for (const c of CATEGORIES) {
    await db.query(
      `INSERT INTO categories (slug, name, sort_order)
       VALUES ($1, $2, $3)
       ON CONFLICT (slug) DO NOTHING`,
      [c.slug, c.name, c.sort]
    );
  }
  const catRows = (await db.query('SELECT id, slug FROM categories')).rows;
  const catBySlug = Object.fromEntries(catRows.map((c) => [c.slug, c.id]));

  const existingItemsCount = Number(
    (await db.queryOne('SELECT COUNT(*)::int AS cnt FROM items')).cnt
  );
  if (existingItemsCount === 0) {
    for (const it of ITEMS_SEED) {
      const row = await db.queryOne(
        `INSERT INTO items (code, category_id, name, unit, min_qty, base_rate, spare_bonus_max, badge, note, reject_note, factory_output, icon_key, popular)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`,
        [
          it.code,
          catBySlug[it.cat],
          it.name,
          it.unit,
          it.minQty,
          it.baseRate,
          it.spareBonusMax,
          it.badge,
          it.note,
          it.rejectNote,
          it.factoryOutput,
          it.iconKey,
          it.popular,
        ]
      );
      await db.query(
        `INSERT INTO rate_cards (item_id, city, price_per_unit, effective_from)
         VALUES ($1, 'All Cities', $2, NOW())`,
        [row.id, it.currentRate]
      );
    }
  }

  // 3. Seed Coupons
  for (const c of COUPONS_SEED) {
    await db.query(
      `INSERT INTO coupons (code, description, type, value, min_order, max_discount, valid_till, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, NOW() + INTERVAL '365 days', TRUE)
       ON CONFLICT (code) DO NOTHING`,
      [c.code, c.description, c.type, c.value, c.minOrder, c.maxDiscount]
    );
  }

  // 4. Seed Factory Spare Parts
  for (const sp of SPARE_PARTS_SEED) {
    await db.query(
      `INSERT INTO spare_parts (code, sku, title, category, grade, source_origin, target_industry, unit, price_per_unit, available_qty, min_order_qty, tested_spec)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       ON CONFLICT (code) DO NOTHING`,
      [
        sp.code, sp.sku, sp.title, sp.category, sp.grade, sp.sourceOrigin,
        sp.targetIndustry, sp.unit, sp.pricePerUnit, sp.availableQty, sp.minOrderQty, sp.testedSpec,
      ]
    );
  }

  // 5. Seed Sample Pickups (only if empty)
  const existingPickups = Number(
    (await db.queryOne('SELECT COUNT(*)::int AS cnt FROM pickups')).cnt
  );
  if (existingPickups === 0) {
    const picker1 = await db.queryOne('SELECT id FROM users WHERE email = $1', ['picker1@puranakart.pk']);
    const rate1 = await db.queryOne('SELECT id, name, unit FROM items WHERE code = $1', ['rate-1']);
    const rate2 = await db.queryOne('SELECT id, name, unit FROM items WHERE code = $1', ['rate-2']);
    const rate3 = await db.queryOne('SELECT id, name, unit FROM items WHERE code = $1', ['rate-3']);
    const rate6 = await db.queryOne('SELECT id, name, unit FROM items WHERE code = $1', ['rate-6']);
    const rate16 = await db.queryOne('SELECT id, name, unit FROM items WHERE code = $1', ['rate-16']);

    const p1 = await db.queryOne(
      `INSERT INTO pickups (order_no, user_id, seller_name, seller_email, phone, city, address, landmark, floor, pickup_type, slot_date, slot_window, status, est_weight_kg, est_amount, platform_fee, coupon_code, coupon_discount, gift_choice, working_spares_included, spare_part_bonus, qr_token, otp_code, payout_method, payout_account, assigned_picker_id, hub_id, crew_note)
       VALUES ('PKP-1001', $1, 'Tariq Mehmood', 'demo@puranakart.pk', '+923001234567', 'Lahore', 'House 14-B, Johar Town Block G', 'Near Emporium Mall', 'Ground', 'home', CURRENT_DATE, '11:00 AM - 01:00 PM', 'COMPLETED', 20, 3216, 0, 'FIRST100', 100, 'jute-bag', TRUE, 650, $2, '4821', 'JazzCash', '0300-1234567', $3, $4, 'Both drill motors tested working — bonus paid instantly.')
       RETURNING id`,
      [demoCustomer.id, generateQrToken(), picker1.id, hubByCode['HUB-LHR']?.id || null]
    );
    await db.query(
      `INSERT INTO pickup_items (pickup_id, item_id, item_name, unit, declared_qty, actual_qty, rate_snapshot, final_rate, amount)
       VALUES ($1,$2,$3,$4,18,19.5,62,62,1209), ($1,$5,$6,$7,2,2,1050,1050,2100)`,
      [p1.id, rate1.id, rate1.name, rate1.unit, rate6.id, rate6.name, rate6.unit]
    );
    await db.query(
      `INSERT INTO order_events (pickup_id, from_status, to_status, actor_role, note)
       VALUES ($1, NULL, 'CREATED', 'customer', 'Pickup booked online'),
              ($1, 'CREATED', 'ASSIGNED', 'admin', 'Assigned to Bilal Ahmed'),
              ($1, 'ASSIGNED', 'VERIFIED', 'picker', 'Customer OTP verified at doorstep'),
              ($1, 'VERIFIED', 'WEIGHT_CONFIRMED', 'customer', 'Customer confirmed digital scale weight'),
              ($1, 'WEIGHT_CONFIRMED', 'COMPLETED', 'system', 'Invoice issued & payout transferred via JazzCash')`,
      [p1.id]
    );
    const inv1 = await db.queryOne(
      `INSERT INTO invoices (invoice_no, pickup_id, gross_amount, spare_part_bonus, platform_fee, deductions, deduction_total, coupon_discount, net_payout)
       VALUES ('INV-2026-1001', $1, 3309, 650, 0, '[]'::jsonb, 0, 100, 4059)
       RETURNING id`,
      [p1.id]
    );
    await db.query(
      `INSERT INTO payouts (invoice_id, pickup_id, user_id, amount, mode, account_ref, utr, status, paid_at)
       VALUES ($1, $2, $3, 4059, 'JazzCash', '0300-1234567', 'JC-8841293041', 'SUCCESS', NOW())`,
      [inv1.id, p1.id, demoCustomer.id]
    );

    const p2 = await db.queryOne(
      `INSERT INTO pickups (order_no, seller_name, seller_email, phone, city, address, landmark, floor, pickup_type, slot_date, slot_window, status, est_weight_kg, est_amount, platform_fee, qr_token, otp_code, payout_method, payout_account, assigned_picker_id, hub_id, crew_note)
       VALUES ('PKP-1002', 'Ayesha Siddiqui', 'ayesha@example.pk', '+923219876543', 'Lahore', 'Plot 22, DHA Phase 5 Block C', 'Opposite Park', '2nd Floor', 'home', CURRENT_DATE, '02:00 PM - 04:00 PM', 'ASSIGNED', 40, 2095, 100, $1, $2, 'Easypaisa', '0321-9876543', $3, $4, 'Bilal assigned with 100kg digital scale.')
       RETURNING id`,
      [generateQrToken(), generateDoorstepOtp(), picker1.id, hubByCode['HUB-LHR']?.id || null]
    );
    await db.query(
      `INSERT INTO pickup_items (pickup_id, item_id, item_name, unit, declared_qty, rate_snapshot)
       VALUES ($1,$2,$3,$4,25,55), ($1,$5,$6,$7,15,48)`,
      [p2.id, rate2.id, rate2.name, rate2.unit, rate3.id, rate3.name, rate3.unit]
    );
    await db.query(
      `INSERT INTO order_events (pickup_id, from_status, to_status, actor_role, note)
       VALUES ($1, NULL, 'CREATED', 'customer', 'Pickup booked online'),
              ($1, 'CREATED', 'ASSIGNED', 'admin', 'Assigned to Bilal Ahmed')`,
      [p2.id]
    );

    const p3 = await db.queryOne(
      `INSERT INTO pickups (order_no, seller_name, phone, city, address, pickup_type, slot_date, slot_window, status, est_weight_kg, est_amount, platform_fee, qr_token, otp_code, payout_method, payout_account, hub_id, crew_note)
       VALUES ('PKP-1003', 'Al-Fatah Machine Workshop', '+923334567890', 'Faisalabad', 'Sargodha Road Industrial Plots, Gate 3', 'workshop', CURRENT_DATE, '04:00 PM - 06:00 PM', 'CREATED', 85, 12920, 0, $1, $2, 'Bank Transfer', 'Meezan Bank - 028401009912', $3, 'Pending picker assignment — workshop iron clearance.')
       RETURNING id`,
      [generateQrToken(), generateDoorstepOtp(), hubByCode['HUB-FSD']?.id || null]
    );
    await db.query(
      `INSERT INTO pickup_items (pickup_id, item_id, item_name, unit, declared_qty, rate_snapshot)
       VALUES ($1,$2,$3,$4,85,152)`,
      [p3.id, rate16.id, rate16.name, rate16.unit]
    );
    await db.query(
      `INSERT INTO order_events (pickup_id, from_status, to_status, actor_role, note)
       VALUES ($1, NULL, 'CREATED', 'customer', 'Workshop bulk pickup requested')`,
      [p3.id]
    );
  }

  // 6. Seed Sample Factory RFQs
  const existingRfqs = Number(
    (await db.queryOne('SELECT COUNT(*)::int AS cnt FROM factory_rfqs')).cnt
  );
  if (existingRfqs === 0) {
    const part1 = await db.queryOne('SELECT id, title, unit FROM spare_parts WHERE code = $1', ['part-1']);
    const part6 = await db.queryOne('SELECT id, title, unit FROM spare_parts WHERE code = $1', ['part-6']);
    const part7 = await db.queryOne('SELECT id, title, unit FROM spare_parts WHERE code = $1', ['part-7']);

    await db.query(
      `INSERT INTO factory_rfqs (rfq_code, company_name, contact_person, phone, email, industry_type, part_id, part_title, requested_qty, unit, target_price, delivery_city, notes, status)
       VALUES
         ('RFQ-201', 'Crescent Textile & Loom Engineering', 'Engr. Kamran Raza', '+923015551122', 'procurement@crescentloom.pk', 'Textile Machinery Manufacturing', $1, $2, 15, $3, 3300, 'Faisalabad', 'Monthly recurring batch after QA bench test.', 'Approved & Dispatched'),
         ('RFQ-202', 'PakBox Packaging Mills Pvt Ltd', 'Sanaullah Khan', '+923458882211', 'sourcing@pakbox.pk', 'Corrugated Box & Pulp Mill', $4, $5, 2000, $6, 60, 'Lahore', 'Require moisture certificate under 10%.', 'Under Review'),
         ('RFQ-203', 'Apex Auto & Agro Parts Industries', 'Farhan Javed', '+923027779900', 'supply@apexauto.pk', 'Automotive & Agro Parts', $7, $8, 400, $9, 120, 'Sialkot', 'Lint-free cotton bundles for CNC & lathe bay.', 'Quoted')`,
      [
        part1.id, part1.title, part1.unit,
        part7.id, part7.title, part7.unit,
        part6.id, part6.title, part6.unit,
      ]
    );
  }
}

async function ensureDbReady() {
  const db = getDb();
  if (!db.isConfigured()) {
    throw new Error('DATABASE_URL is not configured in environment.');
  }
  if (!initPromise) {
    initPromise = (async () => {
      // Fast path: check if schema already initialized
      try {
        const row = await db.queryOne(
          "SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='pickups') AS ready"
        );
        if (row && row.ready) {
          const itemCnt = await db.queryOne('SELECT COUNT(*)::int AS cnt FROM items');
          if (itemCnt && itemCnt.cnt > 0) return true;
        }
      } catch {
        // Proceed to full schema + seed
      }
      await applySchema(db);
      await seedDatabase(db);
      return true;
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

module.exports = {
  applySchema,
  seedDatabase,
  ensureDbReady,
};

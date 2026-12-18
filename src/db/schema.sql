-- puranaKart Neon Postgres Schema (Pakistani Market + Email Verification + B2B Factory Spares)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Core Users & RBAC
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  city TEXT DEFAULT 'Lahore',
  role TEXT NOT NULL DEFAULT 'customer'
    CHECK (role IN ('customer', 'picker', 'hub_manager', 'admin', 'support', 'b2b_client')),
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  wallet_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  referral_code TEXT UNIQUE,
  referred_by UUID REFERENCES users(id),
  kyc_status TEXT NOT NULL DEFAULT 'not_required'
    CHECK (kyc_status IN ('not_required', 'pending', 'verified', 'rejected')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. DB-backed Email Verification Codes (Serverless-safe!)
CREATE TABLE IF NOT EXISTS email_verification_codes (
  id BIGSERIAL PRIMARY KEY,
  email TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'signup'
    CHECK (purpose IN ('signup', 'password_reset')),
  code_hash TEXT NOT NULL,
  pending_name TEXT,
  pending_phone TEXT,
  pending_city TEXT DEFAULT 'Lahore',
  pending_password_hash TEXT,
  attempts INT NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_email_codes_lookup
  ON email_verification_codes (email, purpose, created_at DESC);

-- 3. Catalog & Versioned City Rate Cards
CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS items (
  id SERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  category_id INT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'kg' CHECK (unit IN ('kg', 'unit', 'quintal')),
  min_qty NUMERIC(8,2) NOT NULL DEFAULT 1,
  base_rate NUMERIC(10,2) NOT NULL,
  spare_bonus_max NUMERIC(10,2) NOT NULL DEFAULT 0,
  badge TEXT DEFAULT '',
  note TEXT DEFAULT '',
  reject_note TEXT DEFAULT '',
  factory_output TEXT DEFAULT '',
  icon_key TEXT DEFAULT 'tools',
  popular BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rate_cards (
  id BIGSERIAL PRIMARY KEY,
  item_id INT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  city TEXT NOT NULL DEFAULT 'All Cities',
  price_per_unit NUMERIC(10,2) NOT NULL,
  effective_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  effective_to TIMESTAMPTZ,
  updated_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rate_cards_active
  ON rate_cards (item_id, city, effective_from DESC);

-- 4. Hubs & Pickers
CREATE TABLE IF NOT EXISTS hubs (
  id SERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  address TEXT DEFAULT '',
  capacity_kg NUMERIC(12,2) NOT NULL DEFAULT 10000,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS pickers (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  hub_id INT REFERENCES hubs(id),
  vehicle_no TEXT DEFAULT '',
  rating NUMERIC(3,2) NOT NULL DEFAULT 5.00,
  is_online BOOLEAN NOT NULL DEFAULT TRUE,
  total_pickups INT NOT NULL DEFAULT 0,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Coupons & Growth
CREATE TABLE IF NOT EXISTS coupons (
  id SERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  description TEXT DEFAULT '',
  type TEXT NOT NULL CHECK (type IN ('flat', 'percent')),
  value NUMERIC(10,2) NOT NULL,
  min_order NUMERIC(10,2) NOT NULL DEFAULT 0,
  max_discount NUMERIC(10,2),
  valid_till TIMESTAMPTZ,
  total_limit INT,
  used_count INT NOT NULL DEFAULT 0,
  per_user_limit INT NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Pickups & State Machine
CREATE TABLE IF NOT EXISTS pickups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_no TEXT UNIQUE NOT NULL,
  user_id UUID REFERENCES users(id),
  seller_name TEXT NOT NULL,
  seller_email TEXT,
  phone TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT 'Lahore',
  address TEXT NOT NULL,
  landmark TEXT DEFAULT '',
  floor TEXT DEFAULT '',
  pickup_type TEXT NOT NULL DEFAULT 'home'
    CHECK (pickup_type IN ('home', 'society_gate', 'office', 'workshop')),
  slot_date DATE NOT NULL,
  slot_window TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'CREATED'
    CHECK (status IN (
      'CREATED', 'SEARCHING_PICKER', 'ASSIGNED', 'PICKER_ON_THE_WAY',
      'ARRIVED', 'VERIFIED', 'WEIGHING', 'WEIGHT_CONFIRMED',
      'INVOICE_GENERATED', 'PAYOUT_INITIATED', 'PAID', 'COMPLETED',
      'CANCELLED_BY_USER', 'CANCELLED_BY_PICKER', 'RESCHEDULED',
      'NO_SHOW', 'DISPUTED', 'REJECTED'
    )),
  est_weight_kg NUMERIC(10,2) NOT NULL DEFAULT 0,
  est_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  platform_fee NUMERIC(10,2) NOT NULL DEFAULT 0,
  coupon_code TEXT,
  coupon_discount NUMERIC(10,2) NOT NULL DEFAULT 0,
  gift_choice TEXT DEFAULT 'none',
  working_spares_included BOOLEAN NOT NULL DEFAULT FALSE,
  spare_part_bonus NUMERIC(10,2) NOT NULL DEFAULT 0,
  qr_token TEXT UNIQUE NOT NULL,
  otp_code CHAR(4) NOT NULL,
  payout_method TEXT NOT NULL DEFAULT 'Cash',
  payout_account TEXT DEFAULT '',
  assigned_picker_id UUID REFERENCES users(id),
  hub_id INT REFERENCES hubs(id),
  instructions TEXT DEFAULT '',
  crew_note TEXT DEFAULT '',
  cancelled_reason TEXT DEFAULT '',
  reschedule_count INT NOT NULL DEFAULT 0,
  item_photo_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_pickups_status_date ON pickups (status, slot_date);
CREATE INDEX IF NOT EXISTS idx_pickups_user ON pickups (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pickups_picker ON pickups (assigned_picker_id, status);

CREATE TABLE IF NOT EXISTS pickup_items (
  id BIGSERIAL PRIMARY KEY,
  pickup_id UUID NOT NULL REFERENCES pickups(id) ON DELETE CASCADE,
  item_id INT NOT NULL REFERENCES items(id),
  item_name TEXT NOT NULL,
  unit TEXT NOT NULL,
  declared_qty NUMERIC(10,2) NOT NULL,
  actual_qty NUMERIC(10,3),
  rate_snapshot NUMERIC(10,2) NOT NULL,
  final_rate NUMERIC(10,2),
  amount NUMERIC(12,2)
);
CREATE INDEX IF NOT EXISTS idx_pickup_items_pickup ON pickup_items (pickup_id);

CREATE TABLE IF NOT EXISTS order_events (
  id BIGSERIAL PRIMARY KEY,
  pickup_id UUID NOT NULL REFERENCES pickups(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_id UUID REFERENCES users(id),
  actor_role TEXT NOT NULL DEFAULT 'system',
  note TEXT DEFAULT '',
  meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_order_events_pickup ON order_events (pickup_id, created_at ASC);

CREATE TABLE IF NOT EXISTS coupon_redemptions (
  id BIGSERIAL PRIMARY KEY,
  coupon_id INT NOT NULL REFERENCES coupons(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id),
  pickup_id UUID REFERENCES pickups(id) ON DELETE CASCADE,
  discount_amount NUMERIC(10,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Weighments, Invoices, Payouts & Wallet
CREATE TABLE IF NOT EXISTS weighments (
  id BIGSERIAL PRIMARY KEY,
  pickup_id UUID NOT NULL REFERENCES pickups(id) ON DELETE CASCADE,
  item_id INT NOT NULL REFERENCES items(id),
  weight_kg NUMERIC(10,3) NOT NULL,
  scale_photo_url TEXT,
  weighed_by UUID REFERENCES users(id),
  is_confirmed_by_user BOOLEAN NOT NULL DEFAULT FALSE,
  weighed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_no TEXT UNIQUE NOT NULL,
  pickup_id UUID UNIQUE NOT NULL REFERENCES pickups(id) ON DELETE CASCADE,
  gross_amount NUMERIC(12,2) NOT NULL,
  spare_part_bonus NUMERIC(10,2) NOT NULL DEFAULT 0,
  platform_fee NUMERIC(10,2) NOT NULL DEFAULT 0,
  deductions JSONB NOT NULL DEFAULT '[]'::jsonb,
  deduction_total NUMERIC(10,2) NOT NULL DEFAULT 0,
  coupon_discount NUMERIC(10,2) NOT NULL DEFAULT 0,
  net_payout NUMERIC(12,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  pickup_id UUID NOT NULL REFERENCES pickups(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id),
  amount NUMERIC(12,2) NOT NULL,
  mode TEXT NOT NULL,
  account_ref TEXT DEFAULT '',
  utr TEXT,
  status TEXT NOT NULL DEFAULT 'INITIATED'
    CHECK (status IN ('INITIATED', 'SUCCESS', 'FAILED', 'FALLBACK_WALLET')),
  failure_reason TEXT,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS wallet_txns (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('credit', 'debit')),
  amount NUMERIC(12,2) NOT NULL,
  ref_type TEXT NOT NULL,
  ref_id TEXT,
  description TEXT DEFAULT '',
  balance_after NUMERIC(12,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Reviews, Disputes & Audit Logs
CREATE TABLE IF NOT EXISTS reviews (
  id BIGSERIAL PRIMARY KEY,
  pickup_id UUID UNIQUE NOT NULL REFERENCES pickups(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id),
  picker_id UUID REFERENCES users(id),
  rating INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS disputes (
  id BIGSERIAL PRIMARY KEY,
  pickup_id UUID NOT NULL REFERENCES pickups(id) ON DELETE CASCADE,
  raised_by UUID REFERENCES users(id),
  raised_by_email TEXT,
  reason TEXT NOT NULL,
  evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN', 'IN_REVIEW', 'RESOLVED', 'REJECTED')),
  resolution TEXT DEFAULT '',
  resolved_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_id UUID REFERENCES users(id),
  actor_email TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  before_data JSONB,
  after_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. puranaKart B2B Factory Spare Parts & RFQs
CREATE TABLE IF NOT EXISTS spare_parts (
  id SERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  sku TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  grade TEXT NOT NULL CHECK (grade IN ('Grade A', 'Grade B', 'Grade C')),
  source_origin TEXT DEFAULT '',
  target_industry TEXT DEFAULT '',
  unit TEXT NOT NULL DEFAULT 'unit' CHECK (unit IN ('unit', 'kg')),
  price_per_unit NUMERIC(12,2) NOT NULL,
  available_qty NUMERIC(12,2) NOT NULL DEFAULT 0,
  min_order_qty NUMERIC(12,2) NOT NULL DEFAULT 1,
  tested_spec TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS factory_rfqs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rfq_code TEXT UNIQUE NOT NULL,
  user_id UUID REFERENCES users(id),
  company_name TEXT NOT NULL,
  contact_person TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT DEFAULT '',
  industry_type TEXT DEFAULT 'Manufacturing Industry',
  part_id INT NOT NULL REFERENCES spare_parts(id),
  part_title TEXT NOT NULL,
  requested_qty NUMERIC(12,2) NOT NULL,
  unit TEXT NOT NULL,
  target_price NUMERIC(12,2) NOT NULL,
  delivery_city TEXT NOT NULL DEFAULT 'Lahore',
  notes TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Under Review'
    CHECK (status IN ('Under Review', 'Quoted', 'Approved & Dispatched', 'Rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

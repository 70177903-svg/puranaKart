const fs = require('fs');
const path = require('path');

// Minimal zero-dependency .env loader for local development
function loadDotEnv() {
  const envPath = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return;
  try {
    const content = fs.readFileSync(envPath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore .env read errors in read-only environments
  }
}

loadDotEnv();

module.exports = {
  PORT: Number(process.env.PORT) || 3000,
  HOST: process.env.HOST || '127.0.0.1',
  PUBLIC_DIR: path.join(__dirname, '..', 'public'),
  DATABASE_URL: process.env.DATABASE_URL || '',
  DATABASE_URL_UNPOOLED: process.env.DATABASE_URL_UNPOOLED || '',
  BLOB_READ_WRITE_TOKEN: process.env.BLOB_READ_WRITE_TOKEN || '',
  RESEND_API_KEY: process.env.RESEND_API_KEY || '',
  EMAIL_FROM: process.env.EMAIL_FROM || 'puranaKart <no-reply@puranakart.pk>',
  TOKEN_SECRET:
    process.env.TOKEN_SECRET || 'puranakart-dev-secret-set-TOKEN_SECRET-in-vercel',
  ADMIN_EMAIL: (process.env.ADMIN_EMAIL || 'admin@puranakart.pk').toLowerCase(),
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || 'admin123',
  CURRENCY_SYMBOL: 'Rs.',
  CURRENCY_CODE: 'PKR',
  COUNTRY_CODE: '+92',
  PLATFORM_FEE_FLAT: Number(process.env.PLATFORM_FEE_FLAT ?? 100),
  PLATFORM_FEE_WAIVE_ABOVE: Number(process.env.PLATFORM_FEE_WAIVE_ABOVE ?? 2500),
  MIN_FREE_PICKUP_KG: Number(process.env.MIN_FREE_PICKUP_KG ?? 10),
  MAX_RESCHEDULES: 2,
  DEMO_AUTH_CODE_FALLBACK:
    process.env.DEMO_AUTH_CODE_FALLBACK !== 'false',
  SERVICE_CITIES: [
    'Lahore',
    'Karachi',
    'Islamabad / Rawalpindi',
    'Faisalabad',
    'Sialkot',
    'Multan',
  ],
  PAYOUT_METHODS: ['Cash', 'JazzCash', 'Easypaisa', 'Bank Transfer', 'Wallet'],
  FREE_GIFTS: [
    { id: 'none', label: 'No gift (max cash payout)' },
    { id: 'jute-bag', label: 'Reusable Eco Jute Bag (Free)' },
    { id: 'plant-seed', label: 'Kitchen Herb Seed Kit (Free)' },
    { id: 'steel-bottle', label: 'Mini Eco Voucher Rs. 50 off next order' },
  ],
  REJECT_LIST: [
    'Thermocol / Styrofoam packaging',
    'Wet or rotting wood & tree waste',
    'Ceramics, broken tiles & pottery',
    'Construction debris, cement & rubble',
    'Medical, chemical & hazardous waste',
  ],
  THEME: {
    primaryTeal: '#0B4625',
    copperAccent: '#158A24',
    warmSand: '#D8EDE0',
    creamSurface: '#F4FAF5',
  },
};

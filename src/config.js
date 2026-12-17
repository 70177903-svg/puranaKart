const path = require('path');
const os = require('os');

const isServerless = Boolean(
  process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME
);

module.exports = {
  PORT: Number(process.env.PORT) || 3000,
  HOST: process.env.HOST || '127.0.0.1',
  DATA_FILE:
    process.env.DATA_FILE ||
    (isServerless
      ? path.join(os.tmpdir(), 'puranakart-db.json')
      : path.join(__dirname, '..', 'data', 'db.json')),
  PUBLIC_DIR: path.join(__dirname, '..', 'public'),
  TOKEN_SECRET: process.env.TOKEN_SECRET || 'puranakart-local-dev-secret-change-in-prod',
  ADMIN_EMAIL: process.env.ADMIN_EMAIL || 'admin@puranakart.local',
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || 'admin123',
  CURRENCY_SYMBOL: 'Rs.',
  COUNTRY_CODE: '+92',
  THEME: {
    primaryTeal: '#0B4625',
    copperAccent: '#158A24',
    warmSand: '#D8EDE0',
    creamSurface: '#F4FAF5',
  },
};

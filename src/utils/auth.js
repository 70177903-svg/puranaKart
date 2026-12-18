const crypto = require('crypto');
const config = require('../config');

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(str) {
  const pad = str.length % 4;
  let normalized = str.replace(/-/g, '+').replace(/_/g, '/');
  if (pad) normalized += '='.repeat(4 - pad);
  return Buffer.from(normalized, 'base64').toString('utf8');
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string' || !storedHash.includes(':')) {
    return false;
  }
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function signToken(payload, ttlSeconds = 60 * 60 * 24 * 7) {
  const body = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = base64UrlEncode(JSON.stringify(body));
  const sig = crypto
    .createHmac('sha256', config.TOKEN_SECRET)
    .update(encoded)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${encoded}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [encoded, providedSig] = token.split('.');
  const expectedSig = crypto
    .createHmac('sha256', config.TOKEN_SECRET)
    .update(encoded)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const payload = JSON.parse(base64UrlDecode(encoded));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function getBearerToken(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return null;
}

function getAuthUser(req) {
  const token = getBearerToken(req);
  return verifyToken(token);
}

function generateEmailCode() {
  return String(crypto.randomInt(100000, 999999));
}

function generateDoorstepOtp() {
  return String(crypto.randomInt(1000, 9999));
}

function generateQrToken() {
  return `PKQ-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
}

function hashCode(email, code) {
  return crypto
    .createHmac('sha256', config.TOKEN_SECRET)
    .update(`${String(email).toLowerCase()}:${String(code).trim()}`)
    .digest('hex');
}

function verifyCodeHash(email, code, storedHash) {
  const computed = Buffer.from(hashCode(email, code), 'hex');
  const expected = Buffer.from(String(storedHash || ''), 'hex');
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

function generateReferralCode(name = 'PK') {
  const prefix = String(name)
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 4) || 'PK';
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${prefix}${rand}`;
}

module.exports = {
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  getBearerToken,
  getAuthUser,
  generateEmailCode,
  generateDoorstepOtp,
  generateQrToken,
  hashCode,
  verifyCodeHash,
  generateReferralCode,
};

const crypto = require('crypto');
const config = require('../config');

const otpCache = new Map();

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(str) {
  let pad = str.length % 4;
  let normalized = str.replace(/-/g, '+').replace(/_/g, '/');
  if (pad) normalized += '='.repeat(4 - pad);
  return Buffer.from(normalized, 'base64').toString('utf8');
}

function signToken(payload, ttlSeconds = 86400) {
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

function issueOtp(phone) {
  const code = String(Math.floor(1000 + Math.random() * 9000));
  otpCache.set(phone, {
    code,
    expiresAt: Date.now() + 5 * 60 * 1000,
  });
  return code;
}

function verifyOtp(phone, code) {
  const entry = otpCache.get(phone);
  if (!entry) return false;
  if (Date.now() > entry.expiresAt) {
    otpCache.delete(phone);
    return false;
  }
  if (String(entry.code) !== String(code).trim()) return false;
  otpCache.delete(phone);
  return true;
}

module.exports = {
  signToken,
  verifyToken,
  getBearerToken,
  issueOtp,
  verifyOtp,
};

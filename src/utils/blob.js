const crypto = require('crypto');
const config = require('../config');

const ALLOWED_MIME = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB

/**
 * Uploads an image (from base64 data URL) directly to Vercel Blob storage.
 * Uses BLOB_READ_WRITE_TOKEN injected by Vercel Storage.
 */
async function uploadImageToBlob({ dataUrl, folder = 'scale-photos', fileName = '' }) {
  if (!config.BLOB_READ_WRITE_TOKEN) {
    throw new Error('BLOB_NOT_CONFIGURED');
  }

  const match = String(dataUrl || '').match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    throw new Error('INVALID_IMAGE_DATA');
  }

  const mimeType = match[1].toLowerCase();
  const ext = ALLOWED_MIME[mimeType];
  if (!ext) {
    throw new Error('UNSUPPORTED_IMAGE_TYPE');
  }

  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
    throw new Error('IMAGE_SIZE_INVALID');
  }

  const safeFolder = String(folder).replace(/[^a-zA-Z0-9_-]/g, '') || 'uploads';
  const safeBase = String(fileName || crypto.randomBytes(6).toString('hex'))
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 40) || 'photo';
  const blobPath = `puranakart/${safeFolder}/${Date.now()}-${safeBase}.${ext}`;

  const res = await fetch(`https://blob.vercel-storage.com/${blobPath}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${config.BLOB_READ_WRITE_TOKEN}`,
      'Content-Type': mimeType,
      'x-api-version': '7',
      'x-content-type': mimeType,
    },
    body: buffer,
  });

  if (!res.ok) {
    const errText = await res.text();
    console.error('[Blob] Upload failed:', res.status, errText);
    throw new Error(`BLOB_UPLOAD_FAILED: ${res.status}`);
  }

  const data = await res.json();
  return {
    url: data.url,
    pathname: data.pathname || blobPath,
    contentType: mimeType,
    size: buffer.length,
  };
}

module.exports = { uploadImageToBlob, ALLOWED_MIME, MAX_IMAGE_BYTES };

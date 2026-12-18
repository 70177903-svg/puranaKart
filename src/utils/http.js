const MAX_BODY_BYTES = 6 * 1024 * 1024; // 6 MB (allows compressed base64 scale photos)

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendHtml(res, statusCode, html) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(html);
}

function sendError(res, statusCode, message, details = null) {
  const payload = { ok: false, error: message };
  if (details) payload.details = details;
  sendJson(res, statusCode, payload);
}

function parseJsonBody(req) {
  if (req.body !== undefined) {
    if (Buffer.isBuffer(req.body)) {
      const str = req.body.toString('utf8').trim();
      if (!str) return Promise.resolve({});
      try {
        return Promise.resolve(JSON.parse(str));
      } catch {
        return Promise.reject(new Error('INVALID_JSON'));
      }
    }
    if (typeof req.body === 'string') {
      const str = req.body.trim();
      if (!str) return Promise.resolve({});
      try {
        return Promise.resolve(JSON.parse(str));
      } catch {
        return Promise.reject(new Error('INVALID_JSON'));
      }
    }
    if (typeof req.body === 'object' && req.body !== null) {
      return Promise.resolve(req.body);
    }
  }

  if (req.readableEnded) {
    return Promise.resolve({});
  }

  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

module.exports = {
  MIME_TYPES,
  sendJson,
  sendHtml,
  sendError,
  parseJsonBody,
};

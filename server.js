const http = require('http');
const fs = require('fs');
const path = require('path');
const config = require('./src/config');
const { JsonStore } = require('./src/db/store');
const { createApiHandler } = require('./src/routes/api');
const { MIME_TYPES, sendError } = require('./src/utils/http');

function createServer(options = {}) {
  const dataFile = options.dataFile || config.DATA_FILE;
  const publicDir = options.publicDir || config.PUBLIC_DIR;
  const store = new JsonStore(dataFile);
  const handleApi = createApiHandler(store);

  const server = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;

    // Security headers
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');

    if (pathname.startsWith('/api/')) {
      return handleApi(req, res, parsedUrl);
    }

    // Serve static files from public/
    const safeRelPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const resolved = path.resolve(publicDir, safeRelPath);
    if (!resolved.startsWith(path.resolve(publicDir))) {
      return sendError(res, 403, 'Forbidden');
    }

    let targetFile = resolved;
    if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
      // Fallback to index.html for client-side SPA paths
      if (!path.extname(safeRelPath)) {
        targetFile = path.join(publicDir, 'index.html');
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
    }

    const ext = path.extname(targetFile).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType });
    fs.createReadStream(targetFile).pipe(res);
  });

  return { server, store };
}

if (require.main === module) {
  const { server } = createServer();
  server.listen(config.PORT, config.HOST, () => {
    console.log(`puranaKart full-stack server running at http://${config.HOST}:${config.PORT}`);
    console.log(`Admin demo login -> ${config.ADMIN_EMAIL} / ${config.ADMIN_PASSWORD}`);
  });
}

module.exports = { createServer };

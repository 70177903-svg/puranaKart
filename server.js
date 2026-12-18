const http = require('http');
const fs = require('fs');
const path = require('path');
const config = require('./src/config');
const { createApiHandler } = require('./src/routes/api');
const { MIME_TYPES, sendError } = require('./src/utils/http');

function createRequestHandler(options = {}) {
  const publicDir = options.publicDir || config.PUBLIC_DIR;
  const handleApi = createApiHandler();

  async function requestHandler(req, res) {
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');

    if (pathname.startsWith('/api/')) {
      return handleApi(req, res, parsedUrl);
    }

    const safeRelPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const resolved = path.resolve(publicDir, safeRelPath);
    if (!resolved.startsWith(path.resolve(publicDir))) {
      return sendError(res, 403, 'Forbidden');
    }

    let targetFile = resolved;
    if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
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
    const content = fs.readFileSync(targetFile);
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(content);
  }

  return { requestHandler };
}

function createServer(options = {}) {
  const { requestHandler } = createRequestHandler(options);
  const server = http.createServer(requestHandler);
  return { server };
}

if (require.main === module) {
  const { server } = createServer();
  server.listen(config.PORT, config.HOST, () => {
    console.log(`puranaKart Neon + Vercel server running at http://${config.HOST}:${config.PORT}`);
    console.log(`Demo accounts: admin@puranakart.pk / admin123 | picker1@puranakart.pk / picker123 | demo@puranakart.pk / demo123`);
  });
}

let defaultHandler = null;
function vercelHandler(req, res) {
  if (!defaultHandler) {
    defaultHandler = createRequestHandler().requestHandler;
  }
  return defaultHandler(req, res);
}

vercelHandler.createServer = createServer;
vercelHandler.createRequestHandler = createRequestHandler;

module.exports = vercelHandler;

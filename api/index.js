const { createRequestHandler } = require('../server');

let cachedHandler = null;

module.exports = async (req, res) => {
  if (!cachedHandler) {
    cachedHandler = createRequestHandler().requestHandler;
  }

  // Restore original /api/... path when invoked via Vercel rewrite (?__path=/api/...)
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  if (urlObj.searchParams.has('__path')) {
    const targetPath = urlObj.searchParams.get('__path');
    urlObj.searchParams.delete('__path');
    const qs = urlObj.searchParams.toString();
    req.url = qs ? `${targetPath}?${qs}` : targetPath;
  }

  return cachedHandler(req, res);
};

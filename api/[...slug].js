const { createRequestHandler } = require('../server');

let cachedHandler = null;

module.exports = async (req, res) => {
  if (!cachedHandler) {
    cachedHandler = createRequestHandler().requestHandler;
  }

  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const slugParam = (req.query && (req.query.slug || req.query['...slug'])) || urlObj.searchParams.getAll('slug');

  if (urlObj.pathname.includes('[...slug]') && slugParam && slugParam.length > 0) {
    const parts = Array.isArray(slugParam) ? slugParam : String(slugParam).split('/');
    urlObj.searchParams.delete('slug');
    urlObj.searchParams.delete('...slug');
    const qs = urlObj.searchParams.toString();
    const restoredPath = `/api/${parts.filter(Boolean).join('/')}`;
    req.url = qs ? `${restoredPath}?${qs}` : restoredPath;
  }

  return cachedHandler(req, res);
};

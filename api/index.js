const { createRequestHandler } = require('../server');

let cachedHandler = null;

module.exports = async (req, res) => {
  if (!cachedHandler) {
    cachedHandler = createRequestHandler().requestHandler;
  }
  return cachedHandler(req, res);
};

const { app, ensureReady } = require('../server/src/index');

module.exports = async (req, res) => {
  await ensureReady();
  return app(req, res);
};

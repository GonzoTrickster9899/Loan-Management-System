const { ensureConnected } = require('../config/database');

// Serverless hosts import the app without running server.js, so the first request opens
// the database connection. Later requests reuse it.
const requireDatabase = async (req, res, next) => {
  try {
    await ensureConnected();
  } catch (err) {
    res.err = err; // The request logger writes this with the request id.
    return res.status(503).json({
      status: 'error',
      message: 'The service is temporarily unavailable. Please try again in a few moments.',
    });
  }

  next();
};

module.exports = requireDatabase;

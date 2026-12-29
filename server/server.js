const app = require('./app');
const { env } = require('./config/env');
const { connectDB, disconnectDB } = require('./config/database');
const { logger } = require('./config/logger');

const SHUTDOWN_TIMEOUT_MS = 10 * 1000;

const closeServer = (server) =>
  new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });

const start = async () => {
  await connectDB();

  const server = app.listen(env.PORT, () => {
    logger.info(`[server] Listening on port ${env.PORT} (${env.NODE_ENV})`);
    logger.info(`[server] Health check: http://localhost:${env.PORT}/api/health`);
  });

  let isShuttingDown = false;

  const shutdown = async (signal) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    logger.info(`[server] ${signal} received, shutting down`);

    // A request that never finishes would otherwise keep the process running forever.
    setTimeout(() => {
      logger.error(`[server] Shutdown took longer than ${SHUTDOWN_TIMEOUT_MS / 1000} seconds, exiting`);
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS).unref();

    try {
      // Close the server first, so requests in progress can still use the database.
      await closeServer(server);
      await disconnectDB();
      logger.info('[server] Shutdown complete');
      process.exit(0);
    } catch (err) {
      logger.error({ err }, '[server] Shutdown failed');
      process.exit(1);
    }
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

// Handle unhandled rejections
process.on('unhandledRejection', (err) => {
  logger.fatal({ err }, '[server] Unhandled rejection');
  process.exit(1);
});

// Vercel imports this file and calls the exported app for each request, so connect and
// listen only when Node runs this file directly.
if (require.main === module) {
  start().catch((err) => {
    logger.fatal({ err }, '[server] Failed to start');
    process.exit(1);
  });
}

module.exports = app;

const mongoose = require('mongoose');
const { env } = require('./env');
const { logger } = require('./logger');

const { connected } = mongoose.ConnectionStates;

// Shared by every request in this process. On serverless, a warm instance reuses it.
let connectionPromise = null;

mongoose.connection.on('error', (err) => {
  logger.error({ err }, '[db] Connection error');
});

mongoose.connection.on('disconnected', () => {
  logger.warn('[db] Disconnected');
});

mongoose.connection.on('reconnected', () => {
  logger.info('[db] Reconnected');
});

// Mongoose emits 'close' only when the connection is closed on purpose, never when the
// network drops. The driver reconnects by itself after a drop, so keep the promise then.
mongoose.connection.on('close', () => {
  connectionPromise = null;
});

const openConnection = () =>
  mongoose
    .connect(env.MONGODB_URI, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
    })
    .then(({ connection }) => {
      logger.info(`[db] Connected to ${connection.host}`);
      return connection;
    })
    .catch((err) => {
      // Forget the failed attempt so the next call tries again.
      connectionPromise = null;
      throw err;
    });

const connectDB = () => {
  if (!connectionPromise) {
    // The connection may already be open, for example when the test setup opened it.
    connectionPromise =
      mongoose.connection.readyState === connected ? Promise.resolve(mongoose.connection) : openConnection();
  }

  return connectionPromise;
};

// Resolves when the database can be reached, and rejects when it cannot.
const ensureConnected = async () => {
  const connection = await connectDB();
  if (connection.readyState === connected) return;

  // Mongoose also reports "disconnected" after 20 seconds without a heartbeat, which is
  // normal when a serverless instance resumes after being frozen. Ask the driver instead:
  // it reconnects by itself, and waits up to serverSelectionTimeoutMS to do so. Calling
  // mongoose.connect() here would open a second client and leak the first.
  await connection.getClient().db().command({ ping: 1 });
};

const disconnectDB = () => mongoose.disconnect();

module.exports = { connectDB, ensureConnected, disconnectDB };

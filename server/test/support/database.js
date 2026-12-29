const mongoose = require('mongoose');
const { startReplicaSet } = require('./replicaSet');

let replicaSet = null;

// Tests that run the API in another process connect to the same database with this.
const getDatabaseUri = () => replicaSet.getUri('loanvault_test');

const connect = () => mongoose.connect(getDatabaseUri());

const waitForIndexes = async (model) => {
  try {
    await model.init();
  } catch (err) {
    // BUG-22: some indexes are declared twice, so init() builds all of them and then
    // fails. Remove this check when BUG-22 is fixed.
    if (err.codeName !== 'IndexKeySpecsConflict') throw err;
  }
};

const startDatabase = async () => {
  require('../../app'); // Registers every model, so their indexes are built below.
  replicaSet = await startReplicaSet();
  await connect();

  // Unique indexes build in the background. Wait for them, so no test runs without them.
  await Promise.all(Object.values(mongoose.models).map(waitForIndexes));
};

const clearDatabase = async () => {
  // A test may disconnect on purpose. Reconnect, so that it cannot affect the next test.
  if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected) {
    await mongoose.disconnect();
    await connect();
  }

  const collections = Object.values(mongoose.connection.collections);
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
};

const stopDatabase = async () => {
  await mongoose.disconnect();
  await replicaSet?.stop();
};

module.exports = { startDatabase, getDatabaseUri, clearDatabase, stopDatabase };

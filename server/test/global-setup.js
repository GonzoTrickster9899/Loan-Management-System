// Vitest runs this once, before the test files start in parallel. It downloads MongoDB if
// it is not cached yet. When several test processes download it at the same time, the
// download's lock file fails with "Cannot unlock file ... not locked by this process".
const { MongoBinary } = require('mongodb-memory-server-core');
const { MONGODB_VERSION } = require('./support/replicaSet');

// Vitest reads module.exports as the default export, which must be the setup function.
module.exports = async () => {
  await MongoBinary.getPath({ version: MONGODB_VERSION });
};

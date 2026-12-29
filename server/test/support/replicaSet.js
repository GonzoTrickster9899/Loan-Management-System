const { MongoMemoryReplSet } = require('mongodb-memory-server-core');

// Keep this on the same release as the mongo:7 image in docker-compose.yml.
const MONGODB_VERSION = '7.0.48';

// MongoDB preallocates three 100 MB journal files. Test databases hold little data, so
// small, unallocated journal files keep each one at a few MB on disk.
const SMALL_JOURNAL = ['--wiredTigerEngineConfigString', 'log=(prealloc=false,file_max=10MB)'];

// Transactions need a replica set. One member is enough for tests. The first run
// downloads MongoDB and caches it in the user's home folder.
// `dbPath` is optional. Without it, the data goes to a new temporary folder.
const startReplicaSet = ({ dbPath } = {}) =>
  MongoMemoryReplSet.create({
    binary: { version: MONGODB_VERSION },
    replSet: { count: 1, storageEngine: 'wiredTiger', args: SMALL_JOURNAL },
    ...(dbPath && { instanceOpts: [{ dbPath }] }),
  });

module.exports = { MONGODB_VERSION, startReplicaSet };

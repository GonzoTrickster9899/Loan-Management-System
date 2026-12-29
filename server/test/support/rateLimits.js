const { generalLimiter, authLimiter } = require('../../middleware/rateLimiters');

// Supertest connects from this machine. Node reports its address in one of these forms.
const LOCAL_ADDRESSES = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];

const resetRateLimits = () =>
  Promise.all([generalLimiter, authLimiter].flatMap((limiter) => LOCAL_ADDRESSES.map((ip) => limiter.resetKey(ip))));

module.exports = { resetRateLimits };

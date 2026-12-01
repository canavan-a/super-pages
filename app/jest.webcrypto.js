// lib0 (under yjs) takes its React Native build under Jest, which wants
// isomorphic-webcrypto; Node's own Web Crypto stands in for it.
const {webcrypto} = require('node:crypto');

module.exports = {
  ensureSecure: () => {},
  subtle: webcrypto.subtle,
  getRandomValues: a => webcrypto.getRandomValues(a),
};

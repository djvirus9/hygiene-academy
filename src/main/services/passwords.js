'use strict';
const crypto = require('node:crypto');

// scrypt with a per-secret salt. Format: scrypt$N$r$p$saltHex$hashHex
const N = 16384, R = 8, P = 1, LEN = 32;

function hash(secret) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(secret, salt, LEN, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString('hex')}$${h.toString('hex')}`;
}

function verify(secret, stored) {
  if (typeof stored !== 'string') return false;
  const [scheme, n, r, p, saltHex, hashHex] = stored.split('$');
  if (scheme !== 'scrypt') return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(secret, Buffer.from(saltHex, 'hex'), expected.length, { N: +n, r: +r, p: +p });
  return crypto.timingSafeEqual(expected, actual);
}

module.exports = { hash, verify };

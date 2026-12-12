import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveTrustProxy } from './trustProxy';

test('defaults to 1 hop when TRUST_PROXY is unset or blank', () => {
  assert.equal(resolveTrustProxy(undefined), 1);
  assert.equal(resolveTrustProxy(''), 1);
  assert.equal(resolveTrustProxy('   '), 1);
});

test('maps explicit false, 0, and non-positive integers to false', () => {
  assert.equal(resolveTrustProxy('false'), false);
  assert.equal(resolveTrustProxy('FALSE'), false);
  assert.equal(resolveTrustProxy('0'), false);
  assert.equal(resolveTrustProxy('-1'), false);
});

test('maps true safely to 1 hop instead of permissive boolean true', () => {
  assert.equal(resolveTrustProxy('true'), 1);
  assert.equal(resolveTrustProxy('TRUE'), 1);
});

test('accepts positive hop counts and named subnet strings', () => {
  assert.equal(resolveTrustProxy('1'), 1);
  assert.equal(resolveTrustProxy('2'), 2);
  assert.equal(resolveTrustProxy('loopback'), 'loopback');
  assert.equal(resolveTrustProxy(' 127.0.0.1 '), '127.0.0.1');
});

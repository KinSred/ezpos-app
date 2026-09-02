import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPin,
  legacyHashPin,
  createSecurePinRecord,
  verifyAndMigrateUserPin,
  checkUserLockout,
  calculateLockoutDuration,
  getFailedLoginUpdate,
  getSuccessfulLoginUpdate,
  getAdminUnlockUpdate,
  CURRENT_PIN_HASH_VERSION
} from '../src/utils/security.js';

test('legacyHashPin generates deterministic unsalted SHA-256', async () => {
  const hash1 = await legacyHashPin('1234');
  const hash2 = await legacyHashPin('1234');
  assert.equal(hash1, hash2);
  assert.match(hash1, /^[0-9a-f]{64}$/);
});

test('hashPin generates salted SHA-256 with GLOBAL_SALT', async () => {
  const legacy = await legacyHashPin('1234');
  const salted = await hashPin('1234');
  assert.notEqual(legacy, salted);
  assert.match(salted, /^[0-9a-f]{64}$/);
});

test('createSecurePinRecord creates PBKDF2 record with random salt and version 3', async () => {
  const record1 = await createSecurePinRecord('1234');
  const record2 = await createSecurePinRecord('1234');

  assert.equal(record1.pinHashVersion, CURRENT_PIN_HASH_VERSION);
  assert.equal(record1.pinAlgorithm, 'PBKDF2-HMAC-SHA-256');
  assert.equal(record1.pinIterations, 100000);
  assert.match(record1.pinHash, /^[0-9a-f]{64}$/);
  assert.match(record1.pinSalt, /^[0-9a-f]{32}$/);

  // Salts must be unique per creation
  assert.notEqual(record1.pinSalt, record2.pinSalt);
  assert.notEqual(record1.pinHash, record2.pinHash);
});

test('verifyAndMigrateUserPin verifies modern PBKDF2 PIN correctly', async () => {
  const record = await createSecurePinRecord('5678');
  const user = {
    id: 1,
    username: 'cashier',
    ...record
  };

  const validResult = await verifyAndMigrateUserPin(user, '5678');
  assert.equal(validResult.isValid, true);
  assert.equal(validResult.needsMigration, false);

  const invalidResult = await verifyAndMigrateUserPin(user, '0000');
  assert.equal(invalidResult.isValid, false);
  assert.equal(invalidResult.needsMigration, false);
});

test('verifyAndMigrateUserPin detects legacy v2 hash and triggers migration', async () => {
  const v2Hash = await hashPin('9999');
  const user = {
    id: 2,
    username: 'admin',
    pinHash: v2Hash
  };

  const result = await verifyAndMigrateUserPin(user, '9999');
  assert.equal(result.isValid, true);
  assert.equal(result.needsMigration, true);
  assert.ok(result.newRecord);
  assert.equal(result.newRecord.pinHashVersion, CURRENT_PIN_HASH_VERSION);
  assert.match(result.newRecord.pinSalt, /^[0-9a-f]{32}$/);
});

test('verifyAndMigrateUserPin detects legacy v1 hash and triggers migration', async () => {
  const v1Hash = await legacyHashPin('1111');
  const user = {
    id: 3,
    username: 'staff',
    pinHash: v1Hash
  };

  const result = await verifyAndMigrateUserPin(user, '1111');
  assert.equal(result.isValid, true);
  assert.equal(result.needsMigration, true);
  assert.ok(result.newRecord);
});

test('brute-force lockout progression and cooldown calculation', () => {
  assert.equal(calculateLockoutDuration(1), 0);
  assert.equal(calculateLockoutDuration(4), 0);
  assert.equal(calculateLockoutDuration(5), 30_000); // 30s
  assert.equal(calculateLockoutDuration(6), 60_000); // 60s
  assert.equal(calculateLockoutDuration(7), 120_000); // 120s
  assert.equal(calculateLockoutDuration(8), 300_000); // 300s (max)
  assert.equal(calculateLockoutDuration(20), 300_000);
});

test('checkUserLockout reports locked state and remaining seconds accurately', () => {
  const unlockedUser = { failedLoginAttempts: 2, lockedUntil: null };
  assert.equal(checkUserLockout(unlockedUser).isLocked, false);

  const futureTime = Date.now() + 25_000;
  const lockedUser = { failedLoginAttempts: 5, lockedUntil: futureTime };
  const status = checkUserLockout(lockedUser);
  assert.equal(status.isLocked, true);
  assert.ok(status.remainingSeconds >= 24 && status.remainingSeconds <= 26);

  const pastLockedUser = { failedLoginAttempts: 5, lockedUntil: Date.now() - 1000 };
  assert.equal(checkUserLockout(pastLockedUser).isLocked, false);
});

test('getFailedLoginUpdate increments attempts and sets lockedUntil on 5th attempt', () => {
  const user4 = { failedLoginAttempts: 4 };
  const update = getFailedLoginUpdate(user4);
  assert.equal(update.failedLoginAttempts, 5);
  assert.ok(update.lockedUntil > Date.now());
});

test('getSuccessfulLoginUpdate and getAdminUnlockUpdate reset lockout state', () => {
  const successReset = getSuccessfulLoginUpdate();
  assert.equal(successReset.failedLoginAttempts, 0);
  assert.equal(successReset.lockedUntil, null);

  const adminReset = getAdminUnlockUpdate();
  assert.equal(adminReset.failedLoginAttempts, 0);
  assert.equal(adminReset.lockedUntil, null);
});

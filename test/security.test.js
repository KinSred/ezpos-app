import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPin,
  legacyHashPin,
  createSecurePinRecord,
  verifyAndMigrateUserPin,
  derivePinPbkdf2,
  checkUserLockout,
  calculateLockoutDuration,
  getFailedLoginUpdate,
  getSuccessfulLoginUpdate,
  getAdminUnlockUpdate,
  validatePinPolicy,
  CURRENT_PIN_HASH_VERSION,
  CURRENT_PBKDF2_ITERATIONS
} from '../src/utils/security.js';

// Hardcoded historical known vectors (independent from generator functions)
const KNOWN_VECTORS = {
  v1_1234: '03ac674216f3e15c761ee1a5e255f067953623c8b388b4459e13f978d7c846f4',
  v2_1234_commit_2181abc: '947c51a036e7d622b52f56dbc1431b88b4f646b803ae0ed34a44e678804007d5',
  v2_1234_fallback_2024: 'dd56ba86a941fc30a4867b83436b8a845415bede5eafeec29d6a289baaf4073e',
  v1_0000: '9af15b336e6a9619928537df30b2e6a2376569fcf9d7e773eccede65606529a0',
  v2_0000_commit_2181abc: 'edf9988ad229e892e05a3c3aac8c3f7fe2be6fe9de24b5a604f81811dd0e8a69',
  v2_0000_fallback_2024: '177ac1a37f28c1d0116acfcb0677adf257b6e8a773ec3c66917f4bde6189eec4'
};

test('legacyHashPin generates deterministic unsalted SHA-256 matching hardcoded fixture', async () => {
  const hash1 = await legacyHashPin('1234');
  assert.equal(hash1, KNOWN_VECTORS.v1_1234);

  const hashDefault = await legacyHashPin('0000');
  assert.equal(hashDefault, KNOWN_VECTORS.v1_0000);
});

test('hashPin generates salted SHA-256 matching historical commit 2181abc fixture', async () => {
  const hash1 = await hashPin('1234');
  assert.equal(hash1, KNOWN_VECTORS.v2_1234_commit_2181abc);

  const hashDefault = await hashPin('0000');
  assert.equal(hashDefault, KNOWN_VECTORS.v2_0000_commit_2181abc);
});

test('verifyAndMigrateUserPin verifies and migrates hardcoded historical v1 fixture', async () => {
  const user = { id: 10, username: 'v1_user', pinHash: KNOWN_VECTORS.v1_1234 };

  // Correct PIN
  const result = await verifyAndMigrateUserPin(user, '1234');
  assert.equal(result.isValid, true);
  assert.equal(result.needsMigration, true);
  assert.ok(result.newRecord);
  assert.equal(result.newRecord.pinHashVersion, CURRENT_PIN_HASH_VERSION);
  assert.equal(result.newRecord.pinIterations, CURRENT_PBKDF2_ITERATIONS);

  // Wrong PIN must fail and NOT migrate
  const wrongResult = await verifyAndMigrateUserPin(user, '9999');
  assert.equal(wrongResult.isValid, false);
  assert.equal(wrongResult.needsMigration, false);
});

test('verifyAndMigrateUserPin verifies and migrates hardcoded commit 2181abc fixture', async () => {
  const user = { id: 20, username: 'v2_user', pinHash: KNOWN_VECTORS.v2_1234_commit_2181abc };

  const result = await verifyAndMigrateUserPin(user, '1234');
  assert.equal(result.isValid, true);
  assert.equal(result.needsMigration, true);
  assert.ok(result.newRecord);
  assert.equal(result.newRecord.pinHashVersion, CURRENT_PIN_HASH_VERSION);
  assert.equal(result.newRecord.pinIterations, CURRENT_PBKDF2_ITERATIONS);

  const wrongResult = await verifyAndMigrateUserPin(user, '0000');
  assert.equal(wrongResult.isValid, false);
  assert.equal(wrongResult.needsMigration, false);
});

test('verifyAndMigrateUserPin verifies and migrates hardcoded 2024 fallback fixture', async () => {
  const user = { id: 30, username: 'v2_fallback_user', pinHash: KNOWN_VECTORS.v2_1234_fallback_2024 };

  const result = await verifyAndMigrateUserPin(user, '1234');
  assert.equal(result.isValid, true);
  assert.equal(result.needsMigration, true);
  assert.ok(result.newRecord);

  const wrongResult = await verifyAndMigrateUserPin(user, '5555');
  assert.equal(wrongResult.isValid, false);
  assert.equal(wrongResult.needsMigration, false);
});

test('createSecurePinRecord creates PBKDF2 record with random salt, version 3, and 600,000 iterations', async () => {
  const record1 = await createSecurePinRecord('1234');
  const record2 = await createSecurePinRecord('1234');

  assert.equal(record1.pinHashVersion, CURRENT_PIN_HASH_VERSION);
  assert.equal(record1.pinAlgorithm, 'PBKDF2-HMAC-SHA-256');
  assert.equal(record1.pinIterations, CURRENT_PBKDF2_ITERATIONS);
  assert.match(record1.pinHash, /^[0-9a-f]{64}$/);
  assert.match(record1.pinSalt, /^[0-9a-f]{32}$/);

  // Salts must be unique per creation
  assert.notEqual(record1.pinSalt, record2.pinSalt);
  assert.notEqual(record1.pinHash, record2.pinHash);
});

test('verifyAndMigrateUserPin verifies modern PBKDF2 PIN correctly without migration', async () => {
  const record = await createSecurePinRecord('5678', CURRENT_PBKDF2_ITERATIONS);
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

test('verifyAndMigrateUserPin opportunistically upgrades older v3 100k records to 600k iterations', async () => {
  const oldSalt = '0123456789abcdef0123456789abcdef';
  const oldHash = await derivePinPbkdf2('1234', oldSalt, 100000);
  const olderUser = {
    id: 5,
    username: 'admin',
    pinHash: oldHash,
    pinSalt: oldSalt,
    pinIterations: 100000,
    pinHashVersion: 3
  };

  // Login with correct PIN verifies against 100k, then marks for opportunistic rehash to 600k
  const result = await verifyAndMigrateUserPin(olderUser, '1234');
  assert.equal(result.isValid, true);
  assert.equal(result.needsMigration, true);
  assert.ok(result.newRecord);
  assert.equal(result.newRecord.pinIterations, CURRENT_PBKDF2_ITERATIONS);
  assert.equal(result.newRecord.pinHashVersion, 3);
  assert.notEqual(result.newRecord.pinSalt, oldSalt);
});

test('validatePinPolicy enforces 6 digits for Admin/Manager and 4-6 digits for staff', () => {
  // Admin / Manager must be 6 digits
  assert.equal(validatePinPolicy('123456', 'admin').valid, true);
  assert.equal(validatePinPolicy('987654', 'manager').valid, true);
  assert.equal(validatePinPolicy('1234', 'admin').valid, false);
  assert.equal(validatePinPolicy('12345', 'admin').valid, false);
  assert.equal(validatePinPolicy('1234567', 'admin').valid, false);

  // Cashier / Staff allows 4 to 6 digits
  assert.equal(validatePinPolicy('1234', 'cashier').valid, true);
  assert.equal(validatePinPolicy('12345', 'cashier').valid, true);
  assert.equal(validatePinPolicy('123456', 'cashier').valid, true);
  assert.equal(validatePinPolicy('123', 'cashier').valid, false);
  assert.equal(validatePinPolicy('1234567', 'cashier').valid, false);

  // Default '0000' is universally rejected
  assert.equal(validatePinPolicy('0000', 'cashier').valid, false);
  assert.equal(validatePinPolicy('0000', 'admin').valid, false);

  // Non-digits are rejected
  assert.equal(validatePinPolicy('123a', 'cashier').valid, false);
  assert.equal(validatePinPolicy('abcd', 'cashier').valid, false);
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

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBackupChecksum,
  createCloudSafeBackup,
  containsSensitiveField,
  restoreBackupData
} from '../src/utils/backup.js';

test('computeBackupChecksum produces deterministic SHA-256 for tables object', async () => {
  const tables = {
    products: [{ id: 1, name: 'Sữa tươi', price: 15000 }],
    orders: []
  };

  const hash1 = await computeBackupChecksum(tables);
  const hash2 = await computeBackupChecksum(tables);

  assert.equal(hash1, hash2);
  assert.match(hash1, /^[0-9a-f]{64}$/);

  const hashDiff = await computeBackupChecksum({ products: [{ id: 1, name: 'Sữa chua', price: 15000 }] });
  assert.notEqual(hash1, hashDiff);
});

test('containsSensitiveField detects credentials, API keys, and PINs recursively', () => {
  assert.equal(containsSensitiveField({ apiKey: '123' }), true);
  assert.equal(containsSensitiveField({ password: 'secret' }), true);
  assert.equal(containsSensitiveField({ pin: '0000' }), true);
  assert.equal(containsSensitiveField({ pinHash: 'abc' }), true);
  assert.equal(containsSensitiveField({ sepayApiKey: 'key' }), true);
  assert.equal(containsSensitiveField({ nested: { token: 'xyz' } }), true);
  assert.equal(containsSensitiveField([{ safe: 1 }, { secretKey: 2 }]), true);

  // Safe records
  assert.equal(containsSensitiveField({ name: 'Sữa bò', price: 10000 }), false);
  assert.equal(containsSensitiveField({ phone: '0901234567', points: 10 }), false);
});

test('createCloudSafeBackup strips sensitive identity tables and credentials', () => {
  const fullBackup = {
    format: 'ezpos-backup',
    version: 3,
    databaseVersion: 11,
    backupTime: Date.now(),
    tables: {
      products: [{ id: 1, name: 'Bánh mì', price: 10000 }],
      customers: [{ phone: '0901111222', name: 'Nguyễn Văn A', debt: 0 }],
      orders: [{ id: 1001, total: 20000, userId: 2, shiftId: 5, items: [] }],
      users: [{ id: 2, username: 'cashier', pinHash: 'a'.repeat(64) }],
      shifts: [{ id: 5, userId: 2, status: 'active' }],
      attendance: [{ id: 1, userId: 2 }],
      settings: [{ key: 'sepayApiKey', value: 'secret' }]
    }
  };

  const cloudSafe = createCloudSafeBackup(fullBackup);

  assert.equal(cloudSafe.cloudSanitization.sanitized, true);
  assert.ok(!('users' in cloudSafe.tables));
  assert.ok(!('shifts' in cloudSafe.tables));
  assert.ok(!('attendance' in cloudSafe.tables));
  assert.ok(!('settings' in cloudSafe.tables));

  // Orders are kept, but staff IDs are stripped to prevent attaching records to wrong IDs
  assert.ok('orders' in cloudSafe.tables);
  assert.equal(cloudSafe.tables.orders[0].id, 1001);
  assert.equal(cloudSafe.tables.orders[0].userId, undefined);
  assert.equal(cloudSafe.tables.orders[0].shiftId, undefined);
});

test('restoreBackupData rejects malformed backup object', async () => {
  await assert.rejects(
    async () => restoreBackupData(null),
    /Dữ liệu sao lưu phải là một đối tượng JSON hợp lệ/
  );

  await assert.rejects(
    async () => restoreBackupData('invalid string'),
    /Dữ liệu sao lưu phải là một đối tượng JSON hợp lệ/
  );

  await assert.rejects(
    async () => restoreBackupData({ format: 'invalid', version: 99 }),
    /chưa được hỗ trợ/
  );
});

test('restoreBackupData rejects backup without active admin user', async () => {
  const invalidBackup = {
    format: 'ezpos-backup',
    version: 3,
    databaseVersion: 1,
    backupTime: Date.now(),
    tables: {
      users: [
        { id: 1, username: 'cashier1', role: 'cashier', pinHash: 'a'.repeat(64), isActive: true }
      ]
    }
  };

  await assert.rejects(
    async () => restoreBackupData(invalidBackup),
    /không có tài khoản Admin đang hoạt động/
  );
});

test('restoreBackupData rejects users with invalid or non-hex pinHash', async () => {
  const invalidPinBackup = {
    format: 'ezpos-backup',
    version: 3,
    databaseVersion: 1,
    backupTime: Date.now(),
    tables: {
      users: [
        { id: 1, username: 'admin', role: 'admin', pinHash: 'plain1234', isActive: true }
      ]
    }
  };

  await assert.rejects(
    async () => restoreBackupData(invalidPinBackup),
    /mã PIN không hợp lệ/
  );
});

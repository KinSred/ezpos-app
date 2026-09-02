import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../src/db.js';
import {
  computeBackupChecksum,
  createCloudSafeBackup,
  containsSensitiveField,
  restoreBackupData,
  canonicalJsonStringify
} from '../src/utils/backup.js';

test('canonicalJsonStringify produces deterministic output regardless of key insertion order', () => {
  const obj1 = { b: 2, a: 1, c: { z: 26, y: 25 } };
  const obj2 = { a: 1, c: { y: 25, z: 26 }, b: 2 };

  assert.equal(canonicalJsonStringify(obj1), canonicalJsonStringify(obj2));
});

test('computeBackupChecksum produces deterministic SHA-256 invariant to object key order', async () => {
  const tables1 = {
    products: [{ id: 1, name: 'Sữa tươi', price: 15000 }],
    orders: []
  };

  const tables2 = {
    orders: [],
    products: [{ price: 15000, name: 'Sữa tươi', id: 1 }]
  };

  const hash1 = await computeBackupChecksum(tables1);
  const hash2 = await computeBackupChecksum(tables2);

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

test('createCloudSafeBackup strips sensitive identity tables, printers, and credentials', () => {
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
      settings: [{ key: 'sepayApiKey', value: 'secret' }],
      printers: [{ id: 1, name: 'Bếp LAN', ip: '192.168.1.200' }],
      printJobs: [{ id: 10, printerId: 1, status: 'completed' }]
    }
  };

  const cloudSafe = createCloudSafeBackup(fullBackup);

  assert.equal(cloudSafe.cloudSanitization.sanitized, true);
  assert.ok(!('users' in cloudSafe.tables));
  assert.ok(!('shifts' in cloudSafe.tables));
  assert.ok(!('attendance' in cloudSafe.tables));
  assert.ok(!('settings' in cloudSafe.tables));
  assert.ok(!('printers' in cloudSafe.tables));
  assert.ok(!('printJobs' in cloudSafe.tables));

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

test('restoreBackupData rejects backup if checksum does not match payload', async () => {
  const corruptedBackup = {
    format: 'ezpos-backup',
    version: 3,
    databaseVersion: 1,
    backupTime: Date.now(),
    checksum: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef', // Tampered / corrupt
    tables: {
      products: [{ id: 1, name: 'Test Product', price: 10000 }],
      users: [
        { id: 1, username: 'admin', role: 'admin', pinHash: 'a'.repeat(64), isActive: true }
      ]
    }
  };

  await assert.rejects(
    async () => restoreBackupData(corruptedBackup),
    /checksum mismatch/i
  );
});

test('production restoreBackupData rolls back completely upon mid-restore failure injection in real Dexie transaction', async () => {
  await db.open();

  // 1. Establish Initial Database State A in real Dexie IndexedDB
  await db.products.clear();
  await db.products.add({ id: 101, name: 'Sản phẩm gốc', price: 20000 });

  await db.customers.clear();
  await db.customers.add({ phone: '0901234567', name: 'Khách hàng cũ', debt: 100000, points: 50 });

  await db.users.clear();
  await db.users.add({ id: 1, username: 'admin', role: 'admin', pinHash: 'a'.repeat(64), isActive: true });

  await db.orders.clear();
  await db.orders.add({ id: 501, total: 50000, items: [] });

  // 2. Build target Backup B
  const validBackupTables = Object.fromEntries(db.tables.map(t => [t.name, []]));
  validBackupTables.products = [{ id: 202, name: 'Sản phẩm mới từ backup', price: 99000 }];
  validBackupTables.customers = [{ phone: '0999888777', name: 'Khách hàng mới', debt: 0, points: 0 }];
  validBackupTables.users = [{ id: 1, username: 'admin', role: 'admin', pinHash: 'b'.repeat(64), isActive: true }];
  validBackupTables.orders = [{ id: 602, total: 99000, items: [] }];

  const validBackupB = {
    format: 'ezpos-backup',
    version: 3,
    databaseVersion: db.verno,
    backupTime: Date.now(),
    tables: validBackupTables
  };
  validBackupB.checksum = await computeBackupChecksum(validBackupB.tables);

  // 3. Inject mid-restore IO failure on customers table bulkPut
  const targetTable = db.tables.find(t => t.name === 'customers');
  const originalBulkPut = targetTable.bulkPut;
  targetTable.bulkPut = async () => {
    throw new Error('INJECTED_DISK_CORRUPTION_ERROR');
  };

  // 4. Call PRODUCTION restoreBackupData
  await assert.rejects(
    async () => restoreBackupData(validBackupB),
    /INJECTED_DISK_CORRUPTION_ERROR/
  );

  // 5. Restore un-mocked method
  targetTable.bulkPut = originalBulkPut;

  // 6. Invariant verification: Real Dexie transaction MUST have aborted, leaving DB 100% in State A
  const productsAfter = await db.products.toArray();
  const customersAfter = await db.customers.toArray();
  const usersAfter = await db.users.toArray();
  const ordersAfter = await db.orders.toArray();

  assert.equal(productsAfter.length, 1);
  assert.equal(productsAfter[0].id, 101);
  assert.equal(productsAfter[0].name, 'Sản phẩm gốc');

  assert.equal(customersAfter.length, 1);
  assert.equal(customersAfter[0].phone, '0901234567');
  assert.equal(customersAfter[0].name, 'Khách hàng cũ');

  assert.equal(usersAfter.length, 1);
  assert.equal(usersAfter[0].pinHash, 'a'.repeat(64));

  assert.equal(ordersAfter.length, 1);
  assert.equal(ordersAfter[0].id, 501);

  // 7. Full successful restore without failure moves DB to State B
  await restoreBackupData(validBackupB);
  const productsSuccess = await db.products.toArray();
  const customersSuccess = await db.customers.toArray();
  const ordersSuccess = await db.orders.toArray();

  assert.equal(productsSuccess[0].id, 202);
  assert.equal(productsSuccess[0].name, 'Sản phẩm mới từ backup');
  assert.equal(customersSuccess[0].phone, '0999888777');
  assert.equal(ordersSuccess[0].id, 602);
});

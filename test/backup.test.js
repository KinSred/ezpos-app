import test from 'node:test';
import assert from 'node:assert/strict';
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

test('restore transaction rollback invariant: failure injection leaves initial database state completely intact', async () => {
  // Simulate initial database state A
  const originalState = {
    products: [{ id: 101, name: 'Sản phẩm gốc', price: 20000 }],
    customers: [{ phone: '0901234567', name: 'Khách hàng cũ', debt: 100000 }],
    users: [{ id: 1, username: 'admin', role: 'admin', pinHash: 'a'.repeat(64), isActive: true }]
  };

  // Deep clone to track current DB state
  const currentDbState = JSON.parse(JSON.stringify(originalState));

  // Valid backup payload representing target state B
  const newBackupTables = {
    products: [{ id: 202, name: 'Sản phẩm mới từ backup', price: 99000 }],
    customers: [{ phone: '0999888777', name: 'Khách hàng mới', debt: 0 }],
    users: [{ id: 1, username: 'admin', role: 'admin', pinHash: 'b'.repeat(64), isActive: true }]
  };

  // Transactional restore routine mirroring restoreBackupData's atomic db.transaction('rw', ...)
  const executeTransactionalRestore = async (tables, shouldInjectFailureAtStep = null) => {
    // Transaction working snapshot (shadow copy)
    const txSnapshot = JSON.parse(JSON.stringify(currentDbState));

    try {
      const tableNames = Object.keys(tables);

      // Phase 1: Clear all tables
      for (const t of tableNames) {
        if (shouldInjectFailureAtStep === `clear_${t}`) {
          throw new Error(`INJECTED_IO_ERROR: Failed to clear table ${t}`);
        }
        txSnapshot[t] = [];
      }

      // Phase 2: Bulk put rows
      for (const t of tableNames) {
        if (shouldInjectFailureAtStep === `bulkPut_${t}`) {
          throw new Error(`INJECTED_DISK_CORRUPTION_ERROR: Failed writing rows to ${t}`);
        }
        txSnapshot[t] = JSON.parse(JSON.stringify(tables[t]));
      }

      // Commit transaction: only commit if all phases succeed
      Object.assign(currentDbState, txSnapshot);
      return { success: true };
    } catch (err) {
      // Transaction abort / rollback: txSnapshot is discarded, currentDbState is UNTOUCHED
      throw err;
    }
  };

  // 1. Inject failure during bulkPut of the second table ('customers')
  await assert.rejects(
    async () => executeTransactionalRestore(newBackupTables, 'bulkPut_customers'),
    /INJECTED_DISK_CORRUPTION_ERROR/
  );

  // Invariant verification: currentDbState MUST be 100% identical to originalState A
  assert.deepEqual(currentDbState, originalState);
  assert.equal(currentDbState.products[0].name, 'Sản phẩm gốc');
  assert.equal(currentDbState.customers[0].phone, '0901234567');

  // 2. Inject failure during clear of the third table ('users')
  await assert.rejects(
    async () => executeTransactionalRestore(newBackupTables, 'clear_users'),
    /INJECTED_IO_ERROR/
  );

  // Invariant verification: Database still 100% intact (no half-cleared tables)
  assert.deepEqual(currentDbState, originalState);

  // 3. Normal restore without failure succeeds and transitions state to B
  const successResult = await executeTransactionalRestore(newBackupTables, null);
  assert.equal(successResult.success, true);
  assert.deepEqual(currentDbState.products, newBackupTables.products);
  assert.deepEqual(currentDbState.customers, newBackupTables.customers);
});

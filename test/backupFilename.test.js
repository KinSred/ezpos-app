import test from 'node:test';
import assert from 'node:assert/strict';
import { backupFilename } from '../src/utils/backupFilename.js';

test('backup names follow the local calendar across midnight', () => {
  const midnight = new Date(2026, 0, 1).getTime();
  assert.equal(backupFilename(midnight - 1000), 'pos_pro_backup_2025-12-31_23-59-59.json');
  assert.equal(backupFilename(midnight), 'pos_pro_backup_2026-01-01_00-00-00.json');
  assert.equal(backupFilename(midnight + 1000), 'pos_pro_backup_2026-01-01_00-00-01.json');
});

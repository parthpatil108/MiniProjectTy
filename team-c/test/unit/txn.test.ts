import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LockManager } from '../../src/concurrency/lockManager';
import { StorageManager } from '../../src/storage/storageManager';
import { TransactionManager } from '../../src/txn/transactionManager';

describe('TransactionManager & Strict 2PL', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teamc-txn-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test('rolls back all staged changes on error without mutating tables or indexes', async () => {
    const sm = new StorageManager(tmpDir);
    sm.initialize();
    const lm = new LockManager();
    const tm = new TransactionManager(sm, lm);

    await expect(
      tm.run(async (txn) => {
        await txn.insert('students', { student_id: 'S-FAIL', name: 'Fail', cgpa: 8.0 }, 'S-FAIL');
        throw new Error('forced failure');
      }),
    ).rejects.toThrow('forced failure');

    expect(sm.getById('students', 'S-FAIL')).toBeNull();
    expect(sm.wal.readAllRecords().some((r) => r.op === 'ABORT')).toBe(true);
  });
});

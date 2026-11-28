import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { StorageManager } from '../../src/storage/storageManager';

describe('WAL Recovery', () => {
  test('replays committed transactions after checkpoint and ignores uncommitted transactions', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teamc-wal-'));
    try {
      const sm1 = new StorageManager(tmpDir);
      sm1.initialize();

      const recCommitted = {
        _id: 'S-OK',
        _version: 1,
        _createdAt: new Date().toISOString(),
        _updatedAt: new Date().toISOString(),
        student_id: 'S-OK',
        name: 'Committed',
        cgpa: 9.0,
      };
      sm1.wal.appendChange('t1', 'INSERT', 'students', 'S-OK', null, recCommitted);
      sm1.wal.appendCommit('t1');

      const recUncommitted = {
        ...recCommitted,
        _id: 'S-CRASH',
        student_id: 'S-CRASH',
        name: 'Crashed',
      };
      sm1.wal.appendChange('t2', 'INSERT', 'students', 'S-CRASH', null, recUncommitted);
      // Simulate process crash before COMMIT for t2

      const sm2 = new StorageManager(tmpDir);
      const report = sm2.initialize();

      expect(report.replayedChanges).toBe(1);
      expect(report.ignoredUncommittedTxns).toBe(1);
      expect(sm2.getById('students', 'S-OK')).not.toBeNull();
      expect(sm2.getById('students', 'S-CRASH')).toBeNull();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

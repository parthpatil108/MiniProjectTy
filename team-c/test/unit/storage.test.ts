import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { VersionMismatchError } from '../../../shared/src/errorEnvelope';
import { StorageManager } from '../../src/storage/storageManager';

describe('StorageManager & Table', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teamc-storage-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test('enforces _version optimistic concurrency and checkpoints JSON tables to disk', () => {
    const sm = new StorageManager(tmpDir);
    sm.initialize();

    const inserted = sm.insert('students', { student_id: 'S1', name: 'A', cgpa: 8.5 }, 'S1');
    expect(inserted._version).toBe(1);
    expect(fs.existsSync(path.join(tmpDir, 'students.json'))).toBe(false);

    sm.checkpoint();
    expect(fs.existsSync(path.join(tmpDir, 'students.json'))).toBe(true);

    const updated = sm.update('students', 'S1', { cgpa: 8.9 }, 1);
    expect(updated._version).toBe(2);

    expect(() => sm.update('students', 'S1', { cgpa: 9.0 }, 1)).toThrow(VersionMismatchError);
  });
});

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Table } from '../../src/storage/table';

describe('Table JSON persistence', () => {
  test('round-trips records and rebuilds indexes on loadFromDisk', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teamc-table-'));
    try {
      const t1 = new Table('students', tmpDir);
      t1.insert({ student_id: 'S1', name: 'Test', cgpa: 8.7 }, 'S1');
      t1.checkpointToDisk();

      const t2 = new Table('students', tmpDir);
      t2.loadFromDisk();
      expect(t2.getById('S1')?.cgpa).toBe(8.7);
      expect(Array.from(t2.hashIndexes.get('student_id')!.get('S1'))).toEqual(['S1']);
      expect(Array.from(t2.btreeIndexes.get('cgpa')!.rangeQuery(8.0, 9.0))).toEqual(['S1']);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

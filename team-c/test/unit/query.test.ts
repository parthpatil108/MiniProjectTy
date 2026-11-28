import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { QueryProcessor } from '../../src/storage/queryProcessor';
import { StorageManager } from '../../src/storage/storageManager';

describe('QueryProcessor', () => {
  test('uses hash/B+Tree indexes when available and falls back to full scan otherwise', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teamc-query-'));
    try {
      const sm = new StorageManager(tmpDir);
      sm.initialize();
      for (let i = 0; i < 300; i++) {
        sm.insert(
          'students',
          {
            student_id: `S-${i}`,
            name: `Student ${i}`,
            branch: i % 2 === 0 ? 'CSE' : 'IT',
            cgpa: Number((6 + (i % 40) * 0.1).toFixed(2)),
          },
          `S-${i}`,
        );
      }

      const qp = new QueryProcessor(sm);
      const indexedHash = qp.find('students', { filter: { student_id: 'S-150' } });
      expect(indexedHash.usedIndex).toBe(true);
      expect(indexedHash.rows).toHaveLength(1);

      const indexedRange = qp.find('students', { range: { field: 'cgpa', gte: 9.0, lte: 9.5 } });
      expect(indexedRange.usedIndex).toBe(true);
      expect(indexedRange.rows.length).toBeGreaterThan(0);

      const fullScan = qp.find('students', { filter: { branch: 'CSE' } });
      expect(fullScan.usedIndex).toBe(false);
      expect(fullScan.rows).toHaveLength(150);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

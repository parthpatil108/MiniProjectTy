// Generates real Team C KPI benchmarks (indexed vs full-scan query, commit latency) into evidence/.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { seedDatabase } from '../team-c/seed/seedData';
import { LockManager } from '../team-c/src/concurrency/lockManager';
import { QueryProcessor } from '../team-c/src/storage/queryProcessor';
import { StorageManager } from '../team-c/src/storage/storageManager';
import { TransactionManager } from '../team-c/src/txn/transactionManager';

async function main() {
  const evidenceDir = path.resolve(__dirname, '../evidence');
  fs.mkdirSync(evidenceDir, { recursive: true });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'placement-kpi-'));
  try {
    await seedDatabase(tmpDir);
    const storage = new StorageManager(tmpDir);
    storage.initialize();
    const lockManager = new LockManager();
    const txnManager = new TransactionManager(storage, lockManager);
    const queryProcessor = new QueryProcessor(storage);

    // Benchmark indexed vs full-scan query over 2,000 synthetic student records
    for (let i = 0; i < 2000; i++) {
      storage.insert(
        'students',
        {
          student_id: `BENCH-${i}`,
          name: `Benchmark Student ${i}`,
          branch: i % 2 === 0 ? 'CSE' : 'IT',
          cgpa: Number((5 + (i % 50) * 0.1).toFixed(2)),
        },
        `BENCH-${i}`,
      );
    }

    const tIdx0 = performance.now();
    const idxRes = queryProcessor.find('students', { filter: { student_id: 'BENCH-1500' } });
    const indexedMs = Number((performance.now() - tIdx0).toFixed(3));

    const tScan0 = performance.now();
    const scanRes = queryProcessor.find('students', { filter: { name: 'Benchmark Student 1500' } });
    const fullScanMs = Number((performance.now() - tScan0).toFixed(3));

    // Measure transaction commit latency
    const commitLatencies: number[] = [];
    for (let i = 0; i < 25; i++) {
      const t0 = performance.now();
      await txnManager.run(async (txn) => {
        await txn.insert(
          'applications',
          {
            application_id: `KPI-APP-${i}`,
            student_id: '2403036',
            drive_id: 'DRV001',
            resume_version: 'v1',
            consent: true,
            idempotency_key: `kpi-idem-${i}`,
            state: 'APPLIED',
            version: 1,
          },
          `KPI-APP-${i}`,
        );
      });
      commitLatencies.push(performance.now() - t0);
    }
    commitLatencies.sort((a, b) => a - b);
    const commitP95Ms = Number(commitLatencies[Math.floor(commitLatencies.length * 0.95)].toFixed(3));

    const payload = {
      generatedAt: new Date().toISOString(),
      teamC: {
        indexedLookupUsedIndex: idxRes.usedIndex,
        indexedLookupMs: indexedMs,
        fullScanUsedIndex: scanRes.usedIndex,
        fullScanMs: fullScanMs,
        commitLatencyP95Ms: commitP95Ms,
        walCurrentLsn: storage.wal.currentLsn(),
        checkpointLsn: storage.checkpoint(),
      },
    };

    fs.writeFileSync(path.join(evidenceDir, 'team-c-kpis.json'), JSON.stringify(payload, null, 2), 'utf8');
    const csv = [
      'metric,value,unit',
      `indexed_lookup_ms,${indexedMs},ms`,
      `full_scan_ms,${fullScanMs},ms`,
      `commit_latency_p95_ms,${commitP95Ms},ms`,
      `wal_current_lsn,${payload.teamC.walCurrentLsn},lsn`,
    ].join('\n');
    fs.writeFileSync(path.join(evidenceDir, 'team-c-kpis.csv'), csv + '\n', 'utf8');
    console.log('Generated KPI evidence in evidence/team-c-kpis.json and .csv');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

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
import { evaluateEligibility } from '../team-a/src/rules/ruleEngine';
import { SlotLockManager } from '../team-a/src/locks/slotLockManager';
import { RankingService } from '../team-b/src/services/rankingService';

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

    // Team A KPIs: 1,000 rule evaluations + strategy agreement + 500 slot lock attempts
    const sampleStudent = storage.getTable('students').getById('2403036') as unknown as Parameters<typeof evaluateEligibility>[0];
    const sampleDrive = storage.getTable('drives').getById('DRV001') as unknown as { criteria: Parameters<typeof evaluateEligibility>[1] };
    const evalLatencies: number[] = [];
    let strategyAgreements = 0;
    for (let i = 0; i < 1000; i++) {
      const t0 = performance.now();
      const s1 = evaluateEligibility(sampleStudent, sampleDrive.criteria, 'SEQUENTIAL_AND');
      const s2 = evaluateEligibility(sampleStudent, sampleDrive.criteria, 'WEIGHTED_PRIORITY');
      const s3 = evaluateEligibility(sampleStudent, sampleDrive.criteria, 'DECISION_TREE');
      evalLatencies.push(performance.now() - t0);
      if (s1.eligibility_result === s2.eligibility_result && s2.eligibility_result === s3.eligibility_result) {
        strategyAgreements++;
      }
    }
    evalLatencies.sort((a, b) => a - b);
    const evalP95Ms = Number(evalLatencies[Math.floor(evalLatencies.length * 0.95)].toFixed(4));
    const slotMgr = new SlotLockManager();
    let grantedExclusive = 0;
    for (let i = 0; i < 500; i++) {
      try {
        slotMgr.acquireLease('SLOT-KPI-1', `2403${String(i).padStart(3, '0')}`);
        grantedExclusive++;
      } catch {
        // expected conflict
      }
    }

    // Team B KPIs: 500-student ranking (scaled down from 1,000 for local runtime) + shortlist lookup + cache hit rate
    const rankSvc = new RankingService();
    const rawDrive = storage.getTable('drives').getById('DRV001') as unknown as Parameters<typeof rankSvc.syncDrive>[0];
    rankSvc.syncDrive(rawDrive);
    for (let i = 0; i < 500; i++) {
      rankSvc.syncStudent({
        student_id: `249${String(i).padStart(4, '0')}`,
        name: `Rank Student ${i}`,
        email: `249${String(i).padStart(4, '0')}@ritindia.edu`,
        branch: i % 2 === 0 ? 'CSE' : 'IT',
        cgpa: Number((6.5 + (i % 35) * 0.1).toFixed(2)),
        backlogs: 0,
        attendance: 88,
        skills: i % 2 === 0 ? ['cpp', 'data_structures', 'algorithms', 'os'] : ['java', 'sql'],
        academic_verified: true,
      });
    }
    const rankTimes: number[] = [];
    for (let i = 0; i < 10; i++) {
      const t0 = performance.now();
      rankSvc.computeRanking({ drive_id: 'DRV001', algorithm: 'WEIGHTED_SCORE' });
      rankTimes.push(performance.now() - t0);
    }
    rankTimes.sort((a, b) => a - b);
    const rankP95Ms = Number(rankTimes[Math.floor(rankTimes.length * 0.95)].toFixed(3));
    const lookupRes = rankSvc.lookupShortlist('2490000', 'DRV001');
    const rankMetrics = rankSvc.getRankingMetrics();

    const payload = {
      generatedAt: new Date().toISOString(),
      environment: {
        node: process.version,
        platform: process.platform,
        arch: process.arch,
        scaleNote: 'Team B ranking benchmark uses 500 synthetic students (scaled from 1,000); slot concurrency uses 500 attempts (scaled from 10,000).',
      },
      teamA: {
        evaluationsRun: 1000,
        strategyAgreementPercent: Number(((strategyAgreements / 1000) * 100).toFixed(2)),
        ruleEvaluationP95Ms: evalP95Ms,
        exclusiveSlotGrantedCount: grantedExclusive,
        duplicateExclusiveAllocations: Math.max(0, grantedExclusive - 1),
      },
      teamB: {
        studentsRanked: 500,
        rankingComputeP95Ms: rankP95Ms,
        shortlistAvlLookupUs: lookupRes.avl_lookup_us,
        shortlistHashLookupUs: lookupRes.hash_lookup_us,
        cacheHitRatePercent: rankMetrics.cache_hit_rate_percent,
      },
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
      `team_a_strategy_agreement_pct,${payload.teamA.strategyAgreementPercent},%`,
      `team_a_eval_p95_ms,${evalP95Ms},ms`,
      `team_a_dup_slot_allocs,${payload.teamA.duplicateExclusiveAllocations},count`,
      `team_b_ranking_p95_ms,${rankP95Ms},ms`,
      `team_b_cache_hit_rate_pct,${rankMetrics.cache_hit_rate_percent},%`,
      `team_c_indexed_lookup_ms,${indexedMs},ms`,
      `team_c_full_scan_ms,${fullScanMs},ms`,
      `team_c_commit_latency_p95_ms,${commitP95Ms},ms`,
      `team_c_wal_current_lsn,${payload.teamC.walCurrentLsn},lsn`,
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

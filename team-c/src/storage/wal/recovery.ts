// Team C (L5 Storage): Crash recovery routine that replays committed WAL records after the last checkpoint.
// Ignores uncommitted or aborted transactions so partial writes never corrupt tables.
import { Table } from '../table';
import { WalRecord, WalWriter } from './walWriter';

export interface RecoveryReport {
  checkpointLsn: number;
  replayedChanges: number;
  ignoredUncommittedTxns: number;
  finalLsn: number;
}

/**
 * WAL recovery (doc 03 §3.6):
 * 1. Load tables as of last checkpoint.
 * 2. Replay committed WAL records with lsn > checkpointLsn in order.
 * 3. Ignore uncommitted or aborted transactions.
 * 4. Checkpoint tables and advance wal.checkpoint.
 */
export function recoverFromWal(tables: Map<string, Table>, wal: WalWriter): RecoveryReport {
  const checkpointLsn = wal.readCheckpointLsn();
  for (const table of tables.values()) {
    table.loadFromDisk();
  }

  const allRecords = wal.readAllRecords().filter((r) => r.lsn > checkpointLsn);
  const committedTxns = new Set<string>();
  const abortedTxns = new Set<string>();
  const changesByTxn = new Map<string, WalRecord[]>();

  for (const rec of allRecords) {
    if (rec.op === 'COMMIT') {
      committedTxns.add(rec.txnId);
    } else if (rec.op === 'ABORT') {
      abortedTxns.add(rec.txnId);
    } else {
      const list = changesByTxn.get(rec.txnId) || [];
      list.push(rec);
      changesByTxn.set(rec.txnId, list);
    }
  }

  let replayedChanges = 0;
  for (const rec of allRecords) {
    if (rec.op === 'COMMIT' || rec.op === 'ABORT') continue;
    if (!committedTxns.has(rec.txnId) || abortedTxns.has(rec.txnId)) continue;
    if (!rec.table || !rec.recordId) continue;
    const table = tables.get(rec.table);
    if (!table) continue;
    table.applyRecoveredRecord(rec.op, rec.recordId, rec.after);
    replayedChanges++;
  }

  let ignoredUncommittedTxns = 0;
  for (const txnId of changesByTxn.keys()) {
    if (!committedTxns.has(txnId)) ignoredUncommittedTxns++;
  }

  if (replayedChanges > 0) {
    for (const table of tables.values()) {
      table.checkpointToDisk();
    }
    wal.writeCheckpointLsn(wal.currentLsn());
  }

  return {
    checkpointLsn,
    replayedChanges,
    ignoredUncommittedTxns,
    finalLsn: wal.currentLsn(),
  };
}

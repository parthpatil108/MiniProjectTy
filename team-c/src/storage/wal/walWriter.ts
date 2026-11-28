// Team C (L5 Storage): Write-Ahead Log (wal.log) and checkpoint tracker (wal.checkpoint).
// Flushes every change and COMMIT/ABORT marker to disk with fsync before tables are updated.
import fs from 'node:fs';
import path from 'node:path';
import { DbRecord } from '../recordFormat';

export type WalOp = 'INSERT' | 'UPDATE' | 'DELETE' | 'COMMIT' | 'ABORT';

export interface WalRecord {
  lsn: number;
  txnId: string;
  op: WalOp;
  table: string | null;
  recordId: string | null;
  before: DbRecord | null;
  after: DbRecord | null;
  timestamp: string;
}

export class WalWriter {
  public readonly walPath: string;
  public readonly checkpointPath: string;
  private lsn = 0;

  constructor(dataDir: string) {
    this.walPath = path.join(dataDir, 'wal.log');
    this.checkpointPath = path.join(dataDir, 'wal.checkpoint');
  }

  initialize(): void {
    const dir = path.dirname(this.walPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(this.walPath)) fs.writeFileSync(this.walPath, '', 'utf8');
    if (!fs.existsSync(this.checkpointPath)) {
      fs.writeFileSync(this.checkpointPath, JSON.stringify({ lastCheckpointLsn: 0 }), 'utf8');
    }
    this.lsn = this._readLastLsn();
  }

  currentLsn(): number {
    return this.lsn;
  }

  readCheckpointLsn(): number {
    try {
      if (!fs.existsSync(this.checkpointPath)) return 0;
      const raw = JSON.parse(fs.readFileSync(this.checkpointPath, 'utf8')) as {
        lastCheckpointLsn?: number;
      };
      return raw.lastCheckpointLsn ?? 0;
    } catch {
      return 0;
    }
  }

  writeCheckpointLsn(lsn: number): void {
    const tmp = `${this.checkpointPath}.tmp`;
    fs.writeFileSync(
      tmp,
      JSON.stringify({ lastCheckpointLsn: lsn, updatedAt: new Date().toISOString() }, null, 2),
      'utf8',
    );
    fs.renameSync(tmp, this.checkpointPath);
  }

  appendChange(
    txnId: string,
    op: 'INSERT' | 'UPDATE' | 'DELETE',
    table: string,
    recordId: string,
    before: DbRecord | null,
    after: DbRecord | null,
  ): WalRecord {
    const rec: WalRecord = {
      lsn: ++this.lsn,
      txnId,
      op,
      table,
      recordId,
      before,
      after,
      timestamp: new Date().toISOString(),
    };
    this._flushLine(rec);
    return rec;
  }

  appendCommit(txnId: string): WalRecord {
    const rec: WalRecord = {
      lsn: ++this.lsn,
      txnId,
      op: 'COMMIT',
      table: null,
      recordId: null,
      before: null,
      after: null,
      timestamp: new Date().toISOString(),
    };
    this._flushLine(rec);
    return rec;
  }

  appendAbort(txnId: string): WalRecord {
    const rec: WalRecord = {
      lsn: ++this.lsn,
      txnId,
      op: 'ABORT',
      table: null,
      recordId: null,
      before: null,
      after: null,
      timestamp: new Date().toISOString(),
    };
    this._flushLine(rec);
    return rec;
  }

  readAllRecords(): WalRecord[] {
    if (!fs.existsSync(this.walPath)) return [];
    const lines = fs.readFileSync(this.walPath, 'utf8').split('\n').filter(Boolean);
    const records: WalRecord[] = [];
    for (const line of lines) {
      try {
        records.push(JSON.parse(line) as WalRecord);
      } catch {
        // Ignore truncated trailing line from a simulated crash
      }
    }
    return records;
  }

  truncateUpToCheckpoint(): void {
    const cpLsn = this.readCheckpointLsn();
    const remaining = this.readAllRecords().filter((r) => r.lsn > cpLsn);
    const tmp = `${this.walPath}.tmp`;
    fs.writeFileSync(
      tmp,
      remaining.map((r) => JSON.stringify(r)).join('\n') + (remaining.length ? '\n' : ''),
      'utf8',
    );
    fs.renameSync(tmp, this.walPath);
  }

  private _flushLine(rec: WalRecord): void {
    const fd = fs.openSync(this.walPath, 'a');
    try {
      fs.writeSync(fd, JSON.stringify(rec) + '\n', null, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  }

  private _readLastLsn(): number {
    const cp = this.readCheckpointLsn();
    const recs = this.readAllRecords();
    const maxWal = recs.reduce((m, r) => Math.max(m, r.lsn), 0);
    return Math.max(cp, maxWal);
  }
}

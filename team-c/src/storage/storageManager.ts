// Team C (L5 Storage): Coordinates in-memory tables, WAL recovery, periodic checkpoints, and caches.
// Only L3 TransactionManager and L5 QueryProcessor call this layer.
import fs from 'node:fs';
import path from 'node:path';
import { INDEX_CONFIG } from '../config/indexConfig';
import { AuditEntry, AuditLog, OutboxEvent } from './audit/auditLog';
import { DbRecord } from './recordFormat';
import { Table } from './table';
import { RecoveryReport, recoverFromWal } from './wal/recovery';
import { WalWriter } from './wal/walWriter';

export const CORE_TABLES = ['students', 'drives', 'applications'] as const;

export class StorageManager {
  public readonly dataDir: string;
  public readonly tables = new Map<string, Table>();
  public readonly wal: WalWriter;
  public readonly auditLog: AuditLog;
  public lastRecovery: RecoveryReport | null = null;
  private committedSinceCheckpoint = 0;
  private readonly checkpointInterval = 25;

  constructor(dataDir = path.resolve(__dirname, '../../data')) {
    this.dataDir = dataDir;
    this.wal = new WalWriter(dataDir);
    this.auditLog = new AuditLog(dataDir);
    for (const name of Object.keys(INDEX_CONFIG)) {
      this.tables.set(name, new Table(name, dataDir));
    }
  }

  initialize(): RecoveryReport {
    if (!fs.existsSync(this.dataDir)) fs.mkdirSync(this.dataDir, { recursive: true });
    this.wal.initialize();
    this.auditLog.initialize();
    this.lastRecovery = recoverFromWal(this.tables, this.wal);
    return this.lastRecovery;
  }

  getTable(name: string): Table {
    let table = this.tables.get(name);
    if (!table) {
      table = new Table(name, this.dataDir);
      table.loadFromDisk();
      this.tables.set(name, table);
    }
    return table;
  }

  getById(tableName: string, id: string): DbRecord | null {
    return this.getTable(tableName).getById(id);
  }

  insert(tableName: string, record: Record<string, unknown>, id?: string): DbRecord {
    return this.getTable(tableName).insert(record, id);
  }

  update(
    tableName: string,
    id: string,
    patch: Record<string, unknown>,
    expectedVersion?: number,
  ): DbRecord {
    return this.getTable(tableName).update(id, patch, expectedVersion);
  }

  delete(tableName: string, id: string, expectedVersion?: number): DbRecord {
    return this.getTable(tableName).delete(id, expectedVersion);
  }

  appendAuditAndOutbox(entries: AuditEntry[], emitOutbox = true): OutboxEvent[] {
    const outboxEvents: OutboxEvent[] = [];
    for (const entry of entries) {
      this.auditLog.appendAudit(entry);
      if (emitOutbox) outboxEvents.push(this.auditLog.appendOutbox(entry));
    }
    return outboxEvents;
  }

  noteCommit(): void {
    this.committedSinceCheckpoint++;
    if (this.committedSinceCheckpoint >= this.checkpointInterval) {
      this.checkpoint();
    }
  }

  checkpoint(): number {
    for (const table of this.tables.values()) {
      table.checkpointToDisk();
    }
    const lsn = this.wal.currentLsn();
    this.wal.writeCheckpointLsn(lsn);
    this.committedSinceCheckpoint = 0;
    return lsn;
  }

  readCache<T>(cacheFile: 'decisions_cache.json' | 'rankings_cache.json'): Record<string, T> {
    const p = path.join(this.dataDir, cacheFile);
    if (!fs.existsSync(p)) return {};
    try {
      return JSON.parse(fs.readFileSync(p, 'utf8')) as Record<string, T>;
    } catch {
      return {};
    }
  }

  writeCache<T>(cacheFile: 'decisions_cache.json' | 'rankings_cache.json', key: string, value: T): void {
    const p = path.join(this.dataDir, cacheFile);
    const current = this.readCache<T>(cacheFile);
    current[key] = value;
    const tmp = `${p}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(current, null, 2), 'utf8');
    fs.renameSync(tmp, p);
  }
}

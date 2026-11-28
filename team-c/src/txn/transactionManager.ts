// Team C (L3 Transaction): Implements begin, read, write, commit, and rollback with Strict 2PL and WAL.
// Stages changes in memory and flushes them to the WAL before mutating tables.
import { v4 as uuidv4 } from 'uuid';
import { LockManager } from '../concurrency/lockManager';
import { AuditEntry } from '../storage/audit/auditLog';
import { DbRecord, applyPatch, createRecord } from '../storage/recordFormat';
import { StorageManager } from '../storage/storageManager';
import { IsolationLevel } from './isolation';

interface StagedOp {
  op: 'INSERT' | 'UPDATE' | 'DELETE';
  table: string;
  recordId: string;
  before: DbRecord | null;
  after: DbRecord | null;
  expectedVersion?: number;
}

export class Transaction {
  public readonly isolation = IsolationLevel.SERIALIZABLE;
  public state: 'ACTIVE' | 'COMMITTED' | 'ABORTED' = 'ACTIVE';
  private readonly staged = new Map<string, StagedOp>();
  private readonly stagedAudit: Array<{ entry: AuditEntry; emitOutbox: boolean }> = [];

  constructor(
    public readonly txnId: string,
    private readonly storage: StorageManager,
    private readonly lockManager: LockManager,
  ) {
    this.lockManager.registerTransaction(txnId);
  }

  private _ensureActive(): void {
    if (this.state !== 'ACTIVE') {
      throw new Error(`Transaction ${this.txnId} is ${this.state}`);
    }
  }

  private _stagedKey(table: string, id: string): string {
    return `${table}:${id}`;
  }

  async read(table: string, id: string): Promise<DbRecord | null> {
    this._ensureActive();
    await this.lockManager.acquire(this.txnId, table, id, 'S');
    const staged = this.staged.get(this._stagedKey(table, id));
    if (staged) return staged.after ? { ...staged.after } : null;
    return this.storage.getById(table, id);
  }

  async readForUpdate(table: string, id: string): Promise<DbRecord | null> {
    this._ensureActive();
    await this.lockManager.acquire(this.txnId, table, id, 'X');
    const staged = this.staged.get(this._stagedKey(table, id));
    if (staged) return staged.after ? { ...staged.after } : null;
    return this.storage.getById(table, id);
  }

  async insert(table: string, data: Record<string, unknown>, id?: string): Promise<DbRecord> {
    this._ensureActive();
    const record = createRecord(data, id);
    await this.lockManager.acquire(this.txnId, table, record._id, 'X');
    if (this.storage.getById(table, record._id)) {
      throw new Error(`Duplicate _id '${record._id}' in table '${table}'`);
    }
    this.staged.set(this._stagedKey(table, record._id), {
      op: 'INSERT',
      table,
      recordId: record._id,
      before: null,
      after: record,
    });
    return { ...record };
  }

  async write(
    table: string,
    id: string,
    patch: Record<string, unknown>,
    expectedVersion?: number,
  ): Promise<DbRecord> {
    this._ensureActive();
    await this.lockManager.acquire(this.txnId, table, id, 'X');
    const key = this._stagedKey(table, id);
    const prev = this.staged.get(key)?.after ?? this.storage.getById(table, id);
    if (!prev) throw new Error(`Record '${id}' not found in table '${table}'`);
    const next = applyPatch(prev, patch);
    this.staged.set(key, {
      op: this.staged.get(key)?.op === 'INSERT' ? 'INSERT' : 'UPDATE',
      table,
      recordId: id,
      before: prev,
      after: next,
      expectedVersion,
    });
    return { ...next };
  }

  async delete(table: string, id: string, expectedVersion?: number): Promise<DbRecord> {
    this._ensureActive();
    await this.lockManager.acquire(this.txnId, table, id, 'X');
    const key = this._stagedKey(table, id);
    const prev = this.staged.get(key)?.after ?? this.storage.getById(table, id);
    if (!prev) throw new Error(`Record '${id}' not found in table '${table}'`);
    this.staged.set(key, {
      op: 'DELETE',
      table,
      recordId: id,
      before: prev,
      after: null,
      expectedVersion,
    });
    return { ...prev };
  }

  stageAudit(entry: AuditEntry, emitOutbox = true): void {
    this._ensureActive();
    this.stagedAudit.push({ entry, emitOutbox });
  }

  /**
   * WAL-first commit (doc 03 §3.6 & §3.7):
   * 1. Validate versions before writing WAL.
   * 2. Append all changes + COMMIT to wal.log (fsynced).
   * 3. Apply changes to StorageManager tables/indexes + append audit/outbox.
   * 4. Release all locks (Strict 2PL).
   */
  commit(): void {
    this._ensureActive();
    const ops = Array.from(this.staged.values());

    // Pre-validate expectedVersion before logging COMMIT
    for (const op of ops) {
      if (op.expectedVersion !== undefined) {
        const current = this.storage.getById(op.table, op.recordId);
        if (!current || current._version !== op.expectedVersion) {
          this.storage.update(op.table, op.recordId, {}, op.expectedVersion);
        }
      }
    }

    for (const op of ops) {
      this.storage.wal.appendChange(
        this.txnId,
        op.op,
        op.table,
        op.recordId,
        op.before,
        op.after,
      );
    }
    this.storage.wal.appendCommit(this.txnId);

    for (const op of ops) {
      if (op.op === 'INSERT' && op.after) {
        this.storage.insert(op.table, op.after, op.recordId);
      } else if (op.op === 'UPDATE' && op.after) {
        this.storage.update(op.table, op.recordId, op.after, op.expectedVersion);
      } else if (op.op === 'DELETE') {
        this.storage.delete(op.table, op.recordId, op.expectedVersion);
      }
    }

    if (this.stagedAudit.length > 0) {
      const toOutbox = this.stagedAudit.filter((a) => a.emitOutbox).map((a) => a.entry);
      const auditOnly = this.stagedAudit.filter((a) => !a.emitOutbox).map((a) => a.entry);
      if (toOutbox.length > 0) this.storage.appendAuditAndOutbox(toOutbox, true);
      if (auditOnly.length > 0) this.storage.appendAuditAndOutbox(auditOnly, false);
    }

    this.storage.noteCommit();
    this.state = 'COMMITTED';
    this.lockManager.releaseAll(this.txnId);
  }

  rollback(): void {
    if (this.state === 'COMMITTED' || this.state === 'ABORTED') return;
    this.staged.clear();
    this.stagedAudit.length = 0;
    this.storage.wal.appendAbort(this.txnId);
    this.state = 'ABORTED';
    this.lockManager.releaseAll(this.txnId);
  }
}

export class TransactionManager {
  private readonly activeTxns = new Map<string, Transaction>();

  constructor(
    private readonly storage: StorageManager,
    private readonly lockManager: LockManager,
  ) {}

  begin(): Transaction {
    const txnId = uuidv4();
    const txn = new Transaction(txnId, this.storage, this.lockManager);
    this.activeTxns.set(txnId, txn);
    return txn;
  }

  async run<T>(fn: (txn: Transaction) => Promise<T>): Promise<T> {
    const txn = this.begin();
    try {
      const result = await fn(txn);
      txn.commit();
      return result;
    } catch (err) {
      txn.rollback();
      throw err;
    } finally {
      this.activeTxns.delete(txn.txnId);
    }
  }

  /** Check idempotency key through the applications.idempotency_key hash index (doc 03 §3.7). */
  findByIdempotencyKey(key: string): DbRecord | null {
    const table = this.storage.getTable('applications');
    const hashIdx = table.hashIndexes.get('idempotency_key');
    if (!hashIdx) return null;
    const ids = hashIdx.get(key);
    for (const id of ids) {
      const rec = table.getById(id);
      if (rec) return rec;
    }
    return null;
  }

  abortAll(): void {
    for (const txn of this.activeTxns.values()) {
      txn.rollback();
    }
    this.activeTxns.clear();
  }
}

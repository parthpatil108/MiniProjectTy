// Team C (L4 Concurrency): Implements Strict 2PL shared (S) and exclusive (X) record locks.
// Uses a wait-for graph to detect deadlocks and abort the youngest transaction.
import { LockTimeoutError } from '../../../shared/src/errorEnvelope';
import { WaitForGraph } from './waitForGraph';

export type LockMode = 'S' | 'X';

interface LockEntry {
  mode: LockMode;
  holders: Set<string>;
}

interface WaiterRequest {
  txnId: string;
  mode: LockMode;
  resolve: () => void;
  reject: (err: Error) => void;
  timer?: NodeJS.Timeout;
}

export class DeadlockError extends Error {
  public readonly victimTxnId: string;
  public readonly cycle: string[];

  constructor(victimTxnId: string, cycle: string[]) {
    super(`Deadlock detected (${cycle.join(' -> ')}); aborted youngest txn ${victimTxnId}`);
    this.name = 'DeadlockError';
    this.victimTxnId = victimTxnId;
    this.cycle = cycle;
  }
}

export class LockManager {
  private readonly locks = new Map<string, LockEntry>();
  private readonly queues = new Map<string, WaiterRequest[]>();
  public readonly waitForGraph = new WaitForGraph();
  public readonly detectedCycles: string[][] = [];
  public lockTimeoutMs: number;

  constructor(lockTimeoutMs = 2000) {
    this.lockTimeoutMs = lockTimeoutMs;
  }

  static key(table: string, recordId: string): string {
    return `${table}:${recordId}`;
  }

  registerTransaction(txnId: string): void {
    this.waitForGraph.registerTransaction(txnId);
  }

  // Acquires an S or X lock; if blocked, checks the wait-for graph for deadlocks and aborts the youngest txn.
  acquire(txnId: string, table: string, recordId: string, mode: LockMode): Promise<void> {
    const lockKey = LockManager.key(table, recordId);
    this.waitForGraph.registerTransaction(txnId);

    if (this._tryGrant(txnId, lockKey, mode)) {
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const entry = this.locks.get(lockKey);
      if (entry) {
        this.waitForGraph.addWait(txnId, entry.holders);
      }

      const cycle = this.waitForGraph.detectCycleFrom(txnId);
      if (cycle) {
        this.detectedCycles.push(cycle);
        const youngest = this.waitForGraph.pickYoungest(cycle);
        if (youngest === txnId) {
          this.waitForGraph.removeWait(txnId);
          return reject(new DeadlockError(txnId, cycle));
        }
        // Abort the youngest waiter if it is waiting in a queue
        this._abortWaitingTxn(youngest, new DeadlockError(youngest, cycle));
        if (this._tryGrant(txnId, lockKey, mode)) {
          this.waitForGraph.removeWait(txnId);
          return resolve();
        }
      }

      const q = this.queues.get(lockKey) || [];
      const req: WaiterRequest = { txnId, mode, resolve, reject };
      req.timer = setTimeout(() => {
        const list = this.queues.get(lockKey);
        if (list) {
          const idx = list.indexOf(req);
          if (idx !== -1) list.splice(idx, 1);
        }
        this.waitForGraph.removeWait(txnId);
        reject(new LockTimeoutError(lockKey));
      }, this.lockTimeoutMs);
      q.push(req);
      this.queues.set(lockKey, q);
    });
  }

  // Releases all locks held by a finished transaction and wakes up waiting transactions in FIFO order.
  releaseAll(txnId: string): void {
    this.waitForGraph.removeTransaction(txnId);
    for (const [lockKey, entry] of this.locks.entries()) {
      if (entry.holders.delete(txnId)) {
        if (entry.holders.size === 0) {
          this.locks.delete(lockKey);
        }
        this._drainQueue(lockKey);
      }
    }
  }

  telemetry() {
    const holders: Record<string, { mode: LockMode; holders: string[] }> = {};
    for (const [k, v] of this.locks.entries()) {
      holders[k] = { mode: v.mode, holders: Array.from(v.holders) };
    }
    const waiters: Record<string, Array<{ txnId: string; mode: LockMode }>> = {};
    for (const [k, q] of this.queues.entries()) {
      if (q.length > 0) waiters[k] = q.map((r) => ({ txnId: r.txnId, mode: r.mode }));
    }
    return {
      holders,
      waiters,
      waitForGraph: this.waitForGraph.snapshot(),
      detectedCycles: [...this.detectedCycles],
    };
  }

  private _tryGrant(txnId: string, lockKey: string, mode: LockMode): boolean {
    const existing = this.locks.get(lockKey);
    if (!existing) {
      this.locks.set(lockKey, { mode, holders: new Set([txnId]) });
      return true;
    }
    if (existing.holders.has(txnId)) {
      if (mode === 'X' && existing.mode === 'S' && existing.holders.size === 1) {
        existing.mode = 'X';
        return true;
      }
      if (mode === 'S' || existing.mode === 'X') return true;
      return false;
    }
    if (mode === 'S' && existing.mode === 'S') {
      existing.holders.add(txnId);
      return true;
    }
    return false;
  }

  private _drainQueue(lockKey: string): void {
    const q = this.queues.get(lockKey);
    if (!q || q.length === 0) return;

    while (q.length > 0) {
      const next = q[0];
      if (!this._tryGrant(next.txnId, lockKey, next.mode)) break;
      q.shift();
      if (next.timer) clearTimeout(next.timer);
      this.waitForGraph.removeWait(next.txnId);
      next.resolve();
      if (next.mode === 'X') break;
    }
    if (q.length === 0) this.queues.delete(lockKey);
  }

  private _abortWaitingTxn(targetTxnId: string, err: Error): void {
    for (const [lockKey, q] of this.queues.entries()) {
      const idx = q.findIndex((r) => r.txnId === targetTxnId);
      if (idx !== -1) {
        const [removed] = q.splice(idx, 1);
        if (removed.timer) clearTimeout(removed.timer);
        this.waitForGraph.removeTransaction(targetTxnId);
        removed.reject(err);
        if (q.length === 0) this.queues.delete(lockKey);
        return;
      }
    }
  }
}

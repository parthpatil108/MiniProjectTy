// Team C (L4 Concurrency): Tracks which transaction is waiting on which lock holder.
// Runs DFS cycle detection to find deadlocks and pick the youngest victim.
export class WaitForGraph {
  private readonly edges = new Map<string, Set<string>>();
  private readonly startedAt = new Map<string, number>();

  registerTransaction(txnId: string, timestamp = Date.now()): void {
    if (!this.startedAt.has(txnId)) {
      this.startedAt.set(txnId, timestamp);
    }
  }

  addWait(waiterTxnId: string, holderTxnIds: Iterable<string>): void {
    this.registerTransaction(waiterTxnId);
    let set = this.edges.get(waiterTxnId);
    if (!set) {
      set = new Set();
      this.edges.set(waiterTxnId, set);
    }
    for (const holder of holderTxnIds) {
      if (holder !== waiterTxnId) set.add(holder);
    }
  }

  removeWait(waiterTxnId: string, holderTxnId?: string): void {
    if (!holderTxnId) {
      this.edges.delete(waiterTxnId);
      return;
    }
    this.edges.get(waiterTxnId)?.delete(holderTxnId);
  }

  removeTransaction(txnId: string): void {
    this.edges.delete(txnId);
    this.startedAt.delete(txnId);
    for (const set of this.edges.values()) {
      set.delete(txnId);
    }
  }

  /** Returns the cycle path if `startTxnId` is part of a deadlock cycle, else null. */
  detectCycleFrom(startTxnId: string): string[] | null {
    const visited = new Set<string>();
    const path: string[] = [];

    const dfs = (curr: string): string[] | null => {
      visited.add(curr);
      path.push(curr);
      const neighbors = this.edges.get(curr);
      if (neighbors) {
        for (const next of neighbors) {
          if (next === startTxnId) return [...path];
          if (!visited.has(next)) {
            const res = dfs(next);
            if (res) return res;
          }
        }
      }
      path.pop();
      return null;
    };

    return dfs(startTxnId);
  }

  /** Pick the youngest transaction (largest startedAt, tie-break lexicographically) in a cycle. */
  pickYoungest(cycle: string[]): string {
    let youngest = cycle[0];
    let maxTs = this.startedAt.get(youngest) ?? 0;
    for (const txnId of cycle.slice(1)) {
      const ts = this.startedAt.get(txnId) ?? 0;
      if (ts > maxTs || (ts === maxTs && txnId > youngest)) {
        youngest = txnId;
        maxTs = ts;
      }
    }
    return youngest;
  }

  snapshot(): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const [k, v] of this.edges.entries()) {
      if (v.size > 0) out[k] = Array.from(v);
    }
    return out;
  }
}

// Team A: Manages temporary interview-slot leases and detects deadlocks with a wait-for graph.
// Prevents two students from booking the same interview slot at the same time.
import { v4 as uuidv4 } from 'uuid';
import { LockTimeoutError, SlotUnavailableError } from '../../../shared/src/errorEnvelope';

export interface SlotLease {
  lease_id: string;
  slot_id: string;
  owner_id: string;
  acquired_at: string;
  expires_at: number;
}

export class SlotLockManager {
  private readonly activeLeases = new Map<string, SlotLease>();
  private readonly slotToLease = new Map<string, string>();
  private readonly waitFor = new Map<string, Set<string>>();
  public readonly detectedDeadlocks: string[][] = [];

  // Grants an exclusive lease for an interview slot, or throws LockTimeoutError if a wait-for cycle is found.
  acquireLease(slotId: string, ownerId: string, ttlMs = 30000): SlotLease {
    this._purgeExpired();

    const existingLeaseId = this.slotToLease.get(slotId);
    if (existingLeaseId) {
      const existing = this.activeLeases.get(existingLeaseId);
      if (existing && existing.owner_id === ownerId) {
        return existing;
      }
      if (existing) {
        this._addWait(ownerId, existing.owner_id);
        const cycle = this._detectCycle(ownerId);
        if (cycle) {
          this.detectedDeadlocks.push(cycle);
          this.waitFor.delete(ownerId);
          throw new LockTimeoutError(slotId);
        }
        throw new SlotUnavailableError(`Slot '${slotId}' is currently leased`);
      }
    }

    const lease: SlotLease = {
      lease_id: `LEASE-${uuidv4().slice(0, 8).toUpperCase()}`,
      slot_id: slotId,
      owner_id: ownerId,
      acquired_at: new Date().toISOString(),
      expires_at: Date.now() + ttlMs,
    };
    this.activeLeases.set(lease.lease_id, lease);
    this.slotToLease.set(slotId, lease.lease_id);
    this.waitFor.delete(ownerId);
    return lease;
  }

  /** Idempotent release: releasing an already-released or unknown lease succeeds silently. */
  releaseLease(leaseId: string): { released: boolean; alreadyReleased: boolean } {
    const lease = this.activeLeases.get(leaseId);
    if (!lease) {
      return { released: true, alreadyReleased: true };
    }
    this.activeLeases.delete(leaseId);
    this.slotToLease.delete(lease.slot_id);
    this.waitFor.delete(lease.owner_id);
    return { released: true, alreadyReleased: false };
  }

  listActive(): SlotLease[] {
    this._purgeExpired();
    return Array.from(this.activeLeases.values());
  }

  private _purgeExpired(): void {
    const now = Date.now();
    for (const [id, lease] of this.activeLeases.entries()) {
      if (lease.expires_at <= now) {
        this.activeLeases.delete(id);
        this.slotToLease.delete(lease.slot_id);
      }
    }
  }

  private _addWait(waiter: string, holder: string): void {
    if (waiter === holder) return;
    const set = this.waitFor.get(waiter) || new Set<string>();
    set.add(holder);
    this.waitFor.set(waiter, set);
  }

  private _detectCycle(start: string): string[] | null {
    const visited = new Set<string>();
    const path: string[] = [];
    const dfs = (curr: string): string[] | null => {
      visited.add(curr);
      path.push(curr);
      for (const next of this.waitFor.get(curr) || []) {
        if (next === start) return [...path];
        if (!visited.has(next)) {
          const found = dfs(next);
          if (found) return found;
        }
      }
      path.pop();
      return null;
    };
    return dfs(start);
  }
}

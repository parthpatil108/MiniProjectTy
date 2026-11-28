// Team C (L5 Storage): Hand-written Hash Index using FNV-1a hashing and bucket chaining.
// Automatically doubles capacity and rehashes when load factor exceeds 0.75.
export interface HashBucketEntry {
  key: string;
  recordIds: Set<string>;
}

/**
 * Hand-written Hash Index using FNV-1a hashing, explicit bucket array with chaining,
 * and automatic rehashing when load factor exceeds 0.75.
 */
export class HashIndex {
  public readonly indexName: string;
  public capacity: number;
  public size = 0;
  public buckets: Array<Array<HashBucketEntry>>;

  constructor(indexName = 'hash', initialCapacity = 16) {
    this.indexName = indexName;
    this.capacity = Math.max(4, initialCapacity);
    this.buckets = Array.from({ length: this.capacity }, () => []);
  }

  /** FNV-1a 32-bit string hash */
  private _hash(key: string | number): number {
    const str = String(key);
    let hash = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0) % this.capacity;
  }

  put(key: string | number, recordId: string): void {
    const k = String(key);
    if ((this.size + 1) / this.capacity > 0.75) {
      this._rehash();
    }
    const idx = this._hash(k);
    const bucket = this.buckets[idx];
    for (const entry of bucket) {
      if (entry.key === k) {
        entry.recordIds.add(recordId);
        return;
      }
    }
    bucket.push({ key: k, recordIds: new Set([recordId]) });
    this.size++;
  }

  get(key: string | number): Set<string> {
    const k = String(key);
    const bucket = this.buckets[this._hash(k)];
    for (const entry of bucket) {
      if (entry.key === k) return new Set(entry.recordIds);
    }
    return new Set();
  }

  has(key: string | number): boolean {
    return this.get(key).size > 0;
  }

  remove(key: string | number, recordId?: string): boolean {
    const k = String(key);
    const bucket = this.buckets[this._hash(k)];
    const idx = bucket.findIndex((e) => e.key === k);
    if (idx === -1) return false;
    if (recordId !== undefined) {
      const removed = bucket[idx].recordIds.delete(recordId);
      if (bucket[idx].recordIds.size === 0) {
        bucket.splice(idx, 1);
        this.size--;
      }
      return removed;
    }
    bucket.splice(idx, 1);
    this.size--;
    return true;
  }

  loadFactor(): number {
    return this.size / this.capacity;
  }

  stats() {
    let collisions = 0;
    for (const bucket of this.buckets) {
      if (bucket.length > 1) collisions += bucket.length - 1;
    }
    return { capacity: this.capacity, size: this.size, loadFactor: this.loadFactor(), collisions };
  }

  // Doubles the bucket array and re-inserts all entries when load factor crosses 0.75.
  private _rehash(): void {
    const oldBuckets = this.buckets;
    this.capacity *= 2;
    this.buckets = Array.from({ length: this.capacity }, () => []);
    this.size = 0;
    for (const bucket of oldBuckets) {
      for (const entry of bucket) {
        for (const id of entry.recordIds) {
          this.put(entry.key, id);
        }
      }
    }
  }
}

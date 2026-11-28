// Team A: Scheduling queue variants (FIFO, Circular, Priority, and Binary Heap with aging).
// Controls the order in which incoming eligibility requests are evaluated.
import { QueuePolicy } from '../../../shared/src/commonEnvelope';

export interface QueueItem<T> {
  id: string;
  payload: T;
  priority: number;
  enqueuedAt: number;
}

export interface SchedulingQueue<T> {
  readonly policy: QueuePolicy;
  enqueue(item: QueueItem<T>): number;
  dequeue(): QueueItem<T> | undefined;
  size(): number;
  applyAging(now?: number, agingStepMs?: number): void;
}

export class FIFOQueue<T> implements SchedulingQueue<T> {
  public readonly policy: QueuePolicy = 'FIFO';
  private readonly items: QueueItem<T>[] = [];

  enqueue(item: QueueItem<T>): number {
    this.items.push(item);
    return this.items.length;
  }

  dequeue(): QueueItem<T> | undefined {
    return this.items.shift();
  }

  size(): number {
    return this.items.length;
  }

  applyAging(): void {}
}

export class CircularQueue<T> implements SchedulingQueue<T> {
  public readonly policy: QueuePolicy = 'CIRCULAR';
  private buffer: Array<QueueItem<T> | undefined>;
  private head = 0;
  private tail = 0;
  private count = 0;

  constructor(private capacity = 256) {
    this.buffer = new Array(capacity);
  }

  enqueue(item: QueueItem<T>): number {
    if (this.count === this.capacity) {
      this._resize(this.capacity * 2);
    }
    this.buffer[this.tail] = item;
    this.tail = (this.tail + 1) % this.capacity;
    this.count++;
    return this.count;
  }

  dequeue(): QueueItem<T> | undefined {
    if (this.count === 0) return undefined;
    const item = this.buffer[this.head];
    this.buffer[this.head] = undefined;
    this.head = (this.head + 1) % this.capacity;
    this.count--;
    return item;
  }

  size(): number {
    return this.count;
  }

  applyAging(): void {}

  private _resize(newCap: number): void {
    const next = new Array<QueueItem<T> | undefined>(newCap);
    for (let i = 0; i < this.count; i++) {
      next[i] = this.buffer[(this.head + i) % this.capacity];
    }
    this.buffer = next;
    this.head = 0;
    this.tail = this.count;
    this.capacity = newCap;
  }
}

export class PriorityQueue<T> implements SchedulingQueue<T> {
  public readonly policy: QueuePolicy = 'PRIORITY';
  private readonly items: QueueItem<T>[] = [];

  enqueue(item: QueueItem<T>): number {
    this.items.push({ ...item });
    this.items.sort((a, b) => b.priority - a.priority || a.enqueuedAt - b.enqueuedAt);
    return this.items.length;
  }

  dequeue(): QueueItem<T> | undefined {
    return this.items.shift();
  }

  size(): number {
    return this.items.length;
  }

  applyAging(now = Date.now(), agingStepMs = 500): void {
    for (const item of this.items) {
      const wait = Math.max(0, now - item.enqueuedAt);
      item.priority += Math.floor(wait / agingStepMs);
    }
    this.items.sort((a, b) => b.priority - a.priority || a.enqueuedAt - b.enqueuedAt);
  }
}

export class HeapQueue<T> implements SchedulingQueue<T> {
  public readonly policy: QueuePolicy = 'HEAP';
  private heap: QueueItem<T>[] = [];

  enqueue(item: QueueItem<T>): number {
    this.heap.push({ ...item });
    this._siftUp(this.heap.length - 1);
    return this.heap.length;
  }

  dequeue(): QueueItem<T> | undefined {
    if (this.heap.length === 0) return undefined;
    const top = this.heap[0];
    const last = this.heap.pop()!;
    if (this.heap.length > 0) {
      this.heap[0] = last;
      this._siftDown(0);
    }
    return top;
  }

  size(): number {
    return this.heap.length;
  }

  applyAging(now = Date.now(), agingStepMs = 500): void {
    for (const item of this.heap) {
      const wait = Math.max(0, now - item.enqueuedAt);
      item.priority += Math.floor(wait / agingStepMs);
    }
    for (let i = Math.floor(this.heap.length / 2) - 1; i >= 0; i--) {
      this._siftDown(i);
    }
  }

  private _higher(a: QueueItem<T>, b: QueueItem<T>): boolean {
    if (a.priority !== b.priority) return a.priority > b.priority;
    return a.enqueuedAt < b.enqueuedAt;
  }

  private _siftUp(idx: number): void {
    while (idx > 0) {
      const parent = Math.floor((idx - 1) / 2);
      if (this._higher(this.heap[idx], this.heap[parent])) {
        [this.heap[idx], this.heap[parent]] = [this.heap[parent], this.heap[idx]];
        idx = parent;
      } else break;
    }
  }

  private _siftDown(idx: number): void {
    const n = this.heap.length;
    while (true) {
      let best = idx;
      const l = 2 * idx + 1;
      const r = 2 * idx + 2;
      if (l < n && this._higher(this.heap[l], this.heap[best])) best = l;
      if (r < n && this._higher(this.heap[r], this.heap[best])) best = r;
      if (best === idx) break;
      [this.heap[idx], this.heap[best]] = [this.heap[best], this.heap[idx]];
      idx = best;
    }
  }
}

export function createQueue<T>(policy: QueuePolicy = 'PRIORITY'): SchedulingQueue<T> {
  switch (policy) {
    case 'FIFO':
      return new FIFOQueue<T>();
    case 'CIRCULAR':
      return new CircularQueue<T>();
    case 'HEAP':
      return new HeapQueue<T>();
    default:
      return new PriorityQueue<T>();
  }
}

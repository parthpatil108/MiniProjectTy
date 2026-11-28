// Team C (L5 Storage): Hand-written B+Tree index with linked leaves for fast range queries.
// Supports configurable order, node splitting, and borrow/merge on delete.
export type IndexKey = string | number;

export interface BPlusInternalNode {
  isLeaf: false;
  keys: IndexKey[];
  children: BPlusNode[];
}

export interface BPlusLeafNode {
  isLeaf: true;
  keys: IndexKey[];
  values: Array<Set<string>>;
  next: BPlusLeafNode | null;
}

export type BPlusNode = BPlusInternalNode | BPlusLeafNode;

function compareKeys(a: IndexKey, b: IndexKey): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  const sa = String(a);
  const sb = String(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

/**
 * True B+Tree index:
 * - Internal nodes hold keys and child pointers only.
 * - Leaf nodes hold keys, Sets of record IDs, and linked `next` pointers for range scans.
 * - Supports configurable order (>= 3), splitting, new-root creation, and delete with borrow/merge.
 */
export class BPlusTree {
  public readonly indexName: string;
  public readonly order: number;
  private readonly maxKeys: number;
  private readonly minLeafKeys: number;
  private readonly minInternalKeys: number;
  public root: BPlusNode;
  public size = 0;

  constructor(indexName = 'bplustree', order = 5) {
    if (order < 3) throw new Error('BPlusTree order must be at least 3');
    this.indexName = indexName;
    this.order = order;
    this.maxKeys = order - 1;
    this.minLeafKeys = Math.ceil((order - 1) / 2);
    this.minInternalKeys = Math.ceil(order / 2) - 1;
    this.root = { isLeaf: true, keys: [], values: [], next: null };
  }

  insert(key: IndexKey, recordId: string): void {
    const split = this._insertInto(this.root, key, recordId);
    if (split) {
      this.root = {
        isLeaf: false,
        keys: [split.promotedKey],
        children: [this.root, split.right],
      };
    }
  }

  private _insertInto(
    node: BPlusNode,
    key: IndexKey,
    recordId: string,
  ): { promotedKey: IndexKey; right: BPlusNode } | null {
    if (node.isLeaf) {
      let i = 0;
      while (i < node.keys.length && compareKeys(key, node.keys[i]) > 0) i++;
      if (i < node.keys.length && compareKeys(key, node.keys[i]) === 0) {
        if (!node.values[i].has(recordId)) {
          node.values[i].add(recordId);
          this.size++;
        }
        return null;
      }
      node.keys.splice(i, 0, key);
      node.values.splice(i, 0, new Set([recordId]));
      this.size++;
      if (node.keys.length <= this.maxKeys) return null;
      return this._splitLeaf(node);
    }

    let childIdx = 0;
    while (childIdx < node.keys.length && compareKeys(key, node.keys[childIdx]) >= 0) {
      childIdx++;
    }
    const split = this._insertInto(node.children[childIdx], key, recordId);
    if (!split) return null;

    node.keys.splice(childIdx, 0, split.promotedKey);
    node.children.splice(childIdx + 1, 0, split.right);
    if (node.keys.length <= this.maxKeys) return null;
    return this._splitInternal(node);
  }

  // Splits a full leaf into two halves, keeps both linked, and copies the first key of the right leaf upward.
  private _splitLeaf(leaf: BPlusLeafNode): { promotedKey: IndexKey; right: BPlusLeafNode } {
    const mid = Math.ceil(leaf.keys.length / 2);
    const right: BPlusLeafNode = {
      isLeaf: true,
      keys: leaf.keys.splice(mid),
      values: leaf.values.splice(mid),
      next: leaf.next,
    };
    leaf.next = right;
    return { promotedKey: right.keys[0], right };
  }

  // Splits a full internal node into two and pushes its middle key up to the parent.
  private _splitInternal(node: BPlusInternalNode): { promotedKey: IndexKey; right: BPlusInternalNode } {
    const mid = Math.floor(node.keys.length / 2);
    const promotedKey = node.keys[mid];
    const rightKeys = node.keys.splice(mid + 1);
    node.keys.pop(); // remove promotedKey from left
    const rightChildren = node.children.splice(mid + 1);
    return {
      promotedKey,
      right: { isLeaf: false, keys: rightKeys, children: rightChildren },
    };
  }

  search(key: IndexKey): Set<string> {
    const leaf = this._findLeaf(key);
    for (let i = 0; i < leaf.keys.length; i++) {
      if (compareKeys(leaf.keys[i], key) === 0) return new Set(leaf.values[i]);
    }
    return new Set();
  }

  // Walks down to the first leaf >= low, then follows leaf.next pointers until keys exceed high.
  rangeQuery(low?: IndexKey | null, high?: IndexKey | null): Set<string> {
    const result = new Set<string>();
    let leaf: BPlusLeafNode | null =
      low !== undefined && low !== null ? this._findLeaf(low) : this._firstLeaf();

    while (leaf) {
      for (let i = 0; i < leaf.keys.length; i++) {
        const k = leaf.keys[i];
        if (low !== undefined && low !== null && compareKeys(k, low) < 0) continue;
        if (high !== undefined && high !== null && compareKeys(k, high) > 0) return result;
        for (const id of leaf.values[i]) result.add(id);
      }
      leaf = leaf.next;
    }
    return result;
  }

  delete(key: IndexKey, recordId: string): boolean {
    const deleted = this._deleteFrom(this.root, key, recordId);
    if (!this.root.isLeaf && this.root.keys.length === 0) {
      this.root = this.root.children[0];
    }
    return deleted;
  }

  private _deleteFrom(node: BPlusNode, key: IndexKey, recordId: string): boolean {
    if (node.isLeaf) {
      const idx = node.keys.findIndex((k) => compareKeys(k, key) === 0);
      if (idx === -1) return false;
      if (!node.values[idx].delete(recordId)) return false;
      this.size = Math.max(0, this.size - 1);
      if (node.values[idx].size === 0) {
        node.keys.splice(idx, 1);
        node.values.splice(idx, 1);
      }
      return true;
    }

    let childIdx = 0;
    while (childIdx < node.keys.length && compareKeys(key, node.keys[childIdx]) >= 0) {
      childIdx++;
    }
    const deleted = this._deleteFrom(node.children[childIdx], key, recordId);
    if (!deleted) return false;

    const child = node.children[childIdx];
    const minKeys = child.isLeaf ? this.minLeafKeys : this.minInternalKeys;
    if (child.keys.length < minKeys) {
      this._rebalanceChild(node, childIdx);
    }
    return true;
  }

  // Fixes an underflowing child by borrowing a key from a sibling or merging two siblings together.
  private _rebalanceChild(parent: BPlusInternalNode, idx: number): void {
    const child = parent.children[idx];
    const left = idx > 0 ? parent.children[idx - 1] : null;
    const right = idx < parent.children.length - 1 ? parent.children[idx + 1] : null;

    if (child.isLeaf) {
      if (left && left.isLeaf && left.keys.length > this.minLeafKeys) {
        child.keys.unshift(left.keys.pop()!);
        child.values.unshift(left.values.pop()!);
        parent.keys[idx - 1] = child.keys[0];
        return;
      }
      if (right && right.isLeaf && right.keys.length > this.minLeafKeys) {
        child.keys.push(right.keys.shift()!);
        child.values.push(right.values.shift()!);
        parent.keys[idx] = right.keys[0];
        return;
      }
      if (left && left.isLeaf) {
        left.keys.push(...child.keys);
        left.values.push(...child.values);
        left.next = child.next;
        parent.keys.splice(idx - 1, 1);
        parent.children.splice(idx, 1);
        return;
      }
      if (right && right.isLeaf) {
        child.keys.push(...right.keys);
        child.values.push(...right.values);
        child.next = right.next;
        parent.keys.splice(idx, 1);
        parent.children.splice(idx + 1, 1);
        return;
      }
      return;
    }

    if (left && !left.isLeaf && left.keys.length > this.minInternalKeys) {
      child.keys.unshift(parent.keys[idx - 1]);
      parent.keys[idx - 1] = left.keys.pop()!;
      child.children.unshift(left.children.pop()!);
      return;
    }
    if (right && !right.isLeaf && right.keys.length > this.minInternalKeys) {
      child.keys.push(parent.keys[idx]);
      parent.keys[idx] = right.keys.shift()!;
      child.children.push(right.children.shift()!);
      return;
    }
    if (left && !left.isLeaf) {
      left.keys.push(parent.keys[idx - 1], ...child.keys);
      left.children.push(...child.children);
      parent.keys.splice(idx - 1, 1);
      parent.children.splice(idx, 1);
      return;
    }
    if (right && !right.isLeaf) {
      child.keys.push(parent.keys[idx], ...right.keys);
      child.children.push(...right.children);
      parent.keys.splice(idx, 1);
      parent.children.splice(idx + 1, 1);
    }
  }

  private _findLeaf(key: IndexKey): BPlusLeafNode {
    let curr = this.root;
    while (!curr.isLeaf) {
      let i = 0;
      while (i < curr.keys.length && compareKeys(key, curr.keys[i]) >= 0) i++;
      curr = curr.children[i];
    }
    return curr;
  }

  private _firstLeaf(): BPlusLeafNode {
    let curr = this.root;
    while (!curr.isLeaf) curr = curr.children[0];
    return curr;
  }

  height(): number {
    let h = 1;
    let curr = this.root;
    while (!curr.isLeaf) {
      curr = curr.children[0];
      h++;
    }
    return h;
  }

  toSortedArray(): Array<{ key: IndexKey; recordId: string }> {
    const out: Array<{ key: IndexKey; recordId: string }> = [];
    let leaf: BPlusLeafNode | null = this._firstLeaf();
    while (leaf) {
      for (let i = 0; i < leaf.keys.length; i++) {
        for (const id of leaf.values[i]) out.push({ key: leaf.keys[i], recordId: id });
      }
      leaf = leaf.next;
    }
    return out;
  }
}

// Team B: Self-balancing AVL tree + hash bucket index for fast candidate shortlist lookups.
// Kept separate from Team C storage indexes and owned solely by Team B.
interface AvlNode {
  key: number; // score
  studentIds: Set<string>;
  height: number;
  left: AvlNode | null;
  right: AvlNode | null;
}

/**
 * Team-B-owned AVL Tree + Hash Shortlist Index (separate from Team C's storage indexes).
 */
export class AvlShortlistIndex {
  private root: AvlNode | null = null;
  private readonly hashBuckets: Array<Array<{ studentId: string; score: number }>>;
  private readonly bucketCap = 32;

  constructor() {
    this.hashBuckets = Array.from({ length: this.bucketCap }, () => []);
  }

  insert(studentId: string, score: number): void {
    this.root = this._insert(this.root, score, studentId);
    const b = this._hash(studentId);
    const existing = this.hashBuckets[b].find((x) => x.studentId === studentId);
    if (existing) existing.score = score;
    else this.hashBuckets[b].push({ studentId, score });
  }

  lookupScore(studentId: string): number | null {
    const b = this._hash(studentId);
    const entry = this.hashBuckets[b].find((x) => x.studentId === studentId);
    return entry ? entry.score : null;
  }

  rangeByScore(minScore: number, maxScore: number): string[] {
    const out: string[] = [];
    const traverse = (node: AvlNode | null) => {
      if (!node) return;
      if (node.key > minScore) traverse(node.left);
      if (node.key >= minScore && node.key <= maxScore) {
        for (const id of node.studentIds) out.push(id);
      }
      if (node.key < maxScore) traverse(node.right);
    };
    traverse(this.root);
    return out;
  }

  height(): number {
    return this.root ? this.root.height : 0;
  }

  private _hash(key: string): number {
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) {
      h ^= key.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) % this.bucketCap;
  }

  private _h(n: AvlNode | null): number {
    return n ? n.height : 0;
  }

  private _balance(n: AvlNode): number {
    return this._h(n.left) - this._h(n.right);
  }

  private _updateHeight(n: AvlNode): void {
    n.height = 1 + Math.max(this._h(n.left), this._h(n.right));
  }

  private _rotateRight(y: AvlNode): AvlNode {
    const x = y.left!;
    const t2 = x.right;
    x.right = y;
    y.left = t2;
    this._updateHeight(y);
    this._updateHeight(x);
    return x;
  }

  private _rotateLeft(x: AvlNode): AvlNode {
    const y = x.right!;
    const t2 = y.left;
    y.left = x;
    x.right = t2;
    this._updateHeight(x);
    this._updateHeight(y);
    return y;
  }

  private _insert(node: AvlNode | null, key: number, studentId: string): AvlNode {
    if (!node) {
      return { key, studentIds: new Set([studentId]), height: 1, left: null, right: null };
    }
    if (key < node.key) node.left = this._insert(node.left, key, studentId);
    else if (key > node.key) node.right = this._insert(node.right, key, studentId);
    else {
      node.studentIds.add(studentId);
      return node;
    }

    this._updateHeight(node);
    const bal = this._balance(node);
    if (bal > 1 && key < node.left!.key) return this._rotateRight(node);
    if (bal < -1 && key > node.right!.key) return this._rotateLeft(node);
    if (bal > 1 && key > node.left!.key) {
      node.left = this._rotateLeft(node.left!);
      return this._rotateRight(node);
    }
    if (bal < -1 && key < node.right!.key) {
      node.right = this._rotateRight(node.right!);
      return this._rotateLeft(node);
    }
    return node;
  }
}

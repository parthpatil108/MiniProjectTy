import { BPlusTree } from '../../src/storage/indexes/bplustree';

describe('BPlusTree', () => {
  test('splits leaf and internal nodes, creates new root, and preserves linked leaf order', () => {
    const tree = new BPlusTree('cgpa', 4);
    const values = [9.5, 6.2, 8.1, 7.4, 9.1, 6.8, 8.7, 7.9, 9.8, 5.5, 8.4, 7.0];
    values.forEach((v, idx) => tree.insert(v, `STU-${idx}`));

    expect(tree.height()).toBeGreaterThanOrEqual(2);
    expect(tree.root.isLeaf).toBe(false);

    const sorted = tree.toSortedArray().map((x) => x.key as number);
    expect(sorted).toEqual([...values].sort((a, b) => a - b));

    const range = Array.from(tree.rangeQuery(7.0, 9.0));
    expect(range).toHaveLength(6);
  });

  test('deletes keys with borrow/merge underflow handling and keeps rangeQuery accurate', () => {
    const tree = new BPlusTree('cgpa', 4);
    for (let i = 1; i <= 15; i++) {
      tree.insert(i, `R-${i}`);
    }
    expect(tree.size).toBe(15);

    for (let i = 1; i <= 10; i++) {
      expect(tree.delete(i, `R-${i}`)).toBe(true);
    }
    expect(tree.size).toBe(5);
    const remaining = tree.toSortedArray().map((x) => x.key);
    expect(remaining).toEqual([11, 12, 13, 14, 15]);
    expect(Array.from(tree.rangeQuery(12, 14))).toEqual(['R-12', 'R-13', 'R-14']);
  });
});

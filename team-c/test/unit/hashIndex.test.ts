import { HashIndex } from '../../src/storage/indexes/hashIndex';

describe('HashIndex', () => {
  test('handles collisions via chaining and resizes when load factor exceeds 0.75', () => {
    const idx = new HashIndex('idempotency_key', 8);
    expect(idx.capacity).toBe(8);

    // Insert enough keys to force multiple rehashes (8 -> 16 -> 32 -> 64)
    for (let i = 0; i < 40; i++) {
      idx.put(`idem-key-${i}`, `APP-${i}`);
    }

    expect(idx.capacity).toBeGreaterThanOrEqual(64);
    expect(idx.loadFactor()).toBeLessThanOrEqual(0.75);
    expect(idx.size).toBe(40);

    for (let i = 0; i < 40; i++) {
      expect(Array.from(idx.get(`idem-key-${i}`))).toEqual([`APP-${i}`]);
    }

    expect(idx.remove('idem-key-10', 'APP-10')).toBe(true);
    expect(idx.has('idem-key-10')).toBe(false);
  });
});

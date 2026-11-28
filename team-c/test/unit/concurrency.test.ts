import { DeadlockError, LockManager } from '../../src/concurrency/lockManager';

describe('LockManager & Wait-For Graph Deadlock Detection', () => {
  test('detects cycle when two transactions request locks in opposite order and aborts youngest', async () => {
    const lm = new LockManager(1000);
    await lm.acquire('txn-1', 'drives', 'DRV001', 'X');
    await new Promise((r) => setTimeout(r, 10));
    await lm.acquire('txn-2', 'applications', 'APP001', 'X');

    const p1 = lm.acquire('txn-1', 'applications', 'APP001', 'X');
    await expect(lm.acquire('txn-2', 'drives', 'DRV001', 'X')).rejects.toThrow(DeadlockError);

    expect(lm.telemetry().detectedCycles.length).toBe(1);
    lm.releaseAll('txn-2');
    await p1;
    lm.releaseAll('txn-1');
  });
});

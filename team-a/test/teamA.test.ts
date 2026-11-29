import request from 'supertest';
import { createTeamAApp } from '../src/server';
import { CircularQueue, FIFOQueue, HeapQueue, PriorityQueue } from '../src/queue/queues';
import { evaluateEligibility } from '../src/rules/ruleEngine';

describe('Team A — Eligibility, Queues & Slot Locks', () => {
  test('queue variants (FIFO, Circular, Priority, Heap + aging) preserve expected ordering', () => {
    const fifo = new FIFOQueue<string>();
    fifo.enqueue({ id: '1', payload: 'a', priority: 1, enqueuedAt: 1 });
    fifo.enqueue({ id: '2', payload: 'b', priority: 10, enqueuedAt: 2 });
    expect(fifo.dequeue()?.payload).toBe('a');

    const circ = new CircularQueue<string>(2);
    circ.enqueue({ id: '1', payload: 'x', priority: 1, enqueuedAt: 1 });
    circ.enqueue({ id: '2', payload: 'y', priority: 1, enqueuedAt: 2 });
    circ.enqueue({ id: '3', payload: 'z', priority: 1, enqueuedAt: 3 });
    expect(circ.dequeue()?.payload).toBe('x');
    expect(circ.size()).toBe(2);

    const prio = new PriorityQueue<string>();
    prio.enqueue({ id: 'low', payload: 'low', priority: 1, enqueuedAt: 0 });
    prio.enqueue({ id: 'high', payload: 'high', priority: 5, enqueuedAt: 2800 });
    prio.applyAging(3000, 500); // low gains +6 -> 7, high gains 0 -> 5
    expect(prio.dequeue()?.id).toBe('low');

    const heap = new HeapQueue<string>();
    heap.enqueue({ id: 'a', payload: 'a', priority: 2, enqueuedAt: 1 });
    heap.enqueue({ id: 'b', payload: 'b', priority: 9, enqueuedAt: 2 });
    expect(heap.dequeue()?.id).toBe('b');
  });

  test('rule-chaining strategies evaluate student eligibility consistently', () => {
    const student = {
      student_id: '2403036',
      name: 'Aditya',
      email: '2403036@ritindia.edu',
      branch: 'CSE',
      cgpa: 9.2,
      backlogs: 0,
      attendance: 92,
      skills: ['C++', 'Distributed Systems'],
      academic_verified: true,
    };
    const criteria = {
      min_cgpa: 8.5,
      max_backlogs: 0,
      allowed_branches: ['CSE', 'IT'],
      min_attendance: 85,
      required_skill_tags: ['C++'],
    };

    expect(evaluateEligibility(student, criteria, 'DECISION_TREE').eligibility_result).toBe('ELIGIBLE');
    expect(evaluateEligibility(student, criteria, 'SEQUENTIAL_AND').eligibility_result).toBe('ELIGIBLE');
    expect(evaluateEligibility(student, criteria, 'WEIGHTED_PRIORITY').eligibility_result).toBe('ELIGIBLE');

    const ineligible = { ...student, cgpa: 6.5 };
    expect(evaluateEligibility(ineligible, criteria, 'SEQUENTIAL_AND').failed_rules).toContain('MIN_CGPA');
  });

  test('deduplicates duplicate request_id and supports idempotent lease release', async () => {
    const { app } = createTeamAApp();

    const r1 = await request(app).post('/api/v1/eligibility/requests').send({
      request_id: 'REQ-DEDUPE-1',
      application_id: 'APP-1',
      student_id: '2403036',
      drive_id: 'DRV001',
    });
    expect(r1.status).toBe(202);
    expect(r1.body.data.decision.lease_id).toBeTruthy();
    expect(r1.body.data.decision.decision_metrics).toHaveProperty('evaluation_time_ms');

    const r2 = await request(app).post('/api/v1/eligibility/requests').send({
      request_id: 'REQ-DEDUPE-1',
      application_id: 'APP-1',
      student_id: '2403036',
      drive_id: 'DRV001',
    });
    expect(r2.status).toBe(202);
    expect(r2.body.data.deduplicated).toBe(true);
    expect(r2.body.data.decision.decision_id).toBe(r1.body.data.decision.decision_id);

    const leaseId = r1.body.data.decision.lease_id as string;
    const rel1 = await request(app).delete(`/internal/v1/locks/${leaseId}`);
    expect(rel1.status).toBe(200);
    expect(rel1.body.data.alreadyReleased).toBe(false);

    const rel2 = await request(app).delete(`/internal/v1/locks/${leaseId}`);
    expect(rel2.status).toBe(200);
    expect(rel2.body.data.alreadyReleased).toBe(true);
  });

  test('all three rule-chaining strategies agree on ELIGIBLE, CONDITIONAL, and NOT_ELIGIBLE skill cases', async () => {
    const baseStudent = {
      student_id: '2403036',
      name: 'Aditya',
      email: '2403036@ritindia.edu',
      branch: 'CSE',
      cgpa: 9.0,
      backlogs: 0,
      attendance: 90,
      skills: ['java', 'sql', 'oop', 'dbms', 'testing'],
      academic_verified: true,
    };
    const criteria = {
      min_cgpa: 7.5,
      max_backlogs: 0,
      allowed_branches: ['CSE', 'IT'],
      min_attendance: 75,
      required_skill_tags: ['java', 'sql', 'oop'],
      preferred_skills: [
        { skill: 'dbms', weightage: 60 },
        { skill: 'testing', weightage: 40 },
      ],
    };
    const condStudent = { ...baseStudent, skills: ['java', 'sql', 'oop', 'testing'] }; // 40% pref < 50%
    const failStudent = { ...baseStudent, skills: ['java', 'sql'] }; // missing required oop

    for (const strat of ['SEQUENTIAL_AND', 'WEIGHTED_PRIORITY', 'DECISION_TREE'] as const) {
      expect(evaluateEligibility(baseStudent, criteria, strat).eligibility_result).toBe('ELIGIBLE');
      expect(evaluateEligibility(condStudent, criteria, strat).eligibility_result).toBe('CONDITIONAL');
      const failOut = evaluateEligibility(failStudent, criteria, strat);
      expect(failOut.eligibility_result).toBe('NOT_ELIGIBLE');
      expect(failOut.missing_required_skills).toContain('Object-Oriented Programming');
    }

    const { app } = createTeamAApp();
    const evalRes = await request(app).post('/internal/v1/rules/evaluate').send({ drive_id: 'DRV001', compare_all: true });
    expect(evalRes.status).toBe(200);
    expect(evalRes.body.data.strategies).toHaveLength(3);
    for (const s of evalRes.body.data.strategies) {
      expect(s.accuracy_vs_reference_percent).toBe(100);
    }

    const dl = await request(app).post('/internal/v1/deadlocks/analyse').send({});
    expect(dl.status).toBe(200);
    expect(dl.body.data.cycle_detected).toBe(true);
  });
});

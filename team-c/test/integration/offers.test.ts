import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { ROLES, signJwt } from '../../../shared/src/commonEnvelope';
import { seedDatabase } from '../../seed/seedData';
import { createTeamCApp } from '../../server';
import { teamAClient } from '../../src/services/teamAClient';

describe('Team C Integration: Idempotency, Atomic Offer Commit, Compensation, Version Mismatch', () => {
  let tmpDir: string;
  let app: ReturnType<typeof createTeamCApp>['app'];
  let storage: ReturnType<typeof createTeamCApp>['storage'];
  let studentToken: string;
  let tpoToken: string;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teamc-int-'));
    await seedDatabase(tmpDir);
    const ctx = createTeamCApp(tmpDir);
    app = ctx.app;
    storage = ctx.storage;
    studentToken = signJwt({
      sub: 'USR-2403036',
      role: ROLES.STUDENT,
      name: 'Aditya Joshi',
      email: '2403036@ritindia.edu',
      student_id: '2403036',
    });
    tpoToken = signJwt({
      sub: 'USR-TPO-001',
      role: ROLES.FACULTY_TPO,
      name: 'Dr. Meera Kulkarni',
      email: 'tpo@ritindia.edu',
      student_id: null,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test('concurrent applications with same Idempotency-Key create 1 record; different body returns IDEMPOTENCY_CONFLICT', async () => {
    jest.spyOn(teamAClient, 'submitEligibilityRequest').mockResolvedValue({ request_id: 'req-1' });

    const body = { student_id: '2403036', drive_id: 'DRV001', resume_version: 'v1', consent: true };
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app)
          .post('/api/v1/applications')
          .set('Authorization', `Bearer ${studentToken}`)
          .set('Idempotency-Key', 'idem-concurrent-1')
          .send(body),
      ),
    );

    const createdIds = new Set(results.map((r) => r.body.data.application_id));
    expect(createdIds.size).toBe(1);
    expect(storage.getTable('applications').rows.size).toBe(1);

    const conflict = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .set('Idempotency-Key', 'idem-concurrent-1')
      .send({ ...body, drive_id: 'DRV002' });

    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('IDEMPOTENCY_CONFLICT');
  });

  test('4-record atomic offer commit decrements seats, writes audit + outbox, and compensates + releases lease on failure', async () => {
    jest.spyOn(teamAClient, 'submitEligibilityRequest').mockResolvedValue({ request_id: 'req-2' });
    const releaseSpy = jest.spyOn(teamAClient, 'releaseLease').mockResolvedValue(undefined);

    const appRes = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .set('Idempotency-Key', 'idem-offer-1')
      .send({ student_id: '2403036', drive_id: 'DRV002', resume_version: 'v1', consent: true });
    const appId = appRes.body.data.application_id as string;

    // Advance state to SELECTED via valid transitions
    for (const s of ['SCREENING', 'RULE_EVALUATED', 'SHORTLISTED', 'INTERVIEW_SCHEDULED', 'SELECTED']) {
      const tr = await request(app)
        .post(`/internal/v1/applications/${appId}/transition`)
        .set('Authorization', `Bearer ${tpoToken}`)
        .send({ state: s });
      expect(tr.status).toBe(200);
    }

    const currentApp = storage.getById('applications', appId)!;

    // Wrong expectedVersion triggers VERSION_MISMATCH + compensation + lease release
    const failCommit = await request(app)
      .post('/internal/v1/offers/commit')
      .send({
        application_id: appId,
        decision_id: 'DEC-1',
        lease_id: 'LEASE-99',
        expectedVersion: 999,
      });
    expect(failCommit.status).toBe(409);
    expect(failCommit.body.error.code).toBe('VERSION_MISMATCH');
    expect(releaseSpy).toHaveBeenCalledWith('LEASE-99', expect.any(String), undefined);

    // Valid commit
    const freshApp = storage.getById('applications', appId)!;
    const okCommit = await request(app)
      .post('/internal/v1/offers/commit')
      .send({
        application_id: appId,
        decision_id: 'DEC-1',
        lease_id: 'LEASE-100',
        expectedVersion: freshApp._version,
      });
    expect(okCommit.status).toBe(200);
    expect(okCommit.body.data.commit_status).toBe('COMMITTED');
    expect(okCommit.body.data.application.state).toBe('OFFER_ISSUED');
    expect(storage.getById('drives', 'DRV002')!.seats).toBe(0);
    expect(storage.auditLog.readOutbox().some((e) => e.action === 'OFFER_COMMITTED')).toBe(true);
    expect(currentApp._version).toBeLessThanOrEqual(freshApp._version);
  });

  test('PATCH /internal/v1/drives/:id returns VERSION_MISMATCH on stale expectedVersion', async () => {
    const patchRes = await request(app)
      .patch('/internal/v1/drives/DRV001')
      .send({ seats: 5, expectedVersion: 99 });
    expect(patchRes.status).toBe(409);
    expect(patchRes.body.error.code).toBe('VERSION_MISMATCH');
  });
});

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { ROLES, signJwt } from '../../../shared/src/commonEnvelope';
import { seedDatabase } from '../../seed/seedData';
import { createTeamCApp } from '../../server';

describe('Team C Contract: Audit, Reports & Recovery Verify', () => {
  let tmpDir: string;
  let app: ReturnType<typeof createTeamCApp>['app'];
  let adminToken: string;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teamc-contract-'));
    await seedDatabase(tmpDir);
    app = createTeamCApp(tmpDir).app;
    adminToken = signJwt({
      sub: 'USR-ADM-001',
      role: ROLES.PLACEMENT_ADMIN,
      name: 'Vikram Deshpande',
      email: 'admin@ritindia.edu',
      student_id: null,
    });
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test('returns standard envelopes for /healthz, /api/v1/audit, /api/v1/reports/placement-performance, and /internal/v1/recovery/verify', async () => {
    const h = await request(app).get('/healthz');
    expect(h.status).toBe(200);
    expect(h.body.data.status).toBe('ok');
    expect(h.body.meta.api_version).toBe('v1');

    const auditRes = await request(app)
      .get('/api/v1/audit')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(auditRes.status).toBe(200);
    expect(Array.isArray(auditRes.body.data.entries)).toBe(true);
    expect(auditRes.body.data.entries.length).toBeGreaterThanOrEqual(28);

    const perfRes = await request(app)
      .get('/api/v1/reports/placement-performance')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(perfRes.status).toBe(200);
    expect(perfRes.body.data.total_students).toBe(22);
    expect(perfRes.body.data.total_drives).toBe(6);

    const recRes = await request(app).post('/internal/v1/recovery/verify');
    expect(recRes.status).toBe(200);
    expect(recRes.body.data.status).toBe('VERIFIED');
  });
});

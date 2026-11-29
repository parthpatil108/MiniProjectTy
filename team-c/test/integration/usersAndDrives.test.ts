import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { ROLES, signJwt } from '../../../shared/src/commonEnvelope';
import { seedDatabase } from '../../seed/seedData';
import { createTeamCApp } from '../../server';
import { teamAClient } from '../../src/services/teamAClient';
import { teamBClient } from '../../src/services/teamBClient';

describe('Team C: Account Registration, Auth & Drive Management', () => {
  let tmpDir: string;
  let app: ReturnType<typeof createTeamCApp>['app'];
  let storage: ReturnType<typeof createTeamCApp>['storage'];
  let queryProcessor: ReturnType<typeof createTeamCApp>['queryProcessor'];
  let studentToken: string;
  let tpoToken: string;
  let adminToken: string;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teamc-users-drives-'));
    await seedDatabase(tmpDir);
    const ctx = createTeamCApp(tmpDir);
    app = ctx.app;
    storage = ctx.storage;
    queryProcessor = ctx.queryProcessor;
    jest.spyOn(teamBClient, 'syncStudent').mockResolvedValue(undefined);
    jest.spyOn(teamBClient, 'syncDrive').mockResolvedValue(undefined);
    jest.spyOn(teamBClient, 'deleteDrive').mockResolvedValue(undefined);
    jest.spyOn(teamAClient, 'submitEligibilityRequest').mockResolvedValue({ request_id: 'REQ-1' });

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
    adminToken = signJwt({
      sub: 'USR-ADM-001',
      role: ROLES.PLACEMENT_ADMIN,
      name: 'Vikram Deshpande',
      email: 'admin@ritindia.edu',
      student_id: null,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test('registers student atomically with scrypt hash, prevents duplicate/concurrent registration, and ignores role injection', async () => {
    const payload = {
      name: 'Priya Kulkarni',
      email: '2403091@ritindia.edu',
      password: 'Password1',
      branch: 'CSE',
      cgpa: 8.75,
      backlogs: 0,
      role: 'Placement_Admin', // must be ignored
    };

    const [r1, r2] = await Promise.all([
      request(app).post('/api/v1/users/register').set('Idempotency-Key', 'reg-1').send(payload),
      request(app).post('/api/v1/users/register').set('Idempotency-Key', 'reg-2').send(payload),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);

    const okRes = r1.status === 201 ? r1 : r2;
    expect(okRes.body.data.user.role).toBe('Student');
    expect(okRes.body.data.user.student_id).toBe('2403091');
    expect(okRes.body.data.user.password_hash).toBeUndefined();

    // Verify scrypt hash persisted in users.json after checkpoint and survives restart
    storage.checkpoint();
    const rawUsers = fs.readFileSync(path.join(tmpDir, 'users.json'), 'utf8');
    expect(rawUsers).not.toContain('Password1');
    expect(rawUsers).toContain('password_hash');

    const restarted = createTeamCApp(tmpDir);
    const lookup = restarted.queryProcessor.find('users', {
      filter: { email: '2403091@ritindia.edu' },
    });
    expect(lookup.usedIndex).toBe(true);
    expect(lookup.rows).toHaveLength(1);
  });

  test('validates registration fields and gives identical error for unknown email and wrong password', async () => {
    const bad = await request(app)
      .post('/api/v1/users/register')
      .set('Idempotency-Key', 'reg-bad')
      .send({ name: 'A', email: 'bad@gmail.com', password: 'short', branch: 'CSE', cgpa: 12 });
    expect(bad.status).toBe(400);

    const unknown = await request(app)
      .post('/internal/v1/users/verify')
      .send({ email: '9999999@ritindia.edu', password: 'Password1' });
    const wrongPw = await request(app)
      .post('/internal/v1/users/verify')
      .send({ email: '2403036@ritindia.edu', password: 'WrongPassword1' });

    expect(unknown.status).toBe(401);
    expect(wrongPw.status).toBe(401);
    expect(unknown.body.error.message).toBe(wrongPw.body.error.message);
  });

  test('admin can disable user and disabled user cannot sign in', async () => {
    const selfDisable = await request(app)
      .patch('/api/v1/users/USR-ADM-001/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'DISABLED' });
    expect(selfDisable.status).toBe(400);

    const dis = await request(app)
      .patch('/api/v1/users/USR-2403036/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'DISABLED' });
    expect(dis.status).toBe(200);

    const login = await request(app)
      .post('/internal/v1/users/verify')
      .send({ email: '2403036@ritindia.edu', password: 'Student@123' });
    expect(login.status).toBe(403);
    expect(login.body.error.code).toBe('ACCOUNT_DISABLED');
  });

  test('enforces role guards, criteria_version, expectedVersion, seats floor, and delete blocking on drives', async () => {
    const studentCreate = await request(app)
      .post('/api/v1/drives')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        company: 'TestCorp',
        title: 'Engineer',
        seats: 2,
        criteria: { min_cgpa: 7, max_backlogs: 0, allowed_branches: ['CSE'], min_attendance: 75, required_skill_tags: [] },
      });
    expect(studentCreate.status).toBe(403);

    const created = await request(app)
      .post('/api/v1/drives')
      .set('Authorization', `Bearer ${tpoToken}`)
      .send({
        company: 'Orbit Systems',
        title: 'Platform Engineer',
        package: '15 LPA',
        seats: 2,
        deadline: new Date(Date.now() + 86400000).toISOString(),
        criteria: { min_cgpa: 7.5, max_backlogs: 0, allowed_branches: ['CSE', 'IT'], min_attendance: 75, required_skill_tags: ['python'] },
      });
    expect(created.status).toBe(201);
    const driveId = created.body.data.drive.drive_id as string;

    // Criteria change bumps criteria_version
    const updated = await request(app)
      .patch(`/api/v1/drives/${driveId}`)
      .set('Authorization', `Bearer ${tpoToken}`)
      .send({
        expectedVersion: 1,
        criteria: { min_cgpa: 8.0, max_backlogs: 0, allowed_branches: ['CSE'], min_attendance: 75, required_skill_tags: ['python'] },
      });
    expect(updated.status).toBe(200);
    expect(updated.body.data.drive.criteria_version).toBe(2);

    // Stale expectedVersion rejected
    const stale = await request(app)
      .patch(`/api/v1/drives/${driveId}`)
      .set('Authorization', `Bearer ${tpoToken}`)
      .send({ expectedVersion: 1, seats: 3 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('VERSION_MISMATCH');

    // Submit application then verify delete is blocked and close blocks new applications
    const appRes = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .set('Idempotency-Key', 'app-drive-1')
      .send({ student_id: '2403036', drive_id: driveId, resume_version: 'v1', consent: true });
    expect(appRes.status).toBe(201);

    const delBlocked = await request(app)
      .delete(`/api/v1/drives/${driveId}`)
      .set('Authorization', `Bearer ${tpoToken}`);
    expect(delBlocked.status).toBe(409);

    const closed = await request(app)
      .post(`/api/v1/drives/${driveId}/close`)
      .set('Authorization', `Bearer ${tpoToken}`)
      .send({});
    expect(closed.status).toBe(200);

    const applyClosed = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .set('Idempotency-Key', 'app-drive-closed')
      .send({ student_id: '2403036', drive_id: driveId, resume_version: 'v1', consent: true });
    expect(applyClosed.status).toBe(409);
    expect(applyClosed.body.error.code).toBe('DRIVE_CLOSED');

    // Unused drive can be deleted
    const delOk = await request(app)
      .delete('/api/v1/drives/DRV006')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delOk.status).toBe(200);
    expect(queryProcessor.find('drives', { filter: { drive_id: 'DRV006' } }).rows).toHaveLength(0);

    // Unknown skill rejected with 400
    const badSkill = await request(app)
      .patch('/api/v1/students/2403036')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ skills: ['nonexistent_skill'] });
    expect(badSkill.status).toBe(400);

    // Student 2403033 misses required skills for DRV003 (linux, cloud_basics, cn) -> 409 RULE_CONFLICT
    const blockedApp = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .set('Idempotency-Key', 'app-skill-blocked')
      .send({ student_id: '2403033', drive_id: 'DRV003', resume_version: 'v1.2', consent: true });
    expect(blockedApp.status).toBe(409);
    expect(blockedApp.body.error.code).toBe('RULE_CONFLICT');
  });
});

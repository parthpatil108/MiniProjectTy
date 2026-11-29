import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { seedDatabase } from '../../team-c/seed/seedData';
import { createTeamCApp } from '../../team-c/server';
import { createTeamDApp } from '../server';

describe('Team D BFF', () => {
  let tmpDir: string;
  let serverC: http.Server;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teamd-bff-'));
    await seedDatabase(tmpDir);
    const { app: appC } = createTeamCApp(tmpDir);
    serverC = http.createServer(appC);
    await new Promise<void>((resolve) => serverC.listen(0, resolve));
    const addr = serverC.address() as { port: number };
    process.env.TEAM_C_URL = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      serverC.closeAllConnections?.();
      serverC.close(() => resolve());
    });
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test('verifies login against Team C users table and registers new student into JWT session', async () => {
    const app = createTeamDApp();

    const health = await request(app).get('/healthz');
    expect(health.status).toBe(200);
    expect(health.body.data.status).toBe('ok');

    const bad = await request(app)
      .post('/api/v1/ui/session')
      .send({ email: '2403036@ritindia.edu', password: 'wrong' });
    expect(bad.status).toBe(401);

    const ok = await request(app)
      .post('/api/v1/ui/session')
      .send({ email: '2403036@ritindia.edu', password: 'Student@123' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.token).toBeTruthy();
    expect(ok.body.data.user.role).toBe('Student');

    const reg = await request(app)
      .post('/api/v1/ui/register')
      .send({
        name: 'Rohan Desai',
        email: '2403088@ritindia.edu',
        password: 'Password1',
        branch: 'IT',
        cgpa: 8.4,
        backlogs: 0,
      });
    expect(reg.status).toBe(201);
    expect(reg.body.data.token).toBeTruthy();
    expect(reg.body.data.user.student_id).toBe('2403088');
  });

  test('maps downstream unavailability to UPSTREAM_UNAVAILABLE (502)', async () => {
    const app = createTeamDApp();
    const login = await request(app)
      .post('/api/v1/ui/session')
      .send({ email: 'admin@ritindia.edu', password: 'Admin@12345' });

    const origFetch = global.fetch;
    global.fetch = jest.fn().mockRejectedValue(new Error('ECONNREFUSED')) as typeof fetch;
    try {
      const dash = await request(app)
        .get('/api/v1/ui/dashboard')
        .set('Authorization', `Bearer ${login.body.data.token}`);
      expect(dash.status).toBe(502);
      expect(dash.body.error.code).toBe('UPSTREAM_UNAVAILABLE');
    } finally {
      global.fetch = origFetch;
    }
  });

  test('enforces role-based 403 FORBIDDEN on staff and admin BFF endpoints', async () => {
    const app = createTeamDApp();
    const stuLogin = await request(app)
      .post('/api/v1/ui/session')
      .send({ email: '2403036@ritindia.edu', password: 'Student@123' });
    const stuToken = stuLogin.body.data.token as string;

    const tpoLogin = await request(app)
      .post('/api/v1/ui/session')
      .send({ email: 'tpo@ritindia.edu', password: 'Tpo@12345' });
    const tpoToken = tpoLogin.body.data.token as string;

    // Student cannot call staff or admin endpoints
    for (const [method, url] of [
      ['post', '/api/v1/drives'],
      ['get', '/api/v1/users'],
      ['get', '/api/v1/audit'],
      ['get', '/api/v1/ui/reports/placement-performance'],
      ['post', '/internal/v1/deadlocks/analyse'],
      ['post', '/internal/v1/recovery/verify'],
    ] as const) {
      const res = await request(app)[method](url).set('Authorization', `Bearer ${stuToken}`).send({});
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }

    // TPO cannot call Admin-only endpoints
    for (const [method, url] of [
      ['get', '/api/v1/users'],
      ['post', '/internal/v1/recovery/verify'],
      ['post', '/internal/v1/deadlocks/analyse'],
      ['post', '/internal/v1/benchmarks/index-compare'],
    ] as const) {
      const res = await request(app)[method](url).set('Authorization', `Bearer ${tpoToken}`).send({});
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }
  });
});

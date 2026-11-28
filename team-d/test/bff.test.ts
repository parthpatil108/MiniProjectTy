import request from 'supertest';
import { createTeamDApp } from '../server';

describe('Team D BFF', () => {
  test('issues JWT session for seeded users and rejects invalid credentials', async () => {
    const app = createTeamDApp();

    const health = await request(app).get('/healthz');
    expect(health.status).toBe(200);
    expect(health.body.data.status).toBe('ok');

    const bad = await request(app)
      .post('/api/v1/ui/session')
      .send({ email: 'aditya.joshi@campus.edu', password: 'wrong' });
    expect(bad.status).toBe(401);
    expect(bad.body.error.code).toBe('UNAUTHORIZED');

    const ok = await request(app)
      .post('/api/v1/ui/session')
      .send({ email: 'aditya.joshi@campus.edu', password: 'student-demo-pass' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.token).toBeTruthy();
    expect(ok.body.data.user.role).toBe('Student');

    const me = await request(app)
      .get('/api/v1/ui/session')
      .set('Authorization', `Bearer ${ok.body.data.token}`);
    expect(me.status).toBe(200);
    expect(me.body.data.user.student_id).toBe('STU001');
  });

  test('maps downstream unavailability to UPSTREAM_UNAVAILABLE (502)', async () => {
    const app = createTeamDApp();
    const login = await request(app)
      .post('/api/v1/ui/session')
      .send({ email: 'admin@campus.edu', password: 'admin-demo-pass' });

    // Without Team C running on port 3003 in unit test mode, dashboard returns 502 UPSTREAM_UNAVAILABLE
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
});

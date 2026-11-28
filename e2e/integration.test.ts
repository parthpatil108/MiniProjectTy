import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { createTeamAApp } from '../team-a/src/server';
import { createTeamBApp } from '../team-b/src/server';
import { seedDatabase } from '../team-c/seed/seedData';
import { createTeamCApp } from '../team-c/server';
import { createTeamDApp } from '../team-d/server';

function listen(app: http.RequestListener): Promise<{ server: http.Server; port: number }> {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, () => {
      const addr = server.address() as { port: number };
      resolve({ server, port: addr.port });
    });
  });
}

describe('Full-Stack E2E Integration (Teams A, B, C, D)', () => {
  let tmpDir: string;
  let servers: http.Server[] = [];
  let urlD = '';
  let urlC = '';

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'placement-e2e-'));
    await seedDatabase(tmpDir);

    const a = await listen(createTeamAApp().app);
    const b = await listen(createTeamBApp().app);
    process.env.TEAM_A_URL = `http://127.0.0.1:${a.port}`;
    process.env.TEAM_B_URL = `http://127.0.0.1:${b.port}`;

    const c = await listen(createTeamCApp(tmpDir).app);
    process.env.TEAM_C_URL = `http://127.0.0.1:${c.port}`;
    urlC = process.env.TEAM_C_URL;

    const d = await listen(createTeamDApp());
    urlD = `http://127.0.0.1:${d.port}`;
    servers = [a.server, b.server, c.server, d.server];
  });

  afterAll(async () => {
    await Promise.all(
      servers.map(
        (s) =>
          new Promise<void>((res) => {
            s.closeAllConnections?.();
            s.close(() => res());
          }),
      ),
    );
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test('propagates X-Correlation-ID end-to-end and prevents concurrent duplicate applications', async () => {
    const cid = uuidv4();
    const loginRes = await fetch(`${urlD}/api/v1/ui/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Correlation-ID': cid },
      body: JSON.stringify({ email: 'aditya.joshi@campus.edu', password: 'student-demo-pass' }),
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.headers.get('x-correlation-id')).toBe(cid);
    const loginJson = (await loginRes.json()) as { data: { token: string } };
    const token = loginJson.data.token;

    const idemKey = `e2e-idem-${uuidv4()}`;
    const appPayload = { student_id: 'STU001', drive_id: 'DRV001', resume_version: 'v1', consent: true };

    const responses = await Promise.all(
      Array.from({ length: 4 }, () =>
        fetch(`${urlD}/api/v1/applications`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            'X-Correlation-ID': cid,
            'Idempotency-Key': idemKey,
          },
          body: JSON.stringify(appPayload),
        }).then((r) => r.json() as Promise<{ data: { application_id: string }; meta: { correlation_id: string } }>),
      ),
    );

    const uniqueIds = new Set(responses.map((r) => r.data.application_id));
    expect(uniqueIds.size).toBe(1);
    for (const r of responses) {
      expect(r.meta.correlation_id).toBe(cid);
    }

    // Verify audit log in Team C recorded the exact correlation ID
    const adminLogin = await fetch(`${urlD}/api/v1/ui/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@campus.edu', password: 'admin-demo-pass' }),
    }).then((r) => r.json() as Promise<{ data: { token: string } }>);

    const auditRes = await fetch(`${urlC}/api/v1/audit?correlation_id=${cid}`, {
      headers: { Authorization: `Bearer ${adminLogin.data.token}` },
    }).then((r) => r.json() as Promise<{ data: { entries: Array<{ correlation_id: string }> } }>);

    expect(auditRes.data.entries.length).toBeGreaterThanOrEqual(1);
    expect(auditRes.data.entries[0].correlation_id).toBe(cid);
  });
});

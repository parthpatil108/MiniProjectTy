import fs from 'node:fs';
import path from 'node:path';
import express, { Express, NextFunction, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import {
  API_VERSION,
  ROLES,
  TokenPayload,
  UserAccount,
  log,
  resolveCorrelationId,
  signJwt,
  verifyJwt,
} from '../shared/src/commonEnvelope';
import {
  ForbiddenError,
  UnauthorizedError,
  UpstreamUnavailableError,
  ValidationError,
  errorHandler,
} from '../shared/src/errorEnvelope';
import { sendSuccess } from '../shared/src/responseEnvelope';
import { SKILL_CATALOG } from '../shared/src/skillCatalog';

interface AuthedRequest extends Request {
  correlationId: string;
  user?: TokenPayload;
  rawAuth?: string;
}

async function callJson<T>(
  url: string,
  init: RequestInit,
  correlationId: string,
  serviceName: string,
): Promise<{ status: number; body: T }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        'X-Correlation-ID': correlationId,
        'X-API-Version': API_VERSION,
        ...(init.headers || {}),
      },
      signal: controller.signal,
    });
    const text = await res.text();
    const parsed = (text ? JSON.parse(text) : {}) as T;
    if (res.status >= 500) {
      throw new UpstreamUnavailableError(serviceName, `${serviceName} returned ${res.status}`);
    }
    return { status: res.status, body: parsed };
  } catch (err) {
    if (err instanceof UpstreamUnavailableError) throw err;
    throw new UpstreamUnavailableError(
      serviceName,
      err instanceof Error ? err.message : `${serviceName} unreachable`,
    );
  } finally {
    clearTimeout(timer);
  }
}

export function createTeamDApp(): Express {
  const app = express();
  app.use(express.json());

  app.use((req, res, next) => {
    const cid = resolveCorrelationId(req.header('X-Correlation-ID'));
    (req as AuthedRequest).correlationId = cid;
    res.setHeader('X-Correlation-ID', cid);
    res.setHeader('X-API-Version', API_VERSION);
    next();
  });

  const teamAUrl = process.env.TEAM_A_URL || 'http://127.0.0.1:3001';
  const teamBUrl = process.env.TEAM_B_URL || 'http://127.0.0.1:3002';
  const teamCUrl = process.env.TEAM_C_URL || 'http://127.0.0.1:3003';
  const startedAt = Date.now();

  const requireSession = (req: Request, _res: Response, next: NextFunction) => {
    const auth = req.header('Authorization');
    if (!auth || !auth.startsWith('Bearer ')) {
      return next(new UnauthorizedError('Missing session token'));
    }
    const payload = verifyJwt(auth.slice(7).trim());
    if (!payload) {
      return next(new UnauthorizedError('Invalid or expired session token'));
    }
    (req as AuthedRequest).user = payload;
    (req as AuthedRequest).rawAuth = auth;
    next();
  };

  app.get('/healthz', (req, res) => {
    const r = req as AuthedRequest;
    return sendSuccess(
      res,
      { status: 'ok', service: 'team-d', uptimeSec: Math.floor((Date.now() - startedAt) / 1000) },
      r.correlationId,
    );
  });

  app.post('/api/v1/ui/session', async (req, res, next) => {
    try {
      const r = req as AuthedRequest;
      const { email, password } = (req.body || {}) as { email?: string; password?: string };
      if (!email || !password) {
        throw new ValidationError('Email and password are required', [
          { field: 'email', reason: 'required' },
        ]);
      }
      const verifyRes = await callJson<{ data?: { user: UserAccount }; error?: unknown }>(
        `${teamCUrl}/internal/v1/users/verify`,
        {
          method: 'POST',
          body: JSON.stringify({ email: email.trim(), password }),
        },
        r.correlationId,
        'team-c',
      );
      if (verifyRes.status >= 400 || !verifyRes.body.data?.user) {
        return res.status(verifyRes.status).json(verifyRes.body);
      }
      const found = verifyRes.body.data.user;
      const token = signJwt({
        sub: found.user_id,
        role: found.role,
        name: found.display_name,
        email: found.email,
        student_id: found.student_id,
      });
      return sendSuccess(
        res,
        {
          token,
          user: {
            user_id: found.user_id,
            role: found.role,
            name: found.display_name,
            email: found.email,
            student_id: found.student_id,
          },
        },
        r.correlationId,
      );
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/v1/ui/register', async (req, res, next) => {
    try {
      const r = req as AuthedRequest;
      const idemKey = req.header('Idempotency-Key') || uuidv4();
      const regRes = await callJson<{ data?: { user: UserAccount; student: unknown }; error?: unknown }>(
        `${teamCUrl}/api/v1/users/register`,
        {
          method: 'POST',
          headers: { 'Idempotency-Key': idemKey },
          body: JSON.stringify(req.body || {}),
        },
        r.correlationId,
        'team-c',
      );
      if (regRes.status >= 400 || !regRes.body.data?.user) {
        return res.status(regRes.status).json(regRes.body);
      }
      const found = regRes.body.data.user;
      const token = signJwt({
        sub: found.user_id,
        role: found.role,
        name: found.display_name,
        email: found.email,
        student_id: found.student_id,
      });
      return sendSuccess(
        res,
        {
          token,
          user: {
            user_id: found.user_id,
            role: found.role,
            name: found.display_name,
            email: found.email,
            student_id: found.student_id,
          },
        },
        r.correlationId,
        201,
      );
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/v1/ui/session', requireSession, (req, res) => {
    const r = req as AuthedRequest;
    return sendSuccess(res, { user: r.user }, r.correlationId);
  });

  app.get('/api/v1/ui/me', requireSession, (req, res) => {
    const r = req as AuthedRequest;
    return sendSuccess(res, { user: r.user }, r.correlationId);
  });

  app.get('/api/v1/ui/notifications', requireSession, async (req, res, next) => {
    try {
      const r = req as AuthedRequest;
      const auth = { Authorization: r.rawAuth! };
      const appsRes = await callJson<{ data: { applications: Array<Record<string, unknown>> } }>(
        `${teamCUrl}/api/v1/applications`,
        { headers: auth },
        r.correlationId,
        'team-c',
      );
      const apps = appsRes.body.data?.applications || [];
      const drivesRes = await callJson<{ data: { drives: Array<Record<string, unknown>> } }>(
        `${teamCUrl}/api/v1/drives`,
        { headers: auth },
        r.correlationId,
        'team-c',
      );
      const drivesById = new Map(
        (drivesRes.body.data?.drives || []).map((d) => [String(d.drive_id), d]),
      );
      const notifications = apps
        .map((a) => {
          const d = drivesById.get(String(a.drive_id));
          return {
            id: `${a.application_id}-${a.state}-${a.updated_at}`,
            application_id: String(a.application_id),
            drive_id: String(a.drive_id),
            company: d ? String(d.company) : 'Campus Drive',
            role: d ? String(d.title || 'Campus Role') : '',
            state: String(a.state),
            lease_id: a.lease_id ? String(a.lease_id) : null,
            timestamp: String(a.updated_at || a.created_at || new Date().toISOString()),
          };
        })
        .sort((x, y) => y.timestamp.localeCompare(x.timestamp));
      return sendSuccess(res, { notifications }, r.correlationId);
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/v1/skills', (req, res) => {
    const r = req as AuthedRequest;
    return sendSuccess(res, { skills: SKILL_CATALOG }, r.correlationId);
  });

  app.delete('/api/v1/ui/session', (req, res) => {
    const r = req as AuthedRequest;
    return sendSuccess(res, { signedOut: true }, r.correlationId);
  });

  app.get('/api/v1/ui/dashboard', requireSession, async (req, res, next) => {
    try {
      const r = req as AuthedRequest;
      const auth = { Authorization: r.rawAuth! };
      const alerts: string[] = [];

      const [drivesRes, appsRes, cohortRes, metricsRes] = await Promise.all([
        callJson<{ data: { drives: unknown[] } }>(`${teamCUrl}/api/v1/drives`, { headers: auth }, r.correlationId, 'team-c'),
        callJson<{ data: { applications: unknown[] } }>(`${teamCUrl}/api/v1/applications`, { headers: auth }, r.correlationId, 'team-c'),
        callJson<{ data: unknown }>(`${teamBUrl}/api/v1/analytics/cohort`, { headers: auth }, r.correlationId, 'team-b').catch(() => {
          return null;
        }),
        callJson<{ data: unknown }>(`${teamAUrl}/api/v1/eligibility/metrics`, { headers: auth }, r.correlationId, 'team-a').catch(() => {
          return null;
        }),
      ]);

      const role = r.user!.role;
      const permissions =
        role === ROLES.PLACEMENT_ADMIN
          ? ['manage_drives', 'commit_offers', 'view_audit', 'view_system']
          : role === ROLES.FACULTY_TPO
            ? ['manage_drives', 'review_applications', 'compute_rankings', 'view_reports']
            : ['browse_drives', 'submit_application', 'withdraw_application'];

      return sendSuccess(
        res,
        {
          user: r.user,
          drives: drivesRes.body.data?.drives || [],
          applications: appsRes.body.data?.applications || [],
          cohort: cohortRes?.body?.data || null,
          eligibility_metrics: metricsRes?.body?.data || null,
          freshness: new Date().toISOString(),
          alerts,
          permissions,
        },
        r.correlationId,
      );
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/v1/ui/applications/:id', requireSession, async (req, res, next) => {
    try {
      const r = req as AuthedRequest;
      const auth = { Authorization: r.rawAuth! };
      const appRes = await callJson<{ data: { application: Record<string, unknown>; decision: unknown; ranking: unknown } }>(
        `${teamCUrl}/api/v1/applications/${encodeURIComponent(req.params.id)}`,
        { headers: auth },
        r.correlationId,
        'team-c',
      );
      if (appRes.status >= 400) {
        return res.status(appRes.status).json(appRes.body);
      }
      const { application, decision, ranking } = appRes.body.data;
      return sendSuccess(
        res,
        {
          application,
          decision,
          ranking,
          freshness: String(application.updated_at || new Date().toISOString()),
          alerts: [],
          permissions:
            r.user!.role === ROLES.STUDENT ? ['withdraw_application'] : ['transition_state', 'commit_offer'],
        },
        r.correlationId,
      );
    } catch (err) {
      return next(err);
    }
  });

  const requireBffRole = (...allowed: string[]) => {
    return (req: Request, _res: Response, next: NextFunction) => {
      const r = req as AuthedRequest;
      if (!r.user || !allowed.includes(r.user.role)) {
        return next(new ForbiddenError(`Role ${r.user?.role || 'anonymous'} is not allowed`));
      }
      return next();
    };
  };

  // Thin proxy helper for Team A / B / C endpoints
  const proxyTo = (baseUrl: string, serviceName: string, requireUser = true, pathOverride?: string) => {
    return async (req: Request, res: Response, next: NextFunction) => {
      try {
        const r = req as AuthedRequest;
        if (requireUser && !r.rawAuth) {
          throw new UnauthorizedError('Missing session token');
        }
        const headers: Record<string, string> = {};
        if (r.rawAuth) headers.Authorization = r.rawAuth;
        const idem = req.header('Idempotency-Key');
        if (idem) headers['Idempotency-Key'] = idem;

        const targetPath = pathOverride
          ? pathOverride.replace(/:([a-zA-Z0-9_]+)/g, (_, k) => encodeURIComponent(req.params[k] || ''))
          : req.originalUrl;
        const targetUrl = `${baseUrl}${targetPath}`;
        const result = await callJson(
          targetUrl,
          {
            method: req.method,
            headers,
            body: ['GET', 'HEAD', 'DELETE'].includes(req.method) ? undefined : JSON.stringify(req.body),
          },
          r.correlationId,
          serviceName,
        );
        return res.status(result.status).json(result.body);
      } catch (err) {
        return next(err);
      }
    };
  };

  app.get('/api/v1/ui/drives', requireSession, proxyTo(teamCUrl, 'team-c', true, '/api/v1/drives'));
  app.patch('/api/v1/ui/drives/:id', requireSession, requireBffRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN), proxyTo(teamCUrl, 'team-c', true, '/api/v1/drives/:id'));
  app.post('/api/v1/ui/applications', requireSession, requireBffRole(ROLES.STUDENT), proxyTo(teamCUrl, 'team-c', true, '/api/v1/applications'));
  app.post('/api/v1/ui/rankings/preview', requireSession, requireBffRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN), async (req, res, next) => {
    try {
      const r = req as AuthedRequest;
      const result = await callJson(
        `${teamBUrl}/api/v1/rankings/compute`,
        {
          method: 'POST',
          headers: { Authorization: r.rawAuth! },
          body: JSON.stringify({ ...(req.body || {}), preview: true }),
        },
        r.correlationId,
        'team-b',
      );
      return res.status(result.status).json(result.body);
    } catch (err) {
      return next(err);
    }
  });
  app.get('/api/v1/ui/rankings', requireSession, requireBffRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN), async (req, res, next) => {
    try {
      const r = req as AuthedRequest;
      const driveId = String(req.query.drive_id || 'DRV001');
      const result = await callJson(
        `${teamBUrl}/api/v1/rankings/compute`,
        {
          method: 'POST',
          headers: { Authorization: r.rawAuth! },
          body: JSON.stringify({ drive_id: driveId, preview: true }),
        },
        r.correlationId,
        'team-b',
      );
      return res.status(result.status).json(result.body);
    } catch (err) {
      return next(err);
    }
  });
  app.get('/api/v1/ui/reports/placement-performance', requireSession, requireBffRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN), async (req, res, next) => {
    try {
      const r = req as AuthedRequest;
      const auth = { Authorization: r.rawAuth! };
      const [reportRes, cohortRes, metricsRes] = await Promise.all([
        callJson<{ data: Record<string, unknown> }>(`${teamCUrl}/api/v1/reports/placement-performance`, { headers: auth }, r.correlationId, 'team-c'),
        callJson<{ data: Record<string, unknown> }>(`${teamBUrl}/api/v1/analytics/cohort`, { headers: auth }, r.correlationId, 'team-b').catch(() => null),
        callJson<{ data: Record<string, unknown> }>(`${teamAUrl}/api/v1/eligibility/metrics`, { headers: auth }, r.correlationId, 'team-a').catch(() => null),
      ]);
      if (reportRes.status >= 400) return res.status(reportRes.status).json(reportRes.body);
      return sendSuccess(
        res,
        {
          ...(reportRes.body.data || {}),
          cohort: cohortRes?.body?.data || null,
          eligibility_metrics: metricsRes?.body?.data || null,
        },
        r.correlationId,
      );
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/v1/drives', requireSession, proxyTo(teamCUrl, 'team-c'));
  app.post('/api/v1/drives', requireSession, requireBffRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN), proxyTo(teamCUrl, 'team-c'));
  app.patch('/api/v1/drives/:id', requireSession, requireBffRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN), proxyTo(teamCUrl, 'team-c'));
  app.post('/api/v1/drives/:id/close', requireSession, requireBffRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN), proxyTo(teamCUrl, 'team-c'));
  app.post('/api/v1/drives/:id/reopen', requireSession, requireBffRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN), proxyTo(teamCUrl, 'team-c'));
  app.delete('/api/v1/drives/:id', requireSession, requireBffRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN), proxyTo(teamCUrl, 'team-c'));
  app.get('/api/v1/drives/:driveId/queue', requireSession, proxyTo(teamAUrl, 'team-a'));
  app.get('/api/v1/users', requireSession, requireBffRole(ROLES.PLACEMENT_ADMIN), proxyTo(teamCUrl, 'team-c'));
  app.patch('/api/v1/users/:id/status', requireSession, requireBffRole(ROLES.PLACEMENT_ADMIN), proxyTo(teamCUrl, 'team-c'));
  app.get('/api/v1/students', requireSession, requireBffRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN), proxyTo(teamCUrl, 'team-c'));
  app.get('/api/v1/students/:id', requireSession, proxyTo(teamCUrl, 'team-c'));
  app.patch('/api/v1/students/:id', requireSession, proxyTo(teamCUrl, 'team-c'));
  app.get('/api/v1/applications', requireSession, proxyTo(teamCUrl, 'team-c'));
  app.post('/api/v1/applications', requireSession, proxyTo(teamCUrl, 'team-c'));
  app.post('/api/v1/applications/:id/withdraw', requireSession, proxyTo(teamCUrl, 'team-c'));
  app.post('/internal/v1/applications/:id/transition', requireSession, requireBffRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN), proxyTo(teamCUrl, 'team-c'));
  app.post('/internal/v1/offers/commit', requireSession, requireBffRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN), proxyTo(teamCUrl, 'team-c'));
  app.post('/internal/v1/offers/compensate', requireSession, requireBffRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN), proxyTo(teamCUrl, 'team-c'));
  app.get('/api/v1/audit', requireSession, requireBffRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN), proxyTo(teamCUrl, 'team-c'));
  app.get('/api/v1/reports/placement-performance', requireSession, requireBffRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN), proxyTo(teamCUrl, 'team-c'));
  app.post('/internal/v1/recovery/verify', requireSession, requireBffRole(ROLES.PLACEMENT_ADMIN), proxyTo(teamCUrl, 'team-c'));
  app.post('/internal/v1/benchmarks/index-compare', requireSession, requireBffRole(ROLES.PLACEMENT_ADMIN), proxyTo(teamCUrl, 'team-c'));
  app.post('/api/v1/rankings/compute', requireSession, requireBffRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN), proxyTo(teamBUrl, 'team-b'));
  app.get('/api/v1/rankings/:rankingId', requireSession, requireBffRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN), proxyTo(teamBUrl, 'team-b'));
  app.get('/api/v1/analytics/cohort', requireSession, requireBffRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN), proxyTo(teamBUrl, 'team-b'));
  app.post('/api/v1/analytics/analyse', requireSession, requireBffRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN), proxyTo(teamBUrl, 'team-b'));
  app.get('/api/v1/profiles', requireSession, requireBffRole(ROLES.PLACEMENT_ADMIN), proxyTo(teamBUrl, 'team-b'));
  app.get('/api/v1/metrics/ranking', requireSession, requireBffRole(ROLES.PLACEMENT_ADMIN), proxyTo(teamBUrl, 'team-b'));
  app.get('/internal/v1/shortlist-index/:key', requireSession, requireBffRole(ROLES.PLACEMENT_ADMIN), proxyTo(teamBUrl, 'team-b'));
  app.post('/internal/v1/shortlist-cache/invalidate', requireSession, requireBffRole(ROLES.PLACEMENT_ADMIN), proxyTo(teamBUrl, 'team-b'));
  app.get('/api/v1/eligibility/metrics', requireSession, requireBffRole(ROLES.PLACEMENT_ADMIN), proxyTo(teamAUrl, 'team-a'));
  app.get('/api/v1/locks', requireSession, requireBffRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN), proxyTo(teamAUrl, 'team-a'));
  app.delete('/internal/v1/locks/:leaseId', requireSession, requireBffRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN), proxyTo(teamAUrl, 'team-a'));
  app.post('/internal/v1/queue/policy', requireSession, requireBffRole(ROLES.PLACEMENT_ADMIN), proxyTo(teamAUrl, 'team-a'));
  app.post('/internal/v1/rules/evaluate', requireSession, requireBffRole(ROLES.PLACEMENT_ADMIN), proxyTo(teamAUrl, 'team-a'));
  app.post('/internal/v1/deadlocks/analyse', requireSession, requireBffRole(ROLES.PLACEMENT_ADMIN), proxyTo(teamAUrl, 'team-a'));

  // SSE Bridge: Team D tails Team C's outbox stream
  app.get('/api/v1/ui/stream', async (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const controller = new AbortController();
    req.on('close', () => controller.abort());

    try {
      const upstream = await fetch(`${teamCUrl}/internal/v1/outbox/stream`, {
        headers: {
          'X-Correlation-ID': (req as AuthedRequest).correlationId,
          ...(req.header('Last-Event-ID') ? { 'Last-Event-ID': req.header('Last-Event-ID')! } : {}),
        },
        signal: controller.signal,
      });
      if (!upstream.body) {
        res.end();
        return;
      }
      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(decoder.decode(value, { stream: true }));
      }
    } catch {
      res.write(`event: degraded\ndata: {"status":"RECONNECTING"}\n\n`);
    } finally {
      res.end();
    }
  });

  // Serve built React SPA if available
  const clientDist = [
    path.resolve(__dirname, 'dist-client'),
    path.resolve(__dirname, '../dist-client'),
  ].find((p) => fs.existsSync(p));
  if (clientDist) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/internal')) return next();
      return res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}

if (require.main === module) {
  const app = createTeamDApp();
  const port = Number(process.env.TEAM_D_PORT || process.env.PORT || 3000);
  app.listen(port, () => {
    log('team-d', 'info', `Team D Portal BFF listening on port ${port}`);
  });
}

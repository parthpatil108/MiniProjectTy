// Team A: Express server for eligibility rule evaluation, request queues, and slot lease locks.
// Listens on port 3001 and is called by Team C and Team D.
import fs from 'node:fs';
import path from 'node:path';
import express, { Express, Request } from 'express';
import { v4 as uuidv4 } from 'uuid';
import {
  API_VERSION,
  Drive,
  ELIGIBILITY_RESULTS,
  EligibilityDecision,
  EligibilityRequest,
  QueuePolicy,
  RuleChainingStrategy,
  StudentProfile,
  log,
  resolveCorrelationId,
} from '../../shared/src/commonEnvelope';
import { NotFoundError, ValidationError, errorHandler } from '../../shared/src/errorEnvelope';
import { sendSuccess } from '../../shared/src/responseEnvelope';
import { SlotLockManager } from './locks/slotLockManager';
import { createQueue } from './queue/queues';
import { evaluateEligibility } from './rules/ruleEngine';
import { EligibilityTelemetry } from './telemetry/metrics';

interface SeedData {
  students: StudentProfile[];
  drives: Drive[];
}

function loadSeedFixtures(): { students: Map<string, StudentProfile>; drives: Map<string, Drive> } {
  const seedPath = [
    path.resolve(__dirname, '../../shared/fixtures/seed/seed.json'),
    path.resolve(__dirname, '../../../shared/fixtures/seed/seed.json'),
  ].find((p) => fs.existsSync(p));
  const students = new Map<string, StudentProfile>();
  const drives = new Map<string, Drive>();
  if (seedPath) {
    const raw = JSON.parse(fs.readFileSync(seedPath, 'utf8')) as SeedData;
    for (const s of raw.students) students.set(s.student_id, s);
    for (const d of raw.drives) drives.set(d.drive_id, d);
  }
  return { students, drives };
}

export function createTeamAApp(): { app: Express; lockManager: SlotLockManager } {
  const app = express();
  app.use(express.json());

  app.use((req, res, next) => {
    const cid = resolveCorrelationId(req.header('X-Correlation-ID'));
    (req as Request & { correlationId: string }).correlationId = cid;
    res.setHeader('X-Correlation-ID', cid);
    res.setHeader('X-API-Version', API_VERSION);
    next();
  });

  const fixtures = loadSeedFixtures();
  const queuePolicy = (process.env.QUEUE_POLICY as QueuePolicy) || 'PRIORITY';
  const queue = createQueue<EligibilityRequest>(queuePolicy);
  const lockManager = new SlotLockManager();
  const telemetry = new EligibilityTelemetry();
  const requestsById = new Map<string, EligibilityRequest>();
  const decisionsByReqId = new Map<string, EligibilityDecision>();
  const startedAt = Date.now();

  app.get('/healthz', (req, res) => {
    const cid = (req as Request & { correlationId: string }).correlationId;
    return sendSuccess(
      res,
      { status: 'ok', service: 'team-a', uptimeSec: Math.floor((Date.now() - startedAt) / 1000) },
      cid,
    );
  });

  app.post('/api/v1/eligibility/requests', (req, res, next) => {
    try {
      const cid = (req as Request & { correlationId: string }).correlationId;
      const body = req.body as Partial<EligibilityRequest> & {
        strategy?: RuleChainingStrategy;
        student?: StudentProfile;
        drive?: Drive;
      };
      if (!body.application_id || !body.student_id || !body.drive_id) {
        throw new ValidationError('application_id, student_id, and drive_id are required');
      }

      const requestId = body.request_id || `REQ-${body.application_id}`;
      const existingDecision = decisionsByReqId.get(requestId);
      if (existingDecision) {
        return sendSuccess(
          res,
          { request_id: requestId, decision: existingDecision, deduplicated: true },
          cid,
          202,
        );
      }

      const reqObj: EligibilityRequest = {
        request_id: requestId,
        application_id: body.application_id,
        student_id: body.student_id,
        drive_id: body.drive_id,
        rule_set_version: body.rule_set_version || 'v1',
        priority: body.priority === 'HIGH' ? 'HIGH' : 'NORMAL',
        submitted_at: new Date().toISOString(),
      };
      requestsById.set(requestId, reqObj);

      const enqueuedAt = Date.now();
      const queuePos = queue.enqueue({
        id: requestId,
        payload: reqObj,
        priority: reqObj.priority === 'HIGH' ? 10 : 1,
        enqueuedAt,
      });

      const nextItem = queue.dequeue()!;
      const queueWaitMs = Math.max(0, Date.now() - nextItem.enqueuedAt);

      const student = body.student || fixtures.students.get(body.student_id);
      const drive = body.drive || fixtures.drives.get(body.drive_id);
      const t0 = performance.now();
      const evalOut =
        student && drive
          ? evaluateEligibility(student, drive.criteria, body.strategy || 'SEQUENTIAL_AND')
          : {
              eligibility_result: ELIGIBILITY_RESULTS.ELIGIBLE,
              failed_rules: [] as string[],
              strategy: body.strategy || ('SEQUENTIAL_AND' as RuleChainingStrategy),
              score: 100,
            };
      const evalMs = Number((performance.now() - t0).toFixed(3));

      let leaseId: string | null = null;
      if (evalOut.eligibility_result === ELIGIBILITY_RESULTS.ELIGIBLE) {
        try {
          const lease = lockManager.acquireLease(
            `SLOT-${body.drive_id}-${body.application_id}`,
            body.student_id,
          );
          leaseId = lease.lease_id;
        } catch {
          leaseId = null;
        }
      }

      const decision: EligibilityDecision = {
        decision_id: `DEC-${uuidv4().slice(0, 8).toUpperCase()}`,
        request_id: requestId,
        eligibility_result: evalOut.eligibility_result,
        failed_rules: evalOut.failed_rules,
        rule_set_version: reqObj.rule_set_version,
        lease_id: leaseId,
        decision_metrics: {
          evaluation_time_ms: evalMs,
          queue_wait_ms: queueWaitMs,
        },
      };
      decisionsByReqId.set(requestId, decision);
      telemetry.record(
        evalOut.eligibility_result === ELIGIBILITY_RESULTS.ELIGIBLE,
        evalMs,
        cid,
        decision,
      );

      return sendSuccess(
        res,
        { request_id: requestId, queue_position: queuePos, decision },
        cid,
        202,
      );
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/v1/eligibility/requests/:id', (req, res, next) => {
    try {
      const cid = (req as unknown as { correlationId: string }).correlationId;
      const decision = decisionsByReqId.get(req.params.id);
      if (!decision) throw new NotFoundError('EligibilityRequest', req.params.id);
      return sendSuccess(res, decision, cid);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/internal/v1/locks/acquire', (req, res, next) => {
    try {
      const cid = (req as Request & { correlationId: string }).correlationId;
      const { slot_id, owner_id, ttl_ms } = req.body as {
        slot_id?: string;
        owner_id?: string;
        ttl_ms?: number;
      };
      if (!slot_id || !owner_id) {
        throw new ValidationError('slot_id and owner_id are required');
      }
      const lease = lockManager.acquireLease(slot_id, owner_id, ttl_ms);
      return sendSuccess(res, lease, cid);
    } catch (err) {
      return next(err);
    }
  });

  app.delete('/internal/v1/locks/:leaseId', (req, res) => {
    const cid = (req as unknown as { correlationId: string }).correlationId;
    const result = lockManager.releaseLease(req.params.leaseId);
    return sendSuccess(res, result, cid);
  });

  app.get('/api/v1/eligibility/metrics', (req, res) => {
    const cid = (req as Request & { correlationId: string }).correlationId;
    return sendSuccess(
      res,
      {
        queue_policy: queue.policy,
        queue_depth: queue.size(),
        active_leases: lockManager.listActive().length,
        detected_deadlocks: lockManager.detectedDeadlocks.length,
        ...telemetry.snapshot(),
      },
      cid,
    );
  });

  app.get('/api/v1/eligibility/stream', (req, res) => {
    telemetry.stream(req, res);
  });

  app.use(errorHandler);
  return { app, lockManager };
}

if (require.main === module) {
  const { app } = createTeamAApp();
  const port = Number(process.env.TEAM_A_PORT || process.env.PORT || 3001);
  app.listen(port, () => {
    log('team-a', 'info', `Team A Eligibility & Scheduling Service listening on port ${port}`);
  });
}

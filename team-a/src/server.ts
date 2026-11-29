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
import { validateSkillIds } from '../../shared/src/skillCatalog';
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
  let queuePolicy = (process.env.QUEUE_POLICY as QueuePolicy) || 'PRIORITY';
  let queue = createQueue<EligibilityRequest>(queuePolicy);
  const lockManager = new SlotLockManager();
  const telemetry = new EligibilityTelemetry();
  const requestsById = new Map<string, EligibilityRequest>();
  const decisionsByReqId = new Map<string, EligibilityDecision>();
  const decisionsById = new Map<string, EligibilityDecision>();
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
      decisionsById.set(decision.decision_id, decision);
      return sendSuccess(res, decision, cid);
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/v1/eligibility/decisions/:decisionId', (req, res, next) => {
    try {
      const cid = (req as unknown as { correlationId: string }).correlationId;
      const found =
        decisionsById.get(req.params.decisionId) ||
        Array.from(decisionsByReqId.values()).find((d) => d.decision_id === req.params.decisionId);
      if (!found) throw new NotFoundError('EligibilityDecision', req.params.decisionId);
      return sendSuccess(res, found, cid);
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/v1/drives/:driveId/queue', (req, res) => {
    const cid = (req as unknown as { correlationId: string }).correlationId;
    const driveId = req.params.driveId;
    const items = Array.from(requestsById.values())
      .filter((r) => r.drive_id === driveId)
      .map((r, idx) => {
        const dec = decisionsByReqId.get(r.request_id);
        return {
          request_id: r.request_id,
          application_id: r.application_id,
          student_id: r.student_id,
          drive_id: r.drive_id,
          priority: r.priority,
          queue_position: idx + 1,
          state: dec ? 'EVALUATED' : 'QUEUED',
          estimated_evaluation_time_ms: (idx + 1) * 15,
          submitted_at: r.submitted_at,
          eligibility_result: dec?.eligibility_result,
        };
      });
    return sendSuccess(
      res,
      {
        drive_id: driveId,
        policy: queue.policy,
        queue_depth: items.length,
        items,
      },
      cid,
    );
  });

  app.post('/internal/v1/queue/policy', (req, res, next) => {
    try {
      const cid = (req as Request & { correlationId: string }).correlationId;
      const policy = String(req.body?.policy || '').toUpperCase() as QueuePolicy;
      if (!['FIFO', 'CIRCULAR', 'PRIORITY', 'HEAP'].includes(policy)) {
        throw new ValidationError('Invalid queue policy. Use FIFO, CIRCULAR, PRIORITY, or HEAP.');
      }
      queuePolicy = policy;
      queue = createQueue<EligibilityRequest>(policy);
      const policies: QueuePolicy[] = ['FIFO', 'CIRCULAR', 'PRIORITY', 'HEAP'];
      const comparison = policies.map((p) => {
        const q = createQueue<{ id: string }>(p);
        const t0 = performance.now();
        for (let i = 0; i < 100; i++) {
          q.enqueue({ id: String(i), payload: { id: String(i) }, priority: i % 5, enqueuedAt: Date.now() });
        }
        for (let i = 0; i < 100; i++) q.dequeue();
        return {
          policy: p,
          ops_100_ms: Number((performance.now() - t0).toFixed(3)),
          active: p === policy,
        };
      });
      return sendSuccess(res, { active_policy: queue.policy, comparison }, cid);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/internal/v1/rules/evaluate', (req, res, next) => {
    try {
      const cid = (req as Request & { correlationId: string }).correlationId;
      const { student, criteria, drive_id, compare_all } = req.body || {};
      const drive = drive_id ? fixtures.drives.get(String(drive_id)) : undefined;
      const targetCriteria = criteria || drive?.criteria;
      if (!targetCriteria) throw new ValidationError('criteria or valid drive_id is required');
      const reqSkills = targetCriteria.required_skills ?? targetCriteria.required_skill_tags ?? [];
      const { invalid: invalidCrit } = validateSkillIds(reqSkills);
      if (invalidCrit.length > 0) {
        throw new ValidationError(`Unknown skill id: ${invalidCrit.join(', ')}`);
      }
      const pool: StudentProfile[] = student
        ? [student as StudentProfile]
        : Array.from(fixtures.students.values());
      for (const s of pool) {
        const { invalid } = validateSkillIds(s.skills || []);
        if (invalid.length > 0) {
          throw new ValidationError(`Unknown skill id: ${invalid.join(', ')}`);
        }
      }

      if (compare_all !== false) {
        const strategies: RuleChainingStrategy[] = [
          'SEQUENTIAL_AND',
          'WEIGHTED_PRIORITY',
          'DECISION_TREE',
        ];
        const refOutputs = pool.map((s) => evaluateEligibility(s, targetCriteria, 'SEQUENTIAL_AND'));
        const results = strategies.map((strategy) => {
          const t0 = performance.now();
          let matchesRef = 0;
          const outcomes = pool.map((s, idx) => {
            const out = evaluateEligibility(s, targetCriteria, strategy);
            if (out.eligibility_result === refOutputs[idx].eligibility_result) matchesRef++;
            return out;
          });
          const elapsedMs = Number((performance.now() - t0).toFixed(3));
          return {
            strategy,
            evaluated_count: pool.length,
            evaluation_time_ms: elapsedMs,
            throughput_per_sec: elapsedMs > 0 ? Math.round((pool.length / elapsedMs) * 1000) : pool.length * 1000,
            accuracy_vs_reference_percent: pool.length > 0 ? Math.round((matchesRef / pool.length) * 100) : 100,
            eligible_count: outcomes.filter((o) => o.eligibility_result === ELIGIBILITY_RESULTS.ELIGIBLE).length,
            conditional_count: outcomes.filter((o) => o.eligibility_result === ELIGIBILITY_RESULTS.CONDITIONAL).length,
            not_eligible_count: outcomes.filter((o) => o.eligibility_result === ELIGIBILITY_RESULTS.NOT_ELIGIBLE).length,
          };
        });
        return sendSuccess(res, { pool_size: pool.length, strategies: results }, cid);
      }

      const single = evaluateEligibility(
        pool[0],
        targetCriteria,
        (req.body?.strategy as RuleChainingStrategy) || 'SEQUENTIAL_AND',
      );
      return sendSuccess(res, single, cid);
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/v1/locks', (req, res) => {
    const cid = (req as Request & { correlationId: string }).correlationId;
    return sendSuccess(
      res,
      {
        active_leases: lockManager.listActive(),
        detected_deadlocks: lockManager.detectedDeadlocks,
      },
      cid,
    );
  });

  app.post('/internal/v1/deadlocks/analyse', (req, res) => {
    const cid = (req as Request & { correlationId: string }).correlationId;
    const t0 = performance.now();
    const edges = Array.isArray(req.body?.edges)
      ? (req.body.edges as Array<{ from: string; to: string }>)
      : [
          { from: '2403036', to: '2403033' },
          { from: '2403033', to: '2403001' },
          { from: '2403001', to: '2403036' },
        ];
    const adj = new Map<string, string[]>();
    for (const e of edges) {
      const list = adj.get(e.from) || [];
      list.push(e.to);
      adj.set(e.from, list);
    }
    const visited = new Set<string>();
    const stack = new Set<string>();
    const pathNodes: string[] = [];
    let cycle: string[] = [];

    const dfs = (node: string): boolean => {
      visited.add(node);
      stack.add(node);
      pathNodes.push(node);
      for (const nextNode of adj.get(node) || []) {
        if (!visited.has(nextNode)) {
          if (dfs(nextNode)) return true;
        } else if (stack.has(nextNode)) {
          const idx = pathNodes.indexOf(nextNode);
          cycle = [...pathNodes.slice(idx), nextNode];
          return true;
        }
      }
      stack.delete(node);
      pathNodes.pop();
      return false;
    };

    for (const node of adj.keys()) {
      if (!visited.has(node) && dfs(node)) break;
    }

    const elapsedMs = Number((performance.now() - t0).toFixed(3));
    return sendSuccess(
      res,
      {
        cycle_detected: cycle.length > 0,
        deadlock_cycle: cycle,
        prevention_or_recovery_action:
          cycle.length > 0
            ? `Abort youngest waiter (${cycle[cycle.length - 2] ?? cycle[0]}) and release its slot lease`
            : 'No wait-for cycle detected',
        elapsed_ms: elapsedMs,
      },
      cid,
    );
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

  const metricsHandler = (req: Request, res: express.Response) => {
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
  };

  app.get('/api/v1/eligibility/metrics', metricsHandler);
  app.get('/api/v1/metrics/eligibility', metricsHandler);

  app.get('/api/v1/eligibility/stream', (req, res) => {
    telemetry.stream(req, res);
  });
  app.get('/api/v1/stream/eligibility', (req, res) => {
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

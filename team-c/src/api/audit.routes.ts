// Team C (L1 API): HTTP routes for querying the audit log, verifying WAL recovery, and streaming outbox SSE.
// Audit queries are restricted to Placement_Admin and Faculty_TPO roles.
import { Router } from 'express';
import { ROLES } from '../../../shared/src/commonEnvelope';
import { sendSuccess } from '../../../shared/src/responseEnvelope';
import { AuditService } from '../services/auditService';
import { OutboxPublisher } from '../services/outboxPublisher';
import { AuthenticatedRequest, optionalAuth, requireAuth, requireRole } from './middleware/auth';

export function createAuditRouter(
  auditService: AuditService,
  outboxPublisher: OutboxPublisher,
): Router {
  const router = Router();

  router.get(
    '/api/v1/audit',
    requireAuth,
    requireRole(ROLES.PLACEMENT_ADMIN, ROLES.FACULTY_TPO),
    (req, res, next) => {
      try {
        const r = req as AuthenticatedRequest;
        const entries = auditService.queryAudit({
          correlation_id: req.query.correlation_id as string | undefined,
          entity_id: req.query.entity_id as string | undefined,
          from: req.query.from as string | undefined,
          to: req.query.to as string | undefined,
        });
        return sendSuccess(res, { entries, count: entries.length }, r.correlationId);
      } catch (err) {
        return next(err);
      }
    },
  );

  router.post('/internal/v1/recovery/verify', optionalAuth, (req, res, next) => {
    try {
      const r = req as AuthenticatedRequest;
      const report = auditService.verifyRecovery();
      return sendSuccess(res, report, r.correlationId);
    } catch (err) {
      return next(err);
    }
  });

  router.get('/internal/v1/outbox/stream', (req, res) => {
    outboxPublisher.stream(req, res);
  });

  return router;
}

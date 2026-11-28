// Team C (L1 API): HTTP route for the placement performance summary report.
// Aggregates application and offer counts by company and department.
import { Router } from 'express';
import { ROLES } from '../../../shared/src/commonEnvelope';
import { sendSuccess } from '../../../shared/src/responseEnvelope';
import { AuditService } from '../services/auditService';
import { AuthenticatedRequest, requireAuth, requireRole } from './middleware/auth';

export function createReportsRouter(auditService: AuditService): Router {
  const router = Router();

  router.get(
    '/api/v1/reports/placement-performance',
    requireAuth,
    requireRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN),
    (req, res, next) => {
      try {
        const r = req as AuthenticatedRequest;
        const report = auditService.getPlacementPerformance();
        return sendSuccess(res, report, r.correlationId);
      } catch (err) {
        return next(err);
      }
    },
  );

  return router;
}

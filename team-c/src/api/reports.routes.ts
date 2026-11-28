import { Router } from 'express';
import { ROLES } from '@placement/shared/commonEnvelope';
import { sendSuccess } from '@placement/shared/responseEnvelope';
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

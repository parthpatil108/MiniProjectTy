// Team C (L1 API): HTTP routes for submitting, listing, viewing, and withdrawing applications.
// Delegates all business logic to ApplicationService (L2).
import { Router } from 'express';
import { ROLES } from '../../../shared/src/commonEnvelope';
import { sendSuccess } from '../../../shared/src/responseEnvelope';
import { ApplicationService } from '../services/applicationService';
import { AuthenticatedRequest, requireAuth, requireRole } from './middleware/auth';
import { requireIdempotencyKey } from './middleware/idempotency';
import { requireFields } from './middleware/schemaValidate';

export function createApplicationsRouter(appService: ApplicationService): Router {
  const router = Router();

  router.get('/api/v1/applications', requireAuth, (req, res, next) => {
    try {
      const r = req as AuthenticatedRequest;
      const drive_id = req.query.drive_id as string | undefined;
      const student_id =
        r.user?.role === ROLES.STUDENT && r.user.student_id
          ? r.user.student_id
          : (req.query.student_id as string | undefined);
      const state = req.query.state as string | undefined;
      const applications = appService.listApplications({ drive_id, student_id, state });
      return sendSuccess(res, { applications }, r.correlationId);
    } catch (err) {
      return next(err);
    }
  });

  router.post(
    '/api/v1/applications',
    requireAuth,
    requireIdempotencyKey,
    requireFields(['student_id', 'drive_id', 'resume_version']),
    async (req, res, next) => {
      try {
        const r = req as AuthenticatedRequest;
        const idempotencyKey = req.header('Idempotency-Key')!;
        const result = await appService.createApplication(
          req.body,
          idempotencyKey,
          r.user?.sub || 'api',
          r.correlationId,
          req.header('Authorization'),
        );
        return sendSuccess(
          res,
          {
            application_id: result.application.application_id,
            state: result.application.state,
            version: result.application._version,
            queue_position: result.queue_position,
            replayed: result.replayed,
            application: result.application,
          },
          r.correlationId,
          result.replayed ? 200 : 201,
        );
      } catch (err) {
        return next(err);
      }
    },
  );

  router.get('/api/v1/applications/:id', requireAuth, (req, res, next) => {
    try {
      const r = req as AuthenticatedRequest;
      const detail = appService.getApplication(req.params.id);
      return sendSuccess(res, detail, r.correlationId);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/api/v1/applications/:id/withdraw', requireAuth, async (req, res, next) => {
    try {
      const r = req as AuthenticatedRequest;
      const updated = await appService.withdrawApplication(
        req.params.id,
        r.user?.sub || 'api',
        r.correlationId,
        req.header('Authorization'),
      );
      return sendSuccess(res, { application: updated }, r.correlationId);
    } catch (err) {
      return next(err);
    }
  });

  router.post(
    '/internal/v1/applications/:id/transition',
    requireAuth,
    requireRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN),
    requireFields(['state']),
    async (req, res, next) => {
      try {
        const r = req as AuthenticatedRequest;
        const updated = await appService.transitionState(
          req.params.id,
          String(req.body.state),
          r.user?.sub || 'internal',
          r.correlationId,
          req.body.expectedVersion !== undefined ? Number(req.body.expectedVersion) : undefined,
        );
        return sendSuccess(res, { application: updated }, r.correlationId);
      } catch (err) {
        return next(err);
      }
    },
  );

  return router;
}

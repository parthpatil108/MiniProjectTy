// Team C (L1 API): HTTP routes for student self-registration, credential verification, and admin user management.
// Delegates password hashing and transactional user/profile creation to UserService (L2).
import { Router } from 'express';
import { ROLES } from '../../../shared/src/commonEnvelope';
import { sendSuccess } from '../../../shared/src/responseEnvelope';
import { UserService } from '../services/userService';
import { AuthenticatedRequest, optionalAuth, requireAuth, requireRole } from './middleware/auth';
import { requireIdempotencyKey } from './middleware/idempotency';
import { requireFields } from './middleware/schemaValidate';

export function createUsersRouter(userService: UserService): Router {
  const router = Router();

  router.post(
    '/api/v1/users/register',
    optionalAuth,
    requireIdempotencyKey,
    requireFields(['name', 'email', 'password', 'branch', 'cgpa']),
    async (req, res, next) => {
      try {
        const r = req as AuthenticatedRequest;
        const result = await userService.registerStudent(
          req.body,
          req.header('Idempotency-Key')!,
          r.correlationId,
        );
        return sendSuccess(
          res,
          { user: result.user, student: result.student, replayed: result.replayed },
          r.correlationId,
          result.replayed ? 200 : 201,
        );
      } catch (err) {
        return next(err);
      }
    },
  );

  router.post(
    '/internal/v1/users/verify',
    optionalAuth,
    requireFields(['email', 'password']),
    (req, res, next) => {
      try {
        const r = req as AuthenticatedRequest;
        const user = userService.verifyCredentials(String(req.body.email), String(req.body.password));
        return sendSuccess(res, { user }, r.correlationId);
      } catch (err) {
        return next(err);
      }
    },
  );

  router.get('/api/v1/users', requireAuth, requireRole(ROLES.PLACEMENT_ADMIN), (req, res, next) => {
    try {
      const r = req as AuthenticatedRequest;
      return sendSuccess(res, { users: userService.listUsers() }, r.correlationId);
    } catch (err) {
      return next(err);
    }
  });

  router.patch(
    '/api/v1/users/:id/status',
    requireAuth,
    requireRole(ROLES.PLACEMENT_ADMIN),
    requireFields(['status']),
    async (req, res, next) => {
      try {
        const r = req as AuthenticatedRequest;
        const user = await userService.setUserStatus(
          req.params.id,
          req.body.status,
          r.user?.sub || 'admin',
          r.correlationId,
        );
        return sendSuccess(res, { user }, r.correlationId);
      } catch (err) {
        return next(err);
      }
    },
  );

  return router;
}

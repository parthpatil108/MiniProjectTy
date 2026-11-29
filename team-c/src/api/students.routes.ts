// Team C (L1 API): HTTP routes for listing, creating, reading, and updating student profiles.
// Delegates persistence and Team B sync to MasterDataService (L2).
import { Router } from 'express';
import { ROLES } from '../../../shared/src/commonEnvelope';
import { ForbiddenError } from '../../../shared/src/errorEnvelope';
import { sendSuccess } from '../../../shared/src/responseEnvelope';
import { MasterDataService } from '../services/masterDataService';
import { AuthenticatedRequest, requireAuth, requireRole } from './middleware/auth';
import { requireFields } from './middleware/schemaValidate';

export function createStudentsRouter(masterData: MasterDataService): Router {
  const router = Router();

  router.get('/api/v1/students', requireAuth, (req, res, next) => {
    try {
      const r = req as AuthenticatedRequest;
      const branch = req.query.branch as string | undefined;
      const minCgpa = req.query.min_cgpa ? Number(req.query.min_cgpa) : undefined;
      const students = masterData.listStudents({ branch, minCgpa });
      return sendSuccess(res, { students }, r.correlationId);
    } catch (err) {
      return next(err);
    }
  });

  router.post(
    '/api/v1/students',
    requireAuth,
    requireFields(['name', 'branch', 'cgpa']),
    async (req, res, next) => {
      try {
        const r = req as AuthenticatedRequest;
        const created = await masterData.createStudent(req.body, r.user?.sub || 'api', r.correlationId);
        return sendSuccess(
          res,
          { student_id: created.student_id, version: created._version, created_at: created._createdAt, student: created },
          r.correlationId,
          201,
        );
      } catch (err) {
        return next(err);
      }
    },
  );

  router.get('/api/v1/students/:id', requireAuth, (req, res, next) => {
    try {
      const r = req as AuthenticatedRequest;
      const student = masterData.getStudent(req.params.id);
      return sendSuccess(res, { student }, r.correlationId);
    } catch (err) {
      return next(err);
    }
  });

  router.patch('/api/v1/students/:id', requireAuth, async (req, res, next) => {
    try {
      const r = req as AuthenticatedRequest;
      if (r.user?.role === ROLES.STUDENT && r.user.student_id !== req.params.id) {
        return next(new ForbiddenError('Students can only update their own profile.'));
      }
      const expectedVersion = req.body.expectedVersion !== undefined ? Number(req.body.expectedVersion) : undefined;
      const updated = await masterData.updateStudent(
        req.params.id,
        req.body,
        r.user?.sub || 'api',
        r.correlationId,
        expectedVersion,
      );
      return sendSuccess(res, { student: updated }, r.correlationId);
    } catch (err) {
      return next(err);
    }
  });

  router.delete(
    '/api/v1/students/:id',
    requireAuth,
    requireRole(ROLES.PLACEMENT_ADMIN),
    (_req, res) => {
      return res.status(405).end();
    },
  );

  return router;
}

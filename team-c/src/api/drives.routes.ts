// Team C (L1 API): HTTP routes for listing, creating, and updating recruitment drives.
// Supports optimistic concurrency checks via expectedVersion on internal updates.
import { Router } from 'express';
import { ROLES } from '../../../shared/src/commonEnvelope';
import { sendSuccess } from '../../../shared/src/responseEnvelope';
import { MasterDataService } from '../services/masterDataService';
import { AuthenticatedRequest, optionalAuth, requireAuth, requireRole } from './middleware/auth';
import { requireFields } from './middleware/schemaValidate';

export function createDrivesRouter(masterData: MasterDataService): Router {
  const router = Router();

  router.get('/api/v1/drives', optionalAuth, (req, res, next) => {
    try {
      const r = req as AuthenticatedRequest;
      const state = req.query.state as string | undefined;
      const company = req.query.company as string | undefined;
      const drives = masterData.listDrives({ state, company });
      return sendSuccess(res, { drives }, r.correlationId);
    } catch (err) {
      return next(err);
    }
  });

  router.get('/api/v1/drives/:id', optionalAuth, (req, res, next) => {
    try {
      const r = req as AuthenticatedRequest;
      const drive = masterData.getDrive(req.params.id);
      return sendSuccess(res, { drive }, r.correlationId);
    } catch (err) {
      return next(err);
    }
  });

  router.get('/api/v1/drives/:id/criteria', optionalAuth, (req, res, next) => {
    try {
      const r = req as AuthenticatedRequest;
      const drive = masterData.getDrive(req.params.id);
      return sendSuccess(
        res,
        { drive_id: drive.drive_id, criteria: drive.criteria, version: drive._version },
        r.correlationId,
      );
    } catch (err) {
      return next(err);
    }
  });

  router.post(
    '/api/v1/drives',
    requireAuth,
    requireRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN),
    requireFields(['company', 'criteria', 'seats']),
    async (req, res, next) => {
      try {
        const r = req as AuthenticatedRequest;
        const drive = await masterData.createDrive(req.body, r.user?.sub || 'api', r.correlationId);
        return sendSuccess(res, { drive }, r.correlationId, 201);
      } catch (err) {
        return next(err);
      }
    },
  );

  router.patch(
    '/api/v1/drives/:id',
    requireAuth,
    requireRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN),
    async (req, res, next) => {
      try {
        const r = req as AuthenticatedRequest;
        const expectedVersion =
          req.body.expectedVersion !== undefined ? Number(req.body.expectedVersion) : undefined;
        const patch = { ...req.body };
        delete patch.expectedVersion;
        const drive = await masterData.updateDrive(
          req.params.id,
          patch,
          expectedVersion,
          r.user?.sub || 'api',
          r.correlationId,
        );
        return sendSuccess(res, { drive }, r.correlationId);
      } catch (err) {
        return next(err);
      }
    },
  );

  router.post(
    '/api/v1/drives/:id/close',
    requireAuth,
    requireRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN),
    async (req, res, next) => {
      try {
        const r = req as AuthenticatedRequest;
        const expectedVersion =
          req.body?.expectedVersion !== undefined ? Number(req.body.expectedVersion) : undefined;
        const drive = await masterData.updateDrive(
          req.params.id,
          { state: 'CLOSED' },
          expectedVersion,
          r.user?.sub || 'api',
          r.correlationId,
        );
        return sendSuccess(res, { drive }, r.correlationId);
      } catch (err) {
        return next(err);
      }
    },
  );

  router.post(
    '/api/v1/drives/:id/reopen',
    requireAuth,
    requireRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN),
    async (req, res, next) => {
      try {
        const r = req as AuthenticatedRequest;
        const expectedVersion =
          req.body?.expectedVersion !== undefined ? Number(req.body.expectedVersion) : undefined;
        const drive = await masterData.updateDrive(
          req.params.id,
          { state: 'OPEN' },
          expectedVersion,
          r.user?.sub || 'api',
          r.correlationId,
        );
        return sendSuccess(res, { drive }, r.correlationId);
      } catch (err) {
        return next(err);
      }
    },
  );

  router.delete(
    '/api/v1/drives/:id',
    requireAuth,
    requireRole(ROLES.FACULTY_TPO, ROLES.PLACEMENT_ADMIN),
    async (req, res, next) => {
      try {
        const r = req as AuthenticatedRequest;
        await masterData.deleteDrive(req.params.id, r.user?.sub || 'api', r.correlationId);
        return sendSuccess(res, { deleted: true }, r.correlationId);
      } catch (err) {
        return next(err);
      }
    },
  );

  router.patch('/internal/v1/drives/:id', optionalAuth, async (req, res, next) => {
    try {
      const r = req as AuthenticatedRequest;
      const expectedVersion =
        req.body.expectedVersion !== undefined ? Number(req.body.expectedVersion) : undefined;
      const patch = { ...req.body };
      delete patch.expectedVersion;
      const drive = await masterData.updateDrive(
        req.params.id,
        patch,
        expectedVersion,
        r.user?.sub || 'internal',
        r.correlationId,
      );
      return sendSuccess(res, { drive }, r.correlationId);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

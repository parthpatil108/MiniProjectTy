// Team C (L1 API): HTTP routes for querying the audit log, verifying WAL recovery, and streaming outbox SSE.
// Audit queries are restricted to Placement_Admin and Faculty_TPO roles.
import { Router } from 'express';
import { ROLES } from '../../../shared/src/commonEnvelope';
import { sendSuccess } from '../../../shared/src/responseEnvelope';
import { AuditService } from '../services/auditService';
import { OutboxPublisher } from '../services/outboxPublisher';
import { QueryProcessor } from '../storage/queryProcessor';
import { StorageManager } from '../storage/storageManager';
import { AuthenticatedRequest, optionalAuth, requireAuth, requireRole } from './middleware/auth';

export function createAuditRouter(
  auditService: AuditService,
  outboxPublisher: OutboxPublisher,
  queryProcessor?: QueryProcessor,
  storage?: StorageManager,
): Router {
  const router = Router();

  router.get(
    '/api/v1/audit',
    requireAuth,
    requireRole(ROLES.PLACEMENT_ADMIN, ROLES.FACULTY_TPO),
    (req, res, next) => {
      try {
        const r = req as AuthenticatedRequest;
        let entries = auditService.queryAudit({
          correlation_id: req.query.correlation_id as string | undefined,
          entity_id: req.query.entity_id as string | undefined,
          from: req.query.from as string | undefined,
          to: req.query.to as string | undefined,
        });
        if (r.user?.role === ROLES.FACULTY_TPO) {
          entries = entries.filter(
            (e) => e.entity_table === 'drives' || e.entity_table === 'applications',
          );
        }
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

  router.post(
    '/internal/v1/benchmarks/index-compare',
    requireAuth,
    requireRole(ROLES.PLACEMENT_ADMIN),
    (req, res, next) => {
      try {
        const r = req as AuthenticatedRequest;
        if (!queryProcessor || !storage) {
          return sendSuccess(res, { unavailable: true }, r.correlationId);
        }
        const students = storage.getTable('students').getAll();
        const drives = storage.getTable('drives').getAll();
        const apps = storage.getTable('applications').getAll();
        const users = storage.getTable('users').getAll();

        const studentIds = new Set(students.map((s) => String(s.student_id)));
        const driveIds = new Set(drives.map((d) => String(d.drive_id)));
        const fkValid = apps.every(
          (a) => studentIds.has(String(a.student_id)) && driveIds.has(String(a.drive_id)),
        );
        const userEmails = new Set(users.map((u) => String(u.email)));
        const uniqueEmails = userEmails.size === users.length;

        const t0 = performance.now();
        const btreeRes = queryProcessor.find('students', { range: { field: 'cgpa', gte: 8.5 } });
        const t1 = performance.now();
        const scanRes = students.filter((s) => Number(s.cgpa) >= 8.5);
        const t2 = performance.now();
        const hashRes = queryProcessor.find('students', { filter: { student_id: '2403036' } });
        const t3 = performance.now();
        const scanOne = students.filter((s) => String(s.student_id) === '2403036');
        const t4 = performance.now();

        return sendSuccess(
          res,
          {
            counts: {
              users: users.length,
              students: students.length,
              drives: drives.length,
              applications: apps.length,
            },
            integrity_checks: {
              foreign_keys_valid: fkValid,
              unique_emails_valid: uniqueEmails,
              unique_student_ids_valid: studentIds.size === students.length,
            },
            index_vs_scan: [
              {
                query: 'Students with CGPA >= 8.5 (B+Tree range vs full scan)',
                indexed_used: btreeRes.usedIndex,
                indexed_ms: Number((t1 - t0).toFixed(4)),
                full_scan_ms: Number((t2 - t1).toFixed(4)),
                rows_returned: scanRes.length,
              },
              {
                query: 'Lookup student 2403036 (Hash index vs full scan)',
                indexed_used: hashRes.usedIndex,
                indexed_ms: Number((t3 - t2).toFixed(4)),
                full_scan_ms: Number((t4 - t3).toFixed(4)),
                rows_returned: scanOne.length,
              },
            ],
          },
          r.correlationId,
        );
      } catch (err) {
        return next(err);
      }
    },
  );

  return router;
}

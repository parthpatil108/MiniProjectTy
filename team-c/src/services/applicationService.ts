// Team C (L2 Service): Handles application creation with idempotency, state transitions, and withdrawal.
// Coordinates with Team A for eligibility evaluation after committing to Team C storage.
import crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import {
  APPLICATION_STATES,
  EligibilityDecision,
  RankingResult,
  STUDENT_ID_REGEX,
} from '../../../shared/src/commonEnvelope';
import {
  DriveClosedError,
  IdempotencyConflictError,
  NotFoundError,
  RuleConflictError,
  StateConflictError,
  ValidationError,
} from '../../../shared/src/errorEnvelope';
import { getSkillDisplayName } from '../../../shared/src/skillCatalog';
import { QueryProcessor } from '../storage/queryProcessor';
import { DbRecord } from '../storage/recordFormat';
import { StorageManager } from '../storage/storageManager';
import { TransactionManager } from '../txn/transactionManager';
import { stateMachine } from './stateMachine';
import { teamAClient } from './teamAClient';

export class ApplicationService {
  private readonly idempotencyHashes = new Map<string, { hash: string; createdAt: number }>();

  constructor(
    private readonly storage: StorageManager,
    private readonly txnManager: TransactionManager,
    private readonly queryProcessor: QueryProcessor,
  ) {}

  private _hashBody(body: unknown): string {
    return crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');
  }

  async createApplication(
    input: {
      student_id: string;
      drive_id: string;
      resume_version: string;
      consent: boolean;
    },
    idempotencyKey: string,
    actor: string,
    correlationId: string,
    authHeader?: string,
  ): Promise<{ application: DbRecord; queue_position?: number; replayed: boolean }> {
    if (!idempotencyKey) {
      throw new ValidationError('Idempotency-Key header is required', [
        { field: 'Idempotency-Key', reason: 'missing_header' },
      ]);
    }
    if (!input.student_id || !input.drive_id || !input.resume_version || input.consent !== true) {
      throw new ValidationError('student_id, drive_id, resume_version, and consent=true are required', [
        { field: 'consent', reason: 'validation_failed' },
      ]);
    }
    if (!STUDENT_ID_REGEX.test(input.student_id)) {
      throw new ValidationError('Student ID must be a 7-digit number.', [
        { field: 'student_id', reason: 'invalid_format' },
      ]);
    }

    const bodyHash = this._hashBody(input);
    const existing = this.txnManager.findByIdempotencyKey(idempotencyKey);
    if (existing) {
      const recorded = this.idempotencyHashes.get(idempotencyKey);
      if (
        (recorded && recorded.hash !== bodyHash) ||
        existing.student_id !== input.student_id ||
        existing.drive_id !== input.drive_id
      ) {
        throw new IdempotencyConflictError(idempotencyKey);
      }
      return { application: existing, replayed: true };
    }

    const applicationId = `APP-${uuidv4().slice(0, 8).toUpperCase()}`;
    const now = new Date().toISOString();

    const created = await this.txnManager.run(async (txn) => {
      const student = await txn.read('students', input.student_id);
      if (!student) throw new NotFoundError('Student', input.student_id);
      const drive = await txn.read('drives', input.drive_id);
      if (!drive) throw new NotFoundError('Drive', input.drive_id);
      if (drive.state === 'CLOSED') {
        throw new DriveClosedError();
      }
      if (drive.state !== 'OPEN') {
        throw new StateConflictError(String(drive.state), 'APPLIED');
      }

      // Server-side hard eligibility enforcement (CGPA, backlogs, branch, attendance, required skills)
      const crit = (drive.criteria || {}) as {
        min_cgpa?: number;
        max_backlogs?: number;
        allowed_branches?: string[];
        min_attendance?: number;
        min_attendance_percent?: number;
        required_skill_tags?: string[];
        required_skills?: string[];
      };
      const failedRules: string[] = [];
      if (Number(student.cgpa) < Number(crit.min_cgpa ?? 0)) {
        failedRules.push(`Minimum CGPA ${crit.min_cgpa} required`);
      }
      if (Number(student.backlogs) > Number(crit.max_backlogs ?? 99)) {
        failedRules.push(`Maximum ${crit.max_backlogs} backlogs allowed`);
      }
      if (
        Array.isArray(crit.allowed_branches) &&
        crit.allowed_branches.length > 0 &&
        !crit.allowed_branches.includes(String(student.branch))
      ) {
        failedRules.push(`Open to branches: ${crit.allowed_branches.join(', ')}`);
      }
      const minAtt = Number(crit.min_attendance_percent ?? crit.min_attendance ?? 0);
      const stuAtt = Number(student.attendance_percent ?? student.attendance ?? 0);
      if (stuAtt < minAtt) {
        failedRules.push(`Minimum ${minAtt}% attendance required`);
      }
      const reqSkills = crit.required_skills ?? crit.required_skill_tags ?? [];
      const owned = new Set(
        (Array.isArray(student.skills) ? student.skills : []).map((s) => String(s).toLowerCase()),
      );
      const missingSkills = reqSkills.filter((id) => !owned.has(String(id).toLowerCase()));
      if (missingSkills.length > 0) {
        failedRules.push(
          `Missing required skills: ${missingSkills.map((id) => getSkillDisplayName(id)).join(', ')}`,
        );
      }
      if (failedRules.length > 0) {
        throw new RuleConflictError(
          `You are not eligible for this drive (${failedRules.join('; ')}).`,
          failedRules.map((msg) => ({ field: 'eligibility', reason: 'rule_conflict', message: msg })),
        );
      }

      const app = await txn.insert(
        'applications',
        {
          application_id: applicationId,
          student_id: input.student_id,
          drive_id: input.drive_id,
          resume_version: input.resume_version,
          consent: true,
          idempotency_key: idempotencyKey,
          state: APPLICATION_STATES.APPLIED,
          version: 1,
          decision_id: null,
          ranking_id: null,
          lease_id: null,
          created_at: now,
          updated_at: now,
        },
        applicationId,
      );

      txn.stageAudit({
        actor,
        action: 'APPLICATION_CREATED',
        before: null,
        after: app,
        correlation_id: correlationId,
        source_service: 'team-c',
        timestamp: now,
        entity_table: 'applications',
        entity_id: applicationId,
      });

      return app;
    });

    this.idempotencyHashes.set(idempotencyKey, { hash: bodyHash, createdAt: Date.now() });

    let queuePosition: number | undefined;
    try {
      const res = await teamAClient.submitEligibilityRequest(
        {
          application_id: applicationId,
          student_id: input.student_id,
          drive_id: input.drive_id,
          rule_set_version: 'v1',
          priority: 'NORMAL',
        },
        correlationId,
        authHeader,
      );
      queuePosition = res.queue_position;
      if (res.decision) {
        this.storage.writeCache('decisions_cache.json', applicationId, res.decision);
      }
    } catch {
      // Eligibility kick-off is best-effort after commit; Team C can poll later
    }

    return { application: created, queue_position: queuePosition, replayed: false };
  }

  getApplication(applicationId: string) {
    const res = this.queryProcessor.find('applications', {
      filter: { application_id: applicationId },
    });
    if (res.rows.length === 0) throw new NotFoundError('Application', applicationId);
    const application = res.rows[0];
    const decisions = this.storage.readCache<EligibilityDecision>('decisions_cache.json');
    const rankings = this.storage.readCache<RankingResult>('rankings_cache.json');
    return {
      application,
      decision: decisions[applicationId] || null,
      ranking: rankings[String(application.drive_id)] || null,
    };
  }

  listApplications(filter?: { drive_id?: string; student_id?: string; state?: string }): DbRecord[] {
    const res = this.queryProcessor.find('applications', {
      filter: {
        ...(filter?.drive_id ? { drive_id: filter.drive_id } : {}),
        ...(filter?.student_id ? { student_id: filter.student_id } : {}),
        ...(filter?.state ? { state: filter.state } : {}),
      },
      sort: { field: 'created_at', order: 'desc' },
    });
    return res.rows;
  }

  async transitionState(
    applicationId: string,
    targetState: string,
    actor: string,
    correlationId: string,
    expectedVersion?: number,
    extraPatch: Record<string, unknown> = {},
  ): Promise<DbRecord> {
    return this.txnManager.run(async (txn) => {
      const before = await txn.readForUpdate('applications', applicationId);
      if (!before) throw new NotFoundError('Application', applicationId);
      stateMachine.assertTransition(String(before.state), targetState);
      const next = await txn.write(
        'applications',
        applicationId,
        {
          ...extraPatch,
          state: targetState,
          version: Number(before.version) + 1,
          updated_at: new Date().toISOString(),
        },
        expectedVersion,
      );
      txn.stageAudit({
        actor,
        action: `APPLICATION_STATE_${targetState}`,
        before,
        after: next,
        correlation_id: correlationId,
        source_service: 'team-c',
        timestamp: new Date().toISOString(),
        entity_table: 'applications',
        entity_id: applicationId,
      });
      return next;
    });
  }

  async withdrawApplication(
    applicationId: string,
    actor: string,
    correlationId: string,
    authHeader?: string,
  ): Promise<DbRecord> {
    const existing = this.storage.getById('applications', applicationId);
    if (!existing) throw new NotFoundError('Application', applicationId);
    const updated = await this.transitionState(
      applicationId,
      APPLICATION_STATES.WITHDRAWN,
      actor,
      correlationId,
    );
    if (existing.lease_id) {
      await teamAClient.releaseLease(String(existing.lease_id), correlationId, authHeader);
    }
    return updated;
  }
}

// Team C (L2 Service): Manages student and drive CRUD inside transactions.
// Pushes best-effort profile updates to Team B after each commit.
import { v4 as uuidv4 } from 'uuid';
import {
  ALLOWED_BRANCHES,
  ERROR_CODES,
  STUDENT_ID_REGEX,
} from '../../../shared/src/commonEnvelope';
import { AppError, NotFoundError, ValidationError } from '../../../shared/src/errorEnvelope';
import { validateSkillIds } from '../../../shared/src/skillCatalog';
import { QueryProcessor } from '../storage/queryProcessor';
import { DbRecord } from '../storage/recordFormat';
import { TransactionManager } from '../txn/transactionManager';
import { teamBClient } from './teamBClient';

export class MasterDataService {
  constructor(
    private readonly txnManager: TransactionManager,
    private readonly queryProcessor: QueryProcessor,
  ) {}

  listStudents(filter?: { branch?: string; minCgpa?: number }): DbRecord[] {
    const res = this.queryProcessor.find('students', {
      filter: filter?.branch ? { branch: filter.branch } : undefined,
      range: filter?.minCgpa !== undefined ? { field: 'cgpa', gte: filter.minCgpa } : undefined,
    });
    return res.rows;
  }

  getStudent(studentId: string): DbRecord {
    const res = this.queryProcessor.find('students', { filter: { student_id: studentId } });
    if (res.rows.length === 0) throw new NotFoundError('Student', studentId);
    return res.rows[0];
  }

  async createStudent(
    input: Record<string, unknown>,
    actor: string,
    correlationId: string,
  ): Promise<DbRecord> {
    if (!input.name || !input.branch || typeof input.cgpa !== 'number') {
      throw new ValidationError('name, branch, and numeric cgpa are required', [
        { field: 'cgpa', reason: 'invalid_or_missing' },
      ]);
    }
    const studentId = String(input.student_id || `STU-${uuidv4().slice(0, 8).toUpperCase()}`);
    const created = await this.txnManager.run(async (txn) => {
      const rec = await txn.insert(
        'students',
        {
          student_id: studentId,
          name: input.name,
          email: input.email || `${studentId}@ritindia.edu`,
          branch: input.branch,
          cgpa: input.cgpa,
          backlogs: Number(input.backlogs ?? 0),
          attendance: Number(input.attendance ?? 85),
          year: Number(input.year ?? 4),
          skills: Array.isArray(input.skills) ? input.skills : [],
          academic_verified: Boolean(input.academic_verified ?? false),
        },
        studentId,
      );
      txn.stageAudit({
        actor,
        action: 'STUDENT_CREATED',
        before: null,
        after: rec,
        correlation_id: correlationId,
        source_service: 'team-c',
        timestamp: new Date().toISOString(),
        entity_table: 'students',
        entity_id: studentId,
      });
      return rec;
    });
    await teamBClient.syncStudent(created, correlationId);
    return created;
  }

  async updateStudent(
    studentId: string,
    patch: Record<string, unknown>,
    actor: string,
    correlationId: string,
    expectedVersion?: number,
  ): Promise<DbRecord> {
    if (!STUDENT_ID_REGEX.test(studentId)) {
      throw new ValidationError('Student ID must be a 7-digit number.');
    }
    const cleanPatch: Record<string, unknown> = {};
    if (patch.branch !== undefined) {
      if (!ALLOWED_BRANCHES.includes(String(patch.branch) as (typeof ALLOWED_BRANCHES)[number])) {
        throw new ValidationError('Invalid engineering branch.');
      }
      cleanPatch.branch = String(patch.branch);
    }
    if (patch.cgpa !== undefined) {
      const c = Number(patch.cgpa);
      if (Number.isNaN(c) || c < 0 || c > 10) throw new ValidationError('CGPA must be 0.00 to 10.00.');
      cleanPatch.cgpa = c;
    }
    if (patch.backlogs !== undefined) {
      const b = Number(patch.backlogs);
      if (!Number.isInteger(b) || b < 0) throw new ValidationError('Backlogs must be 0 or more.');
      cleanPatch.backlogs = b;
    }
    if (patch.skills !== undefined) {
      if (!Array.isArray(patch.skills)) throw new ValidationError('Skills must be a list.');
      const { valid, invalid } = validateSkillIds(patch.skills);
      if (invalid.length > 0) {
        throw new ValidationError(`Unknown skill id: ${invalid.join(', ')}`, [
          { field: 'skills', reason: 'unknown_skill', message: invalid.join(', ') },
        ]);
      }
      cleanPatch.skills = valid;
    }
    if (patch.attendance !== undefined || patch.attendance_percent !== undefined) {
      const a = Number(patch.attendance_percent ?? patch.attendance);
      if (Number.isNaN(a) || a < 0 || a > 100) {
        throw new ValidationError('Attendance must be between 0 and 100.');
      }
      cleanPatch.attendance = a;
      cleanPatch.attendance_percent = a;
    }
    if (patch.project_score !== undefined) {
      const p = Number(patch.project_score);
      if (Number.isNaN(p) || p < 0 || p > 100) {
        throw new ValidationError('Project score must be between 0 and 100.');
      }
      cleanPatch.project_score = p;
    }
    if (patch.resume_version !== undefined) {
      const rv = String(patch.resume_version).trim();
      if (!rv || rv.length > 32) {
        throw new ValidationError('Resume version must be 1 to 32 characters.');
      }
      cleanPatch.resume_version = rv;
    }

    const updated = await this.txnManager.run(async (txn) => {
      const before = await txn.readForUpdate('students', studentId);
      if (!before) throw new NotFoundError('Student', studentId);
      const next = await txn.write('students', studentId, cleanPatch, expectedVersion);
      txn.stageAudit({
        actor,
        action: 'STUDENT_UPDATED',
        before,
        after: next,
        correlation_id: correlationId,
        source_service: 'team-c',
        timestamp: new Date().toISOString(),
        entity_table: 'students',
        entity_id: studentId,
      });
      return next;
    });
    await teamBClient.syncStudent(updated, correlationId);
    return updated;
  }

  listDrives(filter?: { state?: string; company?: string }): DbRecord[] {
    const res = this.queryProcessor.find('drives', {
      filter: {
        ...(filter?.state ? { state: filter.state } : {}),
        ...(filter?.company ? { company: filter.company } : {}),
      },
    });
    return res.rows;
  }

  getDrive(driveId: string): DbRecord {
    const res = this.queryProcessor.find('drives', { filter: { drive_id: driveId } });
    if (res.rows.length === 0) throw new NotFoundError('Drive', driveId);
    return res.rows[0];
  }

  private _validateCriteria(raw: Record<string, unknown>) {
    const minCgpa = Number(raw.min_cgpa ?? 0);
    const maxBacklogs = Number(raw.max_backlogs ?? 0);
    const minAttendance = Number(raw.min_attendance_percent ?? raw.min_attendance ?? 75);
    const branches = Array.isArray(raw.allowed_branches)
      ? raw.allowed_branches.map((b) => String(b).trim()).filter(Boolean)
      : [];
    const rawReq = Array.isArray(raw.required_skills)
      ? raw.required_skills
      : Array.isArray(raw.required_skill_tags)
        ? raw.required_skill_tags
        : [];
    const { valid: reqSkills, invalid: invalidReq } = validateSkillIds(rawReq);
    if (invalidReq.length > 0) {
      throw new ValidationError(`Unknown skill id: ${invalidReq.join(', ')}`, [
        { field: 'required_skills', reason: 'unknown_skill', message: invalidReq.join(', ') },
      ]);
    }
    const rawPref = Array.isArray(raw.preferred_skills) ? raw.preferred_skills : [];
    const prefSkills = rawPref.map((p) => ({
      skill: String((p as { skill?: unknown }).skill ?? '').trim(),
      weightage: Number((p as { weightage?: unknown }).weightage ?? 0),
    }));
    const { invalid: invalidPref } = validateSkillIds(prefSkills.map((p) => p.skill));
    if (invalidPref.length > 0) {
      throw new ValidationError(`Unknown skill id: ${invalidPref.join(', ')}`, [
        { field: 'preferred_skills', reason: 'unknown_skill', message: invalidPref.join(', ') },
      ]);
    }
    if (prefSkills.length > 0) {
      if (prefSkills.some((p) => Number.isNaN(p.weightage) || p.weightage <= 0)) {
        throw new ValidationError('Preferred skill weightage must be positive.');
      }
      const totalWeight = prefSkills.reduce((s, p) => s + p.weightage, 0);
      if (Math.abs(totalWeight - 100) > 0.01) {
        throw new ValidationError(`Preferred skill weights must sum to 100 (got ${totalWeight}).`);
      }
    }
    if (Number.isNaN(minCgpa) || minCgpa < 0 || minCgpa > 10) {
      throw new ValidationError('Minimum CGPA must be between 0 and 10.');
    }
    if (!Number.isInteger(maxBacklogs) || maxBacklogs < 0) {
      throw new ValidationError('Maximum backlogs must be 0 or more.');
    }
    if (Number.isNaN(minAttendance) || minAttendance < 0 || minAttendance > 100) {
      throw new ValidationError('Minimum attendance must be between 0 and 100.');
    }
    if (branches.length === 0) {
      throw new ValidationError('Select at least one allowed branch.');
    }
    return {
      min_cgpa: minCgpa,
      max_backlogs: maxBacklogs,
      allowed_branches: branches,
      min_attendance: minAttendance,
      min_attendance_percent: minAttendance,
      required_skill_tags: reqSkills,
      required_skills: reqSkills,
      preferred_skills: prefSkills,
    };
  }

  async createDrive(
    input: Record<string, unknown>,
    actor: string,
    correlationId: string,
  ): Promise<DbRecord> {
    if (!input.company || !input.criteria || typeof input.seats !== 'number') {
      throw new ValidationError('Company, eligibility criteria, and seats are required.');
    }
    if (!Number.isInteger(input.seats) || input.seats < 1) {
      throw new ValidationError('Seats must be at least 1.');
    }
    if (input.deadline) {
      const dl = new Date(String(input.deadline)).getTime();
      if (Number.isNaN(dl) || dl < Date.now() - 60000) {
        throw new ValidationError('Application deadline cannot be in the past.');
      }
    }
    const criteria = this._validateCriteria(input.criteria as Record<string, unknown>);
    const driveId = String(input.drive_id || `DRV-${uuidv4().slice(0, 8).toUpperCase()}`);
    const created = await this.txnManager.run(async (txn) => {
      const rec = await txn.insert(
        'drives',
        {
          drive_id: driveId,
          company: String(input.company).trim(),
          title: String(input.title || `${input.company} Campus Drive`).trim(),
          criteria,
          criteria_version: 1,
          seats: input.seats,
          seats_total: input.seats,
          package: String(input.package || '10 LPA').trim(),
          location: String(input.location || 'Bengaluru').trim(),
          deadline: input.deadline || new Date(Date.now() + 30 * 86400000).toISOString(),
          description: String(input.description || '').trim(),
          state: input.state || 'OPEN',
          version: 1,
        },
        driveId,
      );
      txn.stageAudit({
        actor,
        action: 'DRIVE_CREATED',
        before: null,
        after: rec,
        correlation_id: correlationId,
        source_service: 'team-c',
        timestamp: new Date().toISOString(),
        entity_table: 'drives',
        entity_id: driveId,
      });
      return rec;
    });
    await teamBClient.syncDrive(created, correlationId);
    return created;
  }

  async updateDrive(
    driveId: string,
    patch: Record<string, unknown>,
    expectedVersion: number | undefined,
    actor: string,
    correlationId: string,
  ): Promise<DbRecord> {
    const updated = await this.txnManager.run(async (txn) => {
      const before = await txn.readForUpdate('drives', driveId);
      if (!before) throw new NotFoundError('Drive', driveId);

      const cleanPatch: Record<string, unknown> = { ...patch };
      if (cleanPatch.seats !== undefined) {
        const nextSeats = Number(cleanPatch.seats);
        if (!Number.isInteger(nextSeats) || nextSeats < 0) {
          throw new ValidationError('Seats must be 0 or more.');
        }
        const driveApps = this.queryProcessor.find('applications', { filter: { drive_id: driveId } }).rows;
        const issuedOffers = driveApps.filter((a) => a.state === 'OFFER_ISSUED').length;
        if (nextSeats < issuedOffers) {
          throw new ValidationError(
            `Seats cannot be lower than the ${issuedOffers} offer(s) already issued.`,
          );
        }
        cleanPatch.seats = nextSeats;
        cleanPatch.seats_total = Math.max(Number(before.seats_total || nextSeats), nextSeats);
      }

      if (cleanPatch.criteria) {
        cleanPatch.criteria = this._validateCriteria(cleanPatch.criteria as Record<string, unknown>);
        if (JSON.stringify(cleanPatch.criteria) !== JSON.stringify(before.criteria)) {
          cleanPatch.criteria_version = Number(before.criteria_version || 1) + 1;
        }
      }

      const next = await txn.write(
        'drives',
        driveId,
        { ...cleanPatch, version: before._version + 1 },
        expectedVersion,
      );
      txn.stageAudit({
        actor,
        action: 'DRIVE_UPDATED',
        before,
        after: next,
        correlation_id: correlationId,
        source_service: 'team-c',
        timestamp: new Date().toISOString(),
        entity_table: 'drives',
        entity_id: driveId,
      });
      return next;
    });
    await teamBClient.syncDrive(updated, correlationId);
    return updated;
  }

  async deleteDrive(driveId: string, actor: string, correlationId: string): Promise<void> {
    await this.txnManager.run(async (txn) => {
      const before = await txn.readForUpdate('drives', driveId);
      if (!before) throw new NotFoundError('Drive', driveId);
      const apps = this.queryProcessor.find('applications', { filter: { drive_id: driveId } }).rows;
      if (apps.length > 0) {
        throw new AppError(
          ERROR_CODES.STATE_CONFLICT,
          'This drive has applications and cannot be deleted. Close the drive instead.',
          [{ field: 'drive_id', reason: 'has_applications' }],
        );
      }
      await txn.delete('drives', driveId);
      txn.stageAudit({
        actor,
        action: 'DRIVE_DELETED',
        before,
        after: null,
        correlation_id: correlationId,
        source_service: 'team-c',
        timestamp: new Date().toISOString(),
        entity_table: 'drives',
        entity_id: driveId,
      });
    });
    await teamBClient.deleteDrive(driveId, correlationId);
  }
}

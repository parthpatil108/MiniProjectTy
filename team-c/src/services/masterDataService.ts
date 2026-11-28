// Team C (L2 Service): Manages student and drive CRUD inside transactions.
// Pushes best-effort profile updates to Team B after each commit.
import { v4 as uuidv4 } from 'uuid';
import { NotFoundError, ValidationError } from '../../../shared/src/errorEnvelope';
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
          email: input.email || `${studentId.toLowerCase()}@campus.edu`,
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
    const updated = await this.txnManager.run(async (txn) => {
      const before = await txn.readForUpdate('students', studentId);
      if (!before) throw new NotFoundError('Student', studentId);
      const next = await txn.write('students', studentId, patch, expectedVersion);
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

  async createDrive(
    input: Record<string, unknown>,
    actor: string,
    correlationId: string,
  ): Promise<DbRecord> {
    if (!input.company || !input.criteria || typeof input.seats !== 'number') {
      throw new ValidationError('company, criteria, and numeric seats are required');
    }
    const driveId = String(input.drive_id || `DRV-${uuidv4().slice(0, 8).toUpperCase()}`);
    const created = await this.txnManager.run(async (txn) => {
      const rec = await txn.insert(
        'drives',
        {
          drive_id: driveId,
          company: input.company,
          title: input.title || `${input.company} Campus Drive`,
          criteria: input.criteria,
          seats: input.seats,
          seats_total: input.seats,
          package: String(input.package || '10 LPA'),
          location: input.location || 'Bengaluru',
          deadline: input.deadline || new Date(Date.now() + 30 * 86400000).toISOString(),
          description: input.description || '',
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
      const next = await txn.write(
        'drives',
        driveId,
        { ...patch, version: before._version + 1 },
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
}

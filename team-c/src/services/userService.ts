// Team C (L2 Service): Handles student registration, scrypt password hashing, credential checks, and admin user status.
// Keeps passwords and hashes out of all responses, audit logs, and outbox events.
import crypto from 'node:crypto';
import {
  ALLOWED_BRANCHES,
  ERROR_CODES,
  ROLES,
  STUDENT_EMAIL_REGEX,
  UserAccount,
} from '../../../shared/src/commonEnvelope';
import {
  AccountDisabledError,
  AppError,
  IdempotencyConflictError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../../../shared/src/errorEnvelope';
import { validateSkillIds } from '../../../shared/src/skillCatalog';
import { QueryProcessor } from '../storage/queryProcessor';
import { DbRecord } from '../storage/recordFormat';
import { StorageManager } from '../storage/storageManager';
import { TransactionManager } from '../txn/transactionManager';
import { teamBClient } from './teamBClient';

export function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashPassword(password, salt), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function sanitizeUser(rec: DbRecord): UserAccount {
  return {
    user_id: String(rec.user_id),
    email: String(rec.email),
    role: rec.role as UserAccount['role'],
    student_id: rec.student_id ? String(rec.student_id) : null,
    display_name: String(rec.display_name),
    status: (rec.status === 'DISABLED' ? 'DISABLED' : 'ACTIVE'),
    created_at: String(rec.created_at),
  };
}

export class UserService {
  private readonly registerIdempotency = new Map<
    string,
    { bodyHash: string; user: UserAccount; student: DbRecord }
  >();

  constructor(
    private readonly storage: StorageManager,
    private readonly txnManager: TransactionManager,
    private readonly queryProcessor: QueryProcessor,
  ) {}

  async registerStudent(
    input: {
      name?: unknown;
      email?: unknown;
      password?: unknown;
      branch?: unknown;
      cgpa?: unknown;
      backlogs?: unknown;
      attendance?: unknown;
      attendance_percent?: unknown;
      skills?: unknown;
    },
    idempotencyKey: string,
    correlationId: string,
  ): Promise<{ user: UserAccount; student: DbRecord; replayed: boolean }> {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
    const password = typeof input.password === 'string' ? input.password : '';
    const branch = typeof input.branch === 'string' ? input.branch.trim() : '';
    const cgpa = Number(input.cgpa);
    const backlogs = Number(input.backlogs ?? 0);
    const attendance = Number(input.attendance_percent ?? input.attendance ?? 85);
    const rawSkills = Array.isArray(input.skills) ? input.skills : [];
    const { valid: validSkills, invalid: invalidSkills } = validateSkillIds(rawSkills);
    if (invalidSkills.length > 0) {
      throw new ValidationError(`Unknown skill id: ${invalidSkills.join(', ')}`, [
        { field: 'skills', reason: 'unknown_skill', message: invalidSkills.join(', ') },
      ]);
    }
    if (Number.isNaN(attendance) || attendance < 0 || attendance > 100) {
      throw new ValidationError('Attendance must be between 0 and 100.', [
        { field: 'attendance_percent', reason: 'out_of_range' },
      ]);
    }

    if (name.length < 2 || name.length > 80) {
      throw new ValidationError('Full name must be between 2 and 80 characters.', [
        { field: 'name', reason: 'invalid_length' },
      ]);
    }
    if (!STUDENT_EMAIL_REGEX.test(email)) {
      throw new ValidationError('Use your 7-digit institute email (e.g. 2403036@ritindia.edu).', [
        { field: 'email', reason: 'invalid_format' },
      ]);
    }
    if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
      throw new ValidationError('Password must be at least 8 characters with a letter and a number.', [
        { field: 'password', reason: 'weak_password' },
      ]);
    }
    if (!ALLOWED_BRANCHES.includes(branch as (typeof ALLOWED_BRANCHES)[number])) {
      throw new ValidationError('Select a valid engineering branch.', [
        { field: 'branch', reason: 'invalid_branch' },
      ]);
    }
    if (Number.isNaN(cgpa) || cgpa < 0 || cgpa > 10) {
      throw new ValidationError('CGPA must be between 0.00 and 10.00.', [
        { field: 'cgpa', reason: 'out_of_range' },
      ]);
    }
    if (!Number.isInteger(backlogs) || backlogs < 0) {
      throw new ValidationError('Active backlogs must be 0 or more.', [
        { field: 'backlogs', reason: 'invalid_integer' },
      ]);
    }

    const bodyHash = crypto
      .createHash('sha256')
      .update(JSON.stringify({ name, email, branch, cgpa, backlogs }))
      .digest('hex');

    const cached = this.registerIdempotency.get(idempotencyKey);
    if (cached) {
      if (cached.bodyHash !== bodyHash) {
        throw new IdempotencyConflictError(idempotencyKey);
      }
      return { user: cached.user, student: cached.student, replayed: true };
    }

    const studentId = email.slice(0, 7);
    const userId = `USR-${studentId}`;
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(password, salt);
    const now = new Date().toISOString();

    const { user, student } = await this.txnManager.run(async (txn) => {
      const usersTable = this.storage.getTable('users');
      if (
        usersTable.hashIndexes.get('email')?.has(email) ||
        usersTable.hashIndexes.get('student_id')?.has(studentId)
      ) {
        throw new AppError(
          ERROR_CODES.STATE_CONFLICT,
          'An account with this ID already exists. Please sign in.',
          [{ field: 'email', reason: 'duplicate_account' }],
        );
      }

      const userRec = await txn.insert(
        'users',
        {
          user_id: userId,
          email,
          password_hash: passwordHash,
          password_salt: salt,
          role: ROLES.STUDENT,
          student_id: studentId,
          display_name: name,
          status: 'ACTIVE',
          created_at: now,
        },
        userId,
      );

      const studentRec = await txn.insert(
        'students',
        {
          student_id: studentId,
          name,
          email,
          branch,
          cgpa,
          backlogs,
          attendance,
          attendance_percent: attendance,
          project_score: 75,
          resume_version: 'v1.0',
          year: 4,
          skills: validSkills,
          academic_verified: false,
        },
        studentId,
      );

      const safeUser = sanitizeUser(userRec);
      txn.stageAudit({
        actor: userId,
        action: 'STUDENT_REGISTERED',
        before: null,
        after: { user: safeUser, student: studentRec },
        correlation_id: correlationId,
        source_service: 'team-c',
        timestamp: now,
        entity_table: 'users',
        entity_id: userId,
      });

      return { user: safeUser, student: studentRec };
    });

    this.registerIdempotency.set(idempotencyKey, { bodyHash, user, student });
    await teamBClient.syncStudent(student, correlationId);
    return { user, student, replayed: false };
  }

  verifyCredentials(emailInput: string, password: string): UserAccount {
    const email = emailInput.trim().toLowerCase();
    const res = this.queryProcessor.find('users', { filter: { email } });
    if (res.rows.length === 0) {
      throw new UnauthorizedError('Invalid email or password.');
    }
    const rec = res.rows[0];
    const ok = verifyPassword(password, String(rec.password_salt), String(rec.password_hash));
    if (!ok) {
      throw new UnauthorizedError('Invalid email or password.');
    }
    if (rec.status === 'DISABLED') {
      throw new AccountDisabledError();
    }
    return sanitizeUser(rec);
  }

  listUsers(): UserAccount[] {
    return this.storage.getTable('users').getAll().map(sanitizeUser);
  }

  async setUserStatus(
    targetUserId: string,
    status: 'ACTIVE' | 'DISABLED',
    actorUserId: string,
    correlationId: string,
  ): Promise<UserAccount> {
    if (status !== 'ACTIVE' && status !== 'DISABLED') {
      throw new ValidationError('Status must be ACTIVE or DISABLED.');
    }
    if (targetUserId === actorUserId && status === 'DISABLED') {
      throw new ValidationError('You cannot disable your own account.');
    }

    return this.txnManager.run(async (txn) => {
      const before = await txn.readForUpdate('users', targetUserId);
      if (!before) throw new NotFoundError('User', targetUserId);
      const after = await txn.write('users', targetUserId, { status });
      const safeBefore = sanitizeUser(before);
      const safeAfter = sanitizeUser(after);
      txn.stageAudit({
        actor: actorUserId,
        action: status === 'DISABLED' ? 'USER_DISABLED' : 'USER_ENABLED',
        before: safeBefore,
        after: safeAfter,
        correlation_id: correlationId,
        source_service: 'team-c',
        timestamp: new Date().toISOString(),
        entity_table: 'users',
        entity_id: targetUserId,
      });
      return safeAfter;
    });
  }
}

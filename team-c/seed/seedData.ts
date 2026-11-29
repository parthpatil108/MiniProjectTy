// Team C (Seed): Populates team-c/data/ from shared/fixtures/seed/seed.json through StorageManager.
// Creates salted scrypt password hashes in users.json for TPO, Admin, and all seeded students.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { LockManager } from '../src/concurrency/lockManager';
import { hashPassword, sanitizeUser } from '../src/services/userService';
import { StorageManager } from '../src/storage/storageManager';
import { TransactionManager } from '../src/txn/transactionManager';

interface SeedFixture {
  staff: Array<{
    user_id: string;
    role: string;
    display_name: string;
    email: string;
    student_id: string | null;
  }>;
  students: Array<Record<string, unknown>>;
  drives: Array<Record<string, unknown>>;
}

export async function seedDatabase(
  dataDir = path.resolve(__dirname, '../data'),
  fixturePath = path.resolve(__dirname, '../../shared/fixtures/seed/seed.json'),
): Promise<{ users: number; students: number; drives: number; applications: number }> {
  if (fs.existsSync(dataDir)) {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
  const storage = new StorageManager(dataDir);
  storage.initialize();
  const lockManager = new LockManager();
  const txnManager = new TransactionManager(storage, lockManager);

  const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8')) as SeedFixture;
  const now = new Date().toISOString();

  await txnManager.run(async (txn) => {
    for (const member of fixture.staff || []) {
      const salt = crypto.randomBytes(16).toString('hex');
      const pw = member.role === 'Placement_Admin' ? 'Admin@12345' : 'Tpo@12345';
      const userRec = await txn.insert(
        'users',
        {
          user_id: member.user_id,
          email: member.email.toLowerCase(),
          password_hash: hashPassword(pw, salt),
          password_salt: salt,
          role: member.role,
          student_id: null,
          display_name: member.display_name,
          status: 'ACTIVE',
          created_at: now,
        },
        member.user_id,
      );
      txn.stageAudit(
        {
          actor: 'seed',
          action: 'SEED_USER',
          before: null,
          after: sanitizeUser(userRec),
          correlation_id: '00000000-0000-4000-8000-000000000001',
          source_service: 'team-c-seed',
          timestamp: now,
          entity_table: 'users',
          entity_id: member.user_id,
        },
        false,
      );
    }

    for (const student of fixture.students) {
      const id = String(student.student_id);
      const rec = await txn.insert('students', student, id);
      txn.stageAudit(
        {
          actor: 'seed',
          action: 'SEED_STUDENT',
          before: null,
          after: rec,
          correlation_id: '00000000-0000-4000-8000-000000000001',
          source_service: 'team-c-seed',
          timestamp: now,
          entity_table: 'students',
          entity_id: id,
        },
        false,
      );

      const salt = crypto.randomBytes(16).toString('hex');
      const userId = `USR-${id}`;
      const stuUser = await txn.insert(
        'users',
        {
          user_id: userId,
          email: String(student.email).toLowerCase(),
          password_hash: hashPassword('Student@123', salt),
          password_salt: salt,
          role: 'Student',
          student_id: id,
          display_name: String(student.name),
          status: 'ACTIVE',
          created_at: now,
        },
        userId,
      );
      txn.stageAudit(
        {
          actor: 'seed',
          action: 'SEED_USER',
          before: null,
          after: sanitizeUser(stuUser),
          correlation_id: '00000000-0000-4000-8000-000000000001',
          source_service: 'team-c-seed',
          timestamp: now,
          entity_table: 'users',
          entity_id: userId,
        },
        false,
      );
    }

    for (const drive of fixture.drives) {
      const id = String(drive.drive_id);
      const rec = await txn.insert('drives', drive, id);
      txn.stageAudit(
        {
          actor: 'seed',
          action: 'SEED_DRIVE',
          before: null,
          after: rec,
          correlation_id: '00000000-0000-4000-8000-000000000001',
          source_service: 'team-c-seed',
          timestamp: now,
          entity_table: 'drives',
          entity_id: id,
        },
        false,
      );
    }
  });

  storage.checkpoint();

  return {
    users: (fixture.staff?.length || 0) + fixture.students.length,
    students: fixture.students.length,
    drives: fixture.drives.length,
    applications: 0,
  };
}

if (require.main === module) {
  seedDatabase()
    .then((counts) => {
      console.log('Seeded Team C database:', counts);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}

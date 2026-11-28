// Team C (Seed): Populates team-c/data/ from shared/fixtures/seed/seed.json through StorageManager.
// Run via `npm run seed` to reset the database to 22 students, 6 drives, and 0 applications.
import fs from 'node:fs';
import path from 'node:path';
import { StorageManager } from '../src/storage/storageManager';
import { TransactionManager } from '../src/txn/transactionManager';
import { LockManager } from '../src/concurrency/lockManager';

interface SeedFixture {
  students: Array<Record<string, unknown>>;
  drives: Array<Record<string, unknown>>;
}

export async function seedDatabase(
  dataDir = path.resolve(process.cwd(), 'data'),
  fixturePath = [
    path.resolve(__dirname, '../../shared/fixtures/seed/seed.json'),
    path.resolve(__dirname, '../../../shared/fixtures/seed/seed.json'),
  ].find((p) => fs.existsSync(p)) || path.resolve(__dirname, '../../shared/fixtures/seed/seed.json'),
): Promise<{ students: number; drives: number; applications: number }> {
  if (fs.existsSync(dataDir)) {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
  const storage = new StorageManager(dataDir);
  storage.initialize();
  const lockManager = new LockManager();
  const txnManager = new TransactionManager(storage, lockManager);

  const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8')) as SeedFixture;

  await txnManager.run(async (txn) => {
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
          timestamp: new Date().toISOString(),
          entity_table: 'students',
          entity_id: id,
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
          timestamp: new Date().toISOString(),
          entity_table: 'drives',
          entity_id: id,
        },
        false,
      );
    }
  });

  storage.checkpoint();

  return {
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

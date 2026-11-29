// Team C: Express entry point wiring the 5-layer custom DBMS (L1 API -> L5 Storage).
// Listens on port 3003 and auto-seeds if data/ is empty.
import fs from 'node:fs';
import path from 'node:path';
import express, { Express } from 'express';
import { log } from '../shared/src/commonEnvelope';
import { errorHandler } from '../shared/src/errorEnvelope';
import { sendSuccess } from '../shared/src/responseEnvelope';
import { seedDatabase } from './seed/seedData';
import { createApplicationsRouter } from './src/api/applications.routes';
import { createAuditRouter } from './src/api/audit.routes';
import { createDrivesRouter } from './src/api/drives.routes';
import { correlationIdMiddleware, CorrelatedRequest } from './src/api/middleware/correlationId';
import { createOffersRouter } from './src/api/offers.routes';
import { createReportsRouter } from './src/api/reports.routes';
import { createStudentsRouter } from './src/api/students.routes';
import { createUsersRouter } from './src/api/users.routes';
import { LockManager } from './src/concurrency/lockManager';
import { ApplicationService } from './src/services/applicationService';
import { AuditService } from './src/services/auditService';
import { MasterDataService } from './src/services/masterDataService';
import { OfferCommitService } from './src/services/offerCommitService';
import { OutboxPublisher } from './src/services/outboxPublisher';
import { UserService } from './src/services/userService';
import { QueryProcessor } from './src/storage/queryProcessor';
import { StorageManager } from './src/storage/storageManager';
import { TransactionManager } from './src/txn/transactionManager';

export interface TeamCContext {
  app: Express;
  storage: StorageManager;
  lockManager: LockManager;
  txnManager: TransactionManager;
  queryProcessor: QueryProcessor;
}

export function createTeamCApp(dataDir = path.resolve(__dirname, 'data')): TeamCContext {
  const storage = new StorageManager(dataDir);
  storage.initialize();
  const lockManager = new LockManager();
  const txnManager = new TransactionManager(storage, lockManager);
  const queryProcessor = new QueryProcessor(storage);

  const masterData = new MasterDataService(txnManager, queryProcessor);
  const appService = new ApplicationService(storage, txnManager, queryProcessor);
  const offerService = new OfferCommitService(txnManager);
  const auditService = new AuditService(storage);
  const outboxPublisher = new OutboxPublisher(storage);
  const userService = new UserService(storage, txnManager, queryProcessor);

  const app = express();
  app.use(express.json());
  app.use(correlationIdMiddleware);

  const startedAt = Date.now();
  app.get('/healthz', (req, res) => {
    const r = req as CorrelatedRequest;
    return sendSuccess(
      res,
      { status: 'ok', service: 'team-c', uptimeSec: Math.floor((Date.now() - startedAt) / 1000) },
      r.correlationId,
    );
  });

  app.use(createStudentsRouter(masterData));
  app.use(createUsersRouter(userService));
  app.use(createDrivesRouter(masterData));
  app.use(createApplicationsRouter(appService));
  app.use(createOffersRouter(offerService));
  app.use(createAuditRouter(auditService, outboxPublisher, queryProcessor, storage));
  app.use(createReportsRouter(auditService));
  app.use(errorHandler);

  return { app, storage, lockManager, txnManager, queryProcessor };
}

async function start() {
  const dataDir = path.resolve(__dirname, 'data');
  const shouldSeed =
    process.env.AUTO_SEED !== 'false' &&
    (!fs.existsSync(path.join(dataDir, 'students.json')) ||
      !fs.existsSync(path.join(dataDir, 'drives.json')) ||
      !fs.existsSync(path.join(dataDir, 'users.json')));

  if (shouldSeed) {
    await seedDatabase(dataDir);
  }

  const { app } = createTeamCApp(dataDir);
  const port = Number(process.env.TEAM_C_PORT || process.env.PORT || 3003);
  app.listen(port, () => {
    log('team-c', 'info', `Team C System of Record listening on port ${port}`);
  });
}

if (require.main === module) {
  start().catch((err) => {
    log('team-c', 'error', 'Team C failed to start', undefined, err);
    process.exit(1);
  });
}

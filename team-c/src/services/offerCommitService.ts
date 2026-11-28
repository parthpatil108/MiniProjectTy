// Team C (L2 Service): Atomically commits an offer (state + drive seat decrement + audit + outbox).
// Compensates and releases Team A slot leases if the commit fails.
import { APPLICATION_STATES } from '../../../shared/src/commonEnvelope';
import {
  NotFoundError,
  SlotUnavailableError,
  StateConflictError,
  VersionMismatchError,
} from '../../../shared/src/errorEnvelope';
import { DbRecord } from '../storage/recordFormat';
import { TransactionManager } from '../txn/transactionManager';
import { stateMachine } from './stateMachine';
import { teamAClient } from './teamAClient';

export class OfferCommitService {
  constructor(private readonly txnManager: TransactionManager) {}

  async commitOffer(
    input: {
      application_id: string;
      decision_id: string;
      lease_id?: string | null;
      ranking_id?: string | null;
      expectedVersion: number;
      target_state?: string;
    },
    actor: string,
    correlationId: string,
    authHeader?: string,
  ): Promise<{ commit_status: 'COMMITTED' | 'REJECTED'; application: DbRecord }> {
    const targetState = input.target_state || APPLICATION_STATES.OFFER_ISSUED;

    try {
      const updatedApp = await this.txnManager.run(async (txn) => {
        const app = await txn.readForUpdate('applications', input.application_id);
        if (!app) throw new NotFoundError('Application', input.application_id);
        if (app._version !== input.expectedVersion) {
          throw new VersionMismatchError('Application', input.expectedVersion, app._version);
        }

        stateMachine.assertTransition(String(app.state), targetState);

        const drive = await txn.readForUpdate('drives', String(app.drive_id));
        if (!drive) throw new NotFoundError('Drive', String(app.drive_id));
        if (Number(drive.seats) <= 0) {
          throw new SlotUnavailableError(`Drive '${drive.drive_id}' has no remaining seats`);
        }

        const updatedDrive = await txn.write('drives', String(drive._id), {
          seats: Number(drive.seats) - 1,
          version: Number(drive.version) + 1,
          updated_at: new Date().toISOString(),
        });

        const nextApp = await txn.write(
          'applications',
          input.application_id,
          {
            state: targetState,
            decision_id: input.decision_id,
            ranking_id: input.ranking_id ?? app.ranking_id ?? null,
            lease_id: input.lease_id ?? app.lease_id ?? null,
            version: Number(app.version) + 1,
            updated_at: new Date().toISOString(),
          },
          input.expectedVersion,
        );

        const now = new Date().toISOString();
        txn.stageAudit({
          actor,
          action: 'OFFER_COMMITTED',
          before: { application: app, drive_seats: drive.seats },
          after: { application: nextApp, drive_seats: updatedDrive.seats },
          correlation_id: correlationId,
          source_service: 'team-c',
          timestamp: now,
          entity_table: 'applications',
          entity_id: input.application_id,
        });

        return nextApp;
      });

      return { commit_status: 'COMMITTED', application: updatedApp };
    } catch (err) {
      if (input.lease_id) {
        await this.compensate(
          {
            application_id: input.application_id,
            lease_id: input.lease_id,
            reason: err instanceof Error ? err.message : 'Offer commit failed',
          },
          actor,
          correlationId,
          authHeader,
        ).catch(() => {});
      }
      throw err;
    }
  }

  async compensate(
    input: {
      application_id: string;
      lease_id?: string | null;
      reason: string;
    },
    actor: string,
    correlationId: string,
    authHeader?: string,
  ): Promise<DbRecord> {
    const result = await this.txnManager.run(async (txn) => {
      const app = await txn.readForUpdate('applications', input.application_id);
      if (!app) throw new NotFoundError('Application', input.application_id);
      const originalState = String(app.state);

      if (originalState === APPLICATION_STATES.OFFER_ISSUED) {
        const drive = await txn.readForUpdate('drives', String(app.drive_id));
        if (drive) {
          await txn.write('drives', String(drive._id), {
            seats: Number(drive.seats) + 1,
            version: Number(drive.version) + 1,
            updated_at: new Date().toISOString(),
          });
        }
      }

      const canCompensate = stateMachine.isValidTransition(
        originalState,
        APPLICATION_STATES.COMPENSATION_REQUIRED,
      );
      if (!canCompensate && originalState !== APPLICATION_STATES.APPLIED) {
        // Still record compensation audit + release lease if in a state without direct COMPENSATION_REQUIRED edge
        const touched = await txn.write('applications', input.application_id, {
          lease_id: null,
          updated_at: new Date().toISOString(),
        });
        txn.stageAudit({
          actor,
          action: `COMPENSATION_EXECUTED: ${input.reason}`,
          before: app,
          after: touched,
          correlation_id: correlationId,
          source_service: 'team-c',
          timestamp: new Date().toISOString(),
          entity_table: 'applications',
          entity_id: input.application_id,
        });
        return touched;
      }

      // Transiently enter COMPENSATION_REQUIRED then return to original state
      if (canCompensate) {
        await txn.write('applications', input.application_id, {
          state: APPLICATION_STATES.COMPENSATION_REQUIRED,
          updated_at: new Date().toISOString(),
        });
      }
      const restored = await txn.write('applications', input.application_id, {
        state: originalState,
        lease_id: null,
        version: Number(app.version) + 1,
        updated_at: new Date().toISOString(),
      });

      txn.stageAudit({
        actor,
        action: `COMPENSATION_EXECUTED: ${input.reason}`,
        before: app,
        after: restored,
        correlation_id: correlationId,
        source_service: 'team-c',
        timestamp: new Date().toISOString(),
        entity_table: 'applications',
        entity_id: input.application_id,
      });

      return restored;
    });

    if (input.lease_id) {
      await teamAClient.releaseLease(input.lease_id, correlationId, authHeader);
    }
    return result;
  }
}

export { StateConflictError };

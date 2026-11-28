// Team C (L1 API): Internal HTTP routes for atomic offer commits and failure compensation.
// Delegates multi-record transactions to OfferCommitService (L2).
import { Router } from 'express';
import { sendSuccess } from '../../../shared/src/responseEnvelope';
import { OfferCommitService } from '../services/offerCommitService';
import { AuthenticatedRequest, optionalAuth } from './middleware/auth';
import { requireFields } from './middleware/schemaValidate';

export function createOffersRouter(offerService: OfferCommitService): Router {
  const router = Router();

  router.post(
    '/internal/v1/offers/commit',
    optionalAuth,
    requireFields(['application_id', 'decision_id', 'expectedVersion']),
    async (req, res, next) => {
      try {
        const r = req as AuthenticatedRequest;
        const result = await offerService.commitOffer(
          {
            application_id: String(req.body.application_id),
            decision_id: String(req.body.decision_id),
            lease_id: req.body.lease_id ?? null,
            ranking_id: req.body.ranking_id ?? null,
            expectedVersion: Number(req.body.expectedVersion),
            target_state: req.body.target_state,
          },
          r.user?.sub || 'internal',
          r.correlationId,
          req.header('Authorization'),
        );
        return sendSuccess(res, result, r.correlationId);
      } catch (err) {
        return next(err);
      }
    },
  );

  router.post(
    '/internal/v1/offers/compensate',
    optionalAuth,
    requireFields(['application_id', 'reason']),
    async (req, res, next) => {
      try {
        const r = req as AuthenticatedRequest;
        const application = await offerService.compensate(
          {
            application_id: String(req.body.application_id),
            lease_id: req.body.lease_id ?? null,
            reason: String(req.body.reason),
          },
          r.user?.sub || 'internal',
          r.correlationId,
          req.header('Authorization'),
        );
        return sendSuccess(res, { compensated: true, application }, r.correlationId);
      } catch (err) {
        return next(err);
      }
    },
  );

  return router;
}

import { NextFunction, Request, Response } from 'express';
import { API_VERSION, resolveCorrelationId } from '@placement/shared/commonEnvelope';

export interface CorrelatedRequest extends Request {
  correlationId: string;
}

export function correlationIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const cid = resolveCorrelationId(req.header('X-Correlation-ID'));
  (req as CorrelatedRequest).correlationId = cid;
  res.setHeader('X-Correlation-ID', cid);
  res.setHeader('X-API-Version', API_VERSION);
  next();
}

// Team C (L1 API): Ensures write requests include a non-empty Idempotency-Key header.
// Prevents accidental duplicate applications on network retries.
import { NextFunction, Request, Response } from 'express';
import { ValidationError } from '../../../../shared/src/errorEnvelope';

export function requireIdempotencyKey(req: Request, _res: Response, next: NextFunction): void {
  const key = req.header('Idempotency-Key');
  if (!key || !key.trim()) {
    return next(
      new ValidationError('Idempotency-Key header is required', [
        { field: 'Idempotency-Key', reason: 'missing_header' },
      ]),
    );
  }
  next();
}

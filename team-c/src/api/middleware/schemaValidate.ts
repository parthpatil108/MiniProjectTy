// Team C (L1 API): Simple middleware that checks required JSON body fields.
// Returns a standard VALIDATION_ERROR (400) if any required field is missing.
import { NextFunction, Request, Response } from 'express';
import { ErrorDetail } from '../../../../shared/src/commonEnvelope';
import { ValidationError } from '../../../../shared/src/errorEnvelope';

export function requireFields(fields: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const body = (req.body || {}) as Record<string, unknown>;
    const missing: ErrorDetail[] = [];
    for (const field of fields) {
      if (body[field] === undefined || body[field] === null || body[field] === '') {
        missing.push({ field, reason: 'required' });
      }
    }
    if (missing.length > 0) {
      return next(new ValidationError(`Missing required fields: ${missing.map((m) => m.field).join(', ')}`, missing));
    }
    next();
  };
}

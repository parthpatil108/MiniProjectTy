import { NextFunction, Request, Response } from 'express';
import { ErrorDetail } from '@placement/shared/commonEnvelope';
import { ValidationError } from '@placement/shared/errorEnvelope';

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

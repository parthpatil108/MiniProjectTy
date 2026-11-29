// Shared error classes and Express error middleware that format every failure into the standard error envelope.
import { NextFunction, Request, Response } from 'express';
import {
  API_VERSION,
  ApiErrorEnvelope,
  ERROR_CODES,
  ERROR_HTTP_STATUS,
  ErrorCode,
  ErrorDetail,
  log,
} from './commonEnvelope';

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly details: ErrorDetail[];

  constructor(code: ErrorCode, message: string, details: ErrorDetail[] = [], statusCode?: number) {
    super(message);
    this.code = code;
    this.statusCode = statusCode ?? ERROR_HTTP_STATUS[code] ?? 500;
    this.details = details;
    this.name = this.constructor.name;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details: ErrorDetail[] = []) {
    super(ERROR_CODES.VALIDATION_ERROR, message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required', details: ErrorDetail[] = []) {
    super(ERROR_CODES.UNAUTHORIZED, message, details);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Insufficient permissions', details: ErrorDetail[] = []) {
    super(ERROR_CODES.FORBIDDEN, message, details);
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string, id: string) {
    super(ERROR_CODES.NOT_FOUND, `${resource} '${id}' not found`, [{ field: 'id', reason: 'not_found' }]);
  }
}

export class IdempotencyConflictError extends AppError {
  constructor(key: string) {
    super(ERROR_CODES.IDEMPOTENCY_CONFLICT, `Idempotency key '${key}' reused with different request payload`, [
      { field: 'Idempotency-Key', reason: 'idempotency_conflict' },
    ]);
  }
}

export class RuleConflictError extends AppError {
  constructor(message: string, details: ErrorDetail[] = []) {
    super(ERROR_CODES.RULE_CONFLICT, message, details);
  }
}

export class StateConflictError extends AppError {
  constructor(from: string, to: string) {
    super(ERROR_CODES.STATE_CONFLICT, `Illegal state transition from ${from} to ${to}`, [
      { field: 'state', reason: 'illegal_transition', message: `${from} -> ${to}` },
    ]);
  }
}

export class VersionMismatchError extends AppError {
  constructor(resource: string, expected: number | string, actual: number | string) {
    super(ERROR_CODES.VERSION_MISMATCH, `${resource} version mismatch: expected ${expected}, got ${actual}`, [
      { field: 'expectedVersion', reason: 'version_mismatch' },
    ]);
  }
}

export class SlotUnavailableError extends AppError {
  constructor(message = 'No interview slots or seats available') {
    super(ERROR_CODES.SLOT_UNAVAILABLE, message, [{ field: 'seats', reason: 'slot_unavailable' }]);
  }
}

export class LockTimeoutError extends AppError {
  constructor(resourceId: string) {
    super(ERROR_CODES.LOCK_TIMEOUT, `Could not acquire lock for '${resourceId}' in time`, [
      { field: 'lock', reason: 'lock_timeout' },
    ]);
  }
}

export class UpstreamUnavailableError extends AppError {
  constructor(service: string, message?: string) {
    super(ERROR_CODES.UPSTREAM_UNAVAILABLE, message || `Upstream service ${service} unavailable`, [
      { field: 'upstream', reason: 'upstream_unavailable', message: service },
    ]);
  }
}

export class AccountDisabledError extends AppError {
  constructor() {
    super(ERROR_CODES.ACCOUNT_DISABLED, 'This account is disabled. Please contact the placement cell.', [
      { field: 'status', reason: 'account_disabled' },
    ]);
  }
}

export class DriveClosedError extends AppError {
  constructor(message = 'This drive is closed and no longer accepts applications.') {
    super(ERROR_CODES.DRIVE_CLOSED, message, [{ field: 'state', reason: 'drive_closed' }]);
  }
}

export function buildErrorEnvelope(
  code: ErrorCode,
  message: string,
  correlationId: string,
  details: ErrorDetail[] = [],
): ApiErrorEnvelope {
  return {
    error: { code, message, details },
    meta: {
      correlation_id: correlationId,
      api_version: API_VERSION,
      timestamp: new Date().toISOString(),
    },
  };
}

export function sendError(
  res: Response,
  code: ErrorCode,
  message: string,
  correlationId: string,
  details: ErrorDetail[] = [],
  statusCode?: number,
): Response {
  const status = statusCode ?? ERROR_HTTP_STATUS[code] ?? 500;
  res.setHeader('X-Correlation-ID', correlationId);
  res.setHeader('X-API-Version', API_VERSION);
  return res.status(status).json(buildErrorEnvelope(code, message, correlationId, details));
}

export function errorHandler(
  err: unknown,
  req: Request & { correlationId?: string },
  res: Response,
  _next: NextFunction,
): Response {
  const correlationId = req.correlationId || '00000000-0000-4000-8000-000000000000';
  if (err instanceof AppError) {
    return sendError(res, err.code, err.message, correlationId, err.details, err.statusCode);
  }
  log('error-handler', 'error', 'Unhandled error', correlationId, err);
  return sendError(res, ERROR_CODES.INTERNAL_ERROR, 'An unexpected error occurred', correlationId, [], 500);
}

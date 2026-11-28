// Team C (L1 API): Verifies JWT Bearer tokens and checks user role permissions.
// Attaches the authenticated user payload to Express requests.
import { NextFunction, Request, Response } from 'express';
import { TokenPayload, UserRole, verifyJwt } from '../../../../shared/src/commonEnvelope';
import { ForbiddenError, UnauthorizedError } from '../../../../shared/src/errorEnvelope';

export interface AuthenticatedRequest extends Request {
  correlationId: string;
  user?: TokenPayload;
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const auth = req.header('Authorization');
  if (!auth || !auth.startsWith('Bearer ')) {
    return next(new UnauthorizedError('Missing Bearer token'));
  }
  const token = auth.slice(7).trim();
  const payload = verifyJwt(token);
  if (!payload) {
    return next(new UnauthorizedError('Invalid or expired session token'));
  }
  (req as AuthenticatedRequest).user = payload;
  next();
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const auth = req.header('Authorization');
  if (auth && auth.startsWith('Bearer ')) {
    const payload = verifyJwt(auth.slice(7).trim());
    if (payload) (req as AuthenticatedRequest).user = payload;
  }
  next();
}

export function requireRole(...allowed: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const user = (req as AuthenticatedRequest).user;
    if (!user) return next(new UnauthorizedError());
    if (!allowed.includes(user.role)) {
      return next(new ForbiddenError(`Role '${user.role}' is not permitted for this action`));
    }
    next();
  };
}

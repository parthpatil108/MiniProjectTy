import { Response } from 'express';
import { API_VERSION, ApiSuccessEnvelope } from './commonEnvelope';

export function buildSuccessEnvelope<T>(data: T, correlationId: string): ApiSuccessEnvelope<T> {
  return {
    data,
    meta: {
      correlation_id: correlationId,
      api_version: API_VERSION,
      timestamp: new Date().toISOString(),
    },
  };
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  correlationId: string,
  statusCode = 200,
): Response {
  res.setHeader('X-Correlation-ID', correlationId);
  res.setHeader('X-API-Version', API_VERSION);
  return res.status(statusCode).json(buildSuccessEnvelope(data, correlationId));
}

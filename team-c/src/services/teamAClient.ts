import { EligibilityDecision, createLogger } from '@placement/shared/commonEnvelope';

const logger = createLogger('team-c:teamAClient');

export class TeamAClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(
    baseUrl = process.env.TEAM_A_URL || 'http://localhost:3001',
    timeoutMs = Number(process.env.ENGINE_TIMEOUT_MS || 3000),
  ) {
    this.baseUrl = baseUrl;
    this.timeoutMs = timeoutMs;
  }

  async submitEligibilityRequest(
    payload: {
      request_id?: string;
      application_id: string;
      student_id: string;
      drive_id: string;
      rule_set_version?: string;
      priority?: 'NORMAL' | 'HIGH';
    },
    correlationId: string,
    authHeader?: string,
  ): Promise<{ request_id: string; queue_position?: number; decision?: EligibilityDecision }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/eligibility/requests`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Correlation-ID': correlationId,
          'X-API-Version': 'v1',
          ...(authHeader ? { Authorization: authHeader } : {}),
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Team A returned ${res.status}: ${text}`);
      }
      const json = (await res.json()) as {
        data: { request_id: string; queue_position?: number; decision?: EligibilityDecision };
      };
      return json.data;
    } finally {
      clearTimeout(timer);
    }
  }

  async getDecision(
    requestId: string,
    correlationId: string,
    authHeader?: string,
  ): Promise<EligibilityDecision | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/eligibility/requests/${requestId}`, {
        headers: {
          'X-Correlation-ID': correlationId,
          'X-API-Version': 'v1',
          ...(authHeader ? { Authorization: authHeader } : {}),
        },
        signal: controller.signal,
      });
      if (res.status === 404) return null;
      if (!res.ok) return null;
      const json = (await res.json()) as { data: EligibilityDecision };
      return json.data;
    } catch (err) {
      logger.warn({ correlation_id: correlationId, err }, 'Failed polling Team A decision');
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async releaseLease(leaseId: string, correlationId: string, authHeader?: string): Promise<void> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl}/internal/v1/locks/${encodeURIComponent(leaseId)}`, {
        method: 'DELETE',
        headers: {
          'X-Correlation-ID': correlationId,
          'X-API-Version': 'v1',
          ...(authHeader ? { Authorization: authHeader } : {}),
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        logger.warn({ correlation_id: correlationId, leaseId, status: res.status }, 'Lease release non-OK');
      }
    } catch (err) {
      logger.warn({ correlation_id: correlationId, leaseId, err }, 'Lease release failed');
    } finally {
      clearTimeout(timer);
    }
  }
}

export const teamAClient = new TeamAClient();

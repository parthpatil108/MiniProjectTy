import { RankingResult, createLogger } from '@placement/shared/commonEnvelope';

const logger = createLogger('team-c:teamBClient');

export class TeamBClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private latestKnownGraphVersion = '1';

  constructor(
    baseUrl = process.env.TEAM_B_URL || 'http://localhost:3002',
    timeoutMs = Number(process.env.ENGINE_TIMEOUT_MS || 3000),
  ) {
    this.baseUrl = baseUrl;
    this.timeoutMs = timeoutMs;
  }

  async syncStudent(student: Record<string, unknown>, correlationId: string): Promise<void> {
    const id = String(student.student_id || '');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl}/internal/v1/profiles/students/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-Correlation-ID': correlationId,
          'X-API-Version': 'v1',
        },
        body: JSON.stringify(student),
        signal: controller.signal,
      });
      if (res.ok) {
        const json = (await res.json()) as { data?: { graph_version?: string } };
        if (json.data?.graph_version) this.latestKnownGraphVersion = json.data.graph_version;
      }
    } catch (err) {
      logger.warn({ correlation_id: correlationId, studentId: id, err }, 'Team B student sync failed (best-effort)');
    } finally {
      clearTimeout(timer);
    }
  }

  async syncDrive(drive: Record<string, unknown>, correlationId: string): Promise<void> {
    const id = String(drive.drive_id || '');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl}/internal/v1/profiles/drives/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-Correlation-ID': correlationId,
          'X-API-Version': 'v1',
        },
        body: JSON.stringify(drive),
        signal: controller.signal,
      });
      if (res.ok) {
        const json = (await res.json()) as { data?: { graph_version?: string } };
        if (json.data?.graph_version) this.latestKnownGraphVersion = json.data.graph_version;
      }
    } catch (err) {
      logger.warn({ correlation_id: correlationId, driveId: id, err }, 'Team B drive sync failed (best-effort)');
    } finally {
      clearTimeout(timer);
    }
  }

  async computeRanking(
    driveId: string,
    correlationId: string,
    authHeader?: string,
  ): Promise<{ ranking: RankingResult | null; degraded: boolean }> {
    const attempt = async (): Promise<RankingResult | null> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const res = await fetch(`${this.baseUrl}/api/v1/rankings/compute`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Correlation-ID': correlationId,
            'X-API-Version': 'v1',
            ...(authHeader ? { Authorization: authHeader } : {}),
          },
          body: JSON.stringify({
            drive_id: driveId,
            graph_version: this.latestKnownGraphVersion,
            algorithm: 'WEIGHTED_SCORE',
          }),
          signal: controller.signal,
        });
        if (!res.ok) return null;
        const json = (await res.json()) as { data: RankingResult };
        return json.data;
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      const first = await attempt();
      if (!first) return { ranking: null, degraded: true };
      if (Number(first.graph_version) < Number(this.latestKnownGraphVersion)) {
        logger.warn(
          { correlation_id: correlationId, got: first.graph_version, expected: this.latestKnownGraphVersion },
          'Stale graph_version from Team B; retrying',
        );
        const retry = await attempt();
        const stale = !retry || Number(retry.graph_version) < Number(this.latestKnownGraphVersion);
        return { ranking: retry, degraded: stale };
      }
      return { ranking: first, degraded: false };
    } catch (err) {
      logger.warn({ correlation_id: correlationId, driveId, err }, 'Team B computeRanking failed');
      return { ranking: null, degraded: true };
    }
  }
}

export const teamBClient = new TeamBClient();

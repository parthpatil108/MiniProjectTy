// Team A: Collects evaluation latency/counts and streams live eligibility events over SSE.
// Exposes metrics to the Team D dashboard.
import { Request, Response } from 'express';

export interface TelemetryEvent {
  type: string;
  correlation_id: string;
  payload: unknown;
  timestamp: string;
}

export class EligibilityTelemetry {
  public totalEvaluated = 0;
  public totalEligible = 0;
  public totalRejected = 0;
  private readonly evalTimes: number[] = [];
  private readonly listeners = new Set<(ev: TelemetryEvent) => void>();

  record(eligible: boolean, evalTimeMs: number, correlationId: string, payload: unknown): void {
    this.totalEvaluated++;
    if (eligible) this.totalEligible++;
    else this.totalRejected++;
    this.evalTimes.push(evalTimeMs);
    if (this.evalTimes.length > 500) this.evalTimes.shift();

    const ev: TelemetryEvent = {
      type: 'eligibility_evaluated',
      correlation_id: correlationId,
      payload,
      timestamp: new Date().toISOString(),
    };
    for (const l of this.listeners) l(ev);
  }

  snapshot() {
    const sorted = [...this.evalTimes].sort((a, b) => a - b);
    const p95 = sorted.length > 0 ? sorted[Math.floor(sorted.length * 0.95)] : 0;
    return {
      totalEvaluated: this.totalEvaluated,
      totalEligible: this.totalEligible,
      totalRejected: this.totalRejected,
      p95EvaluationMs: p95,
    };
  }

  stream(req: Request, res: Response): void {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    const listener = (ev: TelemetryEvent) => {
      res.write(`event: ${ev.type}\n`);
      res.write(`data: ${JSON.stringify(ev)}\n\n`);
    };
    this.listeners.add(listener);
    req.on('close', () => {
      this.listeners.delete(listener);
      res.end();
    });
  }
}

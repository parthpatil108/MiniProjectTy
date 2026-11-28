// Team C (L5 Storage): Append-only writer/reader for audit.jsonl and outbox.jsonl.
// Assigns a monotonic sequence number to outbox events for resumable SSE.
import fs from 'node:fs';
import path from 'node:path';

export interface AuditEntry {
  actor: string;
  action: string;
  before: unknown;
  after: unknown;
  correlation_id: string;
  source_service: string;
  timestamp: string;
  entity_table: string;
  entity_id: string;
}

export interface OutboxEvent {
  sequence: number;
  actor: string;
  action: string;
  before: unknown;
  after: unknown;
  correlation_id: string;
  source_service: string;
  timestamp: string;
  entity_table: string;
  entity_id: string;
}

export class AuditLog {
  public readonly auditPath: string;
  public readonly outboxPath: string;
  private outboxSeq = 0;
  private readonly listeners = new Set<(event: OutboxEvent) => void>();

  constructor(dataDir: string) {
    this.auditPath = path.join(dataDir, 'audit.jsonl');
    this.outboxPath = path.join(dataDir, 'outbox.jsonl');
  }

  initialize(): void {
    const dir = path.dirname(this.auditPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(this.auditPath)) fs.writeFileSync(this.auditPath, '', 'utf8');
    if (!fs.existsSync(this.outboxPath)) fs.writeFileSync(this.outboxPath, '', 'utf8');
    const events = this.readOutbox();
    this.outboxSeq = events.reduce((max, ev) => Math.max(max, ev.sequence), 0);
  }

  appendAudit(entry: AuditEntry): AuditEntry {
    fs.appendFileSync(this.auditPath, JSON.stringify(entry) + '\n', 'utf8');
    return entry;
  }

  appendOutbox(entry: AuditEntry): OutboxEvent {
    const event: OutboxEvent = { sequence: ++this.outboxSeq, ...entry };
    fs.appendFileSync(this.outboxPath, JSON.stringify(event) + '\n', 'utf8');
    for (const listener of this.listeners) listener(event);
    return event;
  }

  onOutbox(listener: (event: OutboxEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  readAudit(): AuditEntry[] {
    if (!fs.existsSync(this.auditPath)) return [];
    return fs
      .readFileSync(this.auditPath, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as AuditEntry);
  }

  readOutbox(afterSequence = 0): OutboxEvent[] {
    if (!fs.existsSync(this.outboxPath)) return [];
    return fs
      .readFileSync(this.outboxPath, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as OutboxEvent)
      .filter((ev) => ev.sequence > afterSequence);
  }
}

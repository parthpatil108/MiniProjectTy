// Team C (L2 Service): Streams committed outbox.jsonl events to Team D over Server-Sent Events (SSE).
// Supports resuming from a sequence number via Last-Event-ID.
import { Request, Response } from 'express';
import { OutboxEvent } from '../storage/audit/auditLog';
import { StorageManager } from '../storage/storageManager';

export class OutboxPublisher {
  constructor(private readonly storage: StorageManager) {}

  stream(req: Request, res: Response): void {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const lastIdHeader = req.header('Last-Event-ID');
    const afterParam = req.query.after as string | undefined;
    const afterSeq = Number(lastIdHeader || afterParam || 0) || 0;

    const sendEvent = (ev: OutboxEvent) => {
      res.write(`id: ${ev.sequence}\n`);
      res.write(`event: outbox\n`);
      res.write(`data: ${JSON.stringify(ev)}\n\n`);
    };

    for (const ev of this.storage.auditLog.readOutbox(afterSeq)) {
      sendEvent(ev);
    }

    const unsubscribe = this.storage.auditLog.onOutbox(sendEvent);
    const heartbeat = setInterval(() => {
      res.write(`: heartbeat ${Date.now()}\n\n`);
    }, 15000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
      res.end();
    });
  }
}

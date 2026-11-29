import fs from 'node:fs';
import path from 'node:path';
import express, { Express, Request } from 'express';
import {
  API_VERSION,
  Drive,
  StudentProfile,
  log,
  resolveCorrelationId,
} from '../../shared/src/commonEnvelope';
import { ValidationError, errorHandler } from '../../shared/src/errorEnvelope';
import { sendSuccess } from '../../shared/src/responseEnvelope';
import { RankingService } from './services/rankingService';

function loadSeedIntoRanking(service: RankingService): void {
  const seedPath = [
    path.resolve(__dirname, '../../shared/fixtures/seed/seed.json'),
    path.resolve(__dirname, '../../../shared/fixtures/seed/seed.json'),
  ].find((p) => fs.existsSync(p));
  if (!seedPath) return;
  const raw = JSON.parse(fs.readFileSync(seedPath, 'utf8')) as {
    students: StudentProfile[];
    drives: Drive[];
  };
  for (const s of raw.students) service.syncStudent(s);
  for (const d of raw.drives) service.syncDrive(d);
}

export function createTeamBApp(): { app: Express; rankingService: RankingService } {
  const app = express();
  app.use(express.json());

  app.use((req, res, next) => {
    const cid = resolveCorrelationId(req.header('X-Correlation-ID'));
    (req as Request & { correlationId: string }).correlationId = cid;
    res.setHeader('X-Correlation-ID', cid);
    res.setHeader('X-API-Version', API_VERSION);
    next();
  });

  const rankingService = new RankingService();
  loadSeedIntoRanking(rankingService);
  const startedAt = Date.now();

  app.get('/healthz', (req, res) => {
    const cid = (req as Request & { correlationId: string }).correlationId;
    return sendSuccess(
      res,
      {
        status: 'ok',
        service: 'team-b',
        graph_version: String(rankingService.graph.version),
        uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
      },
      cid,
    );
  });

  app.put('/internal/v1/profiles/students/:id', (req, res, next) => {
    try {
      const cid = (req as unknown as { correlationId: string }).correlationId;
      const student = { ...req.body, student_id: req.params.id } as StudentProfile;
      const graph_version = rankingService.syncStudent(student);
      return sendSuccess(res, { synced: true, graph_version }, cid);
    } catch (err) {
      return next(err);
    }
  });

  app.put('/internal/v1/profiles/drives/:id', (req, res, next) => {
    try {
      const cid = (req as unknown as { correlationId: string }).correlationId;
      const drive = { ...req.body, drive_id: req.params.id } as Drive;
      const graph_version = rankingService.syncDrive(drive);
      return sendSuccess(res, { synced: true, graph_version }, cid);
    } catch (err) {
      return next(err);
    }
  });

  app.delete('/internal/v1/profiles/drives/:id', (req, res, next) => {
    try {
      const cid = (req as unknown as { correlationId: string }).correlationId;
      const graph_version = rankingService.deleteDrive(req.params.id);
      return sendSuccess(res, { deleted: true, graph_version }, cid);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/v1/rankings/compute', (req, res, next) => {
    try {
      const cid = (req as Request & { correlationId: string }).correlationId;
      const {
        drive_id,
        graph_version,
        algorithm,
        optimization_metric,
        constraints,
        weights,
        candidate_pool,
        preview,
      } = req.body || {};
      if (!drive_id) throw new ValidationError('drive_id is required');
      const result = rankingService.computeRanking({
        drive_id,
        graph_version,
        algorithm,
        optimization_metric,
        constraints,
        weights,
        candidate_pool,
        preview,
      });
      return sendSuccess(res, result, cid);
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/v1/rankings/suggestions', (req, res) => {
    const cid = (req as Request & { correlationId: string }).correlationId;
    const prefix = String(req.query.prefix || '');
    const suggestions = rankingService.trie.suggest(prefix, 10);
    return sendSuccess(res, { prefix, suggestions }, cid);
  });

  app.get('/api/v1/rankings/:rankingId', (req, res, next) => {
    try {
      const cid = (req as unknown as { correlationId: string }).correlationId;
      return sendSuccess(res, rankingService.getRanking(req.params.rankingId), cid);
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/v1/profiles', (req, res) => {
    const cid = (req as unknown as { correlationId: string }).correlationId;
    return sendSuccess(res, rankingService.getProfiles(), cid);
  });

  app.get('/internal/v1/shortlist-index/:key', (req, res) => {
    const cid = (req as unknown as { correlationId: string }).correlationId;
    const driveId = req.query.drive_id ? String(req.query.drive_id) : undefined;
    return sendSuccess(res, rankingService.lookupShortlist(req.params.key, driveId), cid);
  });

  app.post('/internal/v1/shortlist-cache/invalidate', (req, res) => {
    const cid = (req as Request & { correlationId: string }).correlationId;
    return sendSuccess(res, rankingService.invalidateCache(), cid);
  });

  app.get('/api/v1/analytics/cohort', (req, res) => {
    const cid = (req as Request & { correlationId: string }).correlationId;
    return sendSuccess(res, rankingService.getCohortAnalytics(), cid);
  });

  app.post('/api/v1/analytics/analyse', (req, res) => {
    const cid = (req as Request & { correlationId: string }).correlationId;
    return sendSuccess(res, rankingService.analyseCohort(req.body || {}), cid);
  });

  app.get('/api/v1/metrics/ranking', (req, res) => {
    const cid = (req as Request & { correlationId: string }).correlationId;
    return sendSuccess(res, rankingService.getRankingMetrics(), cid);
  });

  app.use(errorHandler);
  return { app, rankingService };
}

if (require.main === module) {
  const { app } = createTeamBApp();
  const port = Number(process.env.TEAM_B_PORT || process.env.PORT || 3002);
  app.listen(port, () => {
    log('team-b', 'info', `Team B Ranking & Analytics Service listening on port ${port}`);
  });
}

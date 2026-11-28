import request from 'supertest';
import { createTeamBApp } from '../src/server';
import { AvlShortlistIndex } from '../src/ranking/avlShortlist';

describe('Team B — Skill Graph, AVL Shortlist Index & Ranking', () => {
  test('AVL shortlist index maintains balanced height and supports score range queries + hash lookup', () => {
    const avl = new AvlShortlistIndex();
    for (let i = 1; i <= 20; i++) {
      avl.insert(`STU-${i}`, i * 5);
    }
    expect(avl.height()).toBeLessThanOrEqual(6);
    expect(avl.lookupScore('STU-10')).toBe(50);
    expect(avl.rangeByScore(75, 90)).toEqual(['STU-15', 'STU-16', 'STU-17', 'STU-18']);
  });

  test('computes deterministic rankings echoing graph_version and detects stale/future graph_version', async () => {
    const { app } = createTeamBApp();

    const r1 = await request(app)
      .post('/api/v1/rankings/compute')
      .send({ drive_id: 'DRV001', algorithm: 'HEAP_TOPK', constraints: { top_k: 5 } });
    expect(r1.status).toBe(200);
    expect(r1.body.data.ordered_candidates).toHaveLength(5);
    expect(r1.body.data.graph_version).toBeTruthy();

    const sug = await request(app).get('/api/v1/rankings/suggestions?prefix=py');
    expect(sug.status).toBe(200);
    expect(sug.body.data.suggestions).toContain('Python');

    const badVer = await request(app)
      .post('/api/v1/rankings/compute')
      .send({ drive_id: 'DRV001', graph_version: '99999' });
    expect(badVer.status).toBe(409);
    expect(badVer.body.error.code).toBe('VERSION_MISMATCH');
  });
});

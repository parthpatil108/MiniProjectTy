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
    expect(sug.body.data.suggestions).toContain('python');

    const badVer = await request(app)
      .post('/api/v1/rankings/compute')
      .send({ drive_id: 'DRV001', graph_version: '99999' });
    expect(badVer.status).toBe(409);
    expect(badVer.body.error.code).toBe('VERSION_MISMATCH');

    const profiles = await request(app).get('/api/v1/profiles');
    expect(profiles.status).toBe(200);
    expect(profiles.body.data.representation_comparison).toHaveProperty('adj_list_bytes_est');

    const lookup = await request(app).get('/internal/v1/shortlist-index/2403036?drive_id=DRV001');
    expect(lookup.status).toBe(200);
    expect(lookup.body.data).toHaveProperty('avl_lookup_us');

    const badWeights = await request(app)
      .post('/api/v1/rankings/compute')
      .send({ drive_id: 'DRV001', weights: { cgpa: 50, skills: 10, attendance: 10, project: 0 } });
    expect(badWeights.status).toBe(400);

    const badSkill = await request(app)
      .put('/internal/v1/profiles/students/2403036')
      .send({ branch: 'CSE', cgpa: 9.0, backlogs: 0, attendance: 90, skills: ['invalid_skill'] });
    expect(badSkill.status).toBe(400);
  });
});

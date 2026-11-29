// Team D (UI): Staff Applicants & Rankings page with preview/compute, weight validation, and offer commit/compensate.
import React, { useEffect, useMemo, useState } from 'react';
import type {
  Application,
  Drive,
  RankingAlgorithm,
  RankingResult,
  StudentProfile,
} from '../../../shared/src/commonEnvelope';
import { PortalApiError, friendlyStatus, portalApi, refCode } from '../portalApi';

export const ApplicantsRankingsView: React.FC = () => {
  const [drives, setDrives] = useState<Drive[]>([]);
  const [apps, setApps] = useState<Application[]>([]);
  const [students, setStudents] = useState<Map<string, StudentProfile>>(new Map());
  const [selectedDriveId, setSelectedDriveId] = useState('');

  const [algorithm, setAlgorithm] = useState<RankingAlgorithm>('WEIGHTED_SCORE');
  const [metric, setMetric] = useState('composite_score');
  const [topK, setTopK] = useState('10');
  const [minScore, setMinScore] = useState('0');
  const [wCgpa, setWCgpa] = useState('55');
  const [wSkills, setWSkills] = useState('25');
  const [wAtt, setWAtt] = useState('10');
  const [wProj, setWProj] = useState('10');

  const [ranking, setRanking] = useState<
    (RankingResult & { components_by_student?: Record<string, Record<string, number>> }) | null
  >(null);
  const [isPreview, setIsPreview] = useState(false);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    Promise.all([portalApi.getDrives(), portalApi.getApplications(), portalApi.getStudents()])
      .then(([dRes, aRes, sRes]) => {
        setDrives(dRes.drives);
        setApps(aRes.applications);
        setStudents(new Map(sRes.students.map((s) => [s.student_id, s])));
        if (dRes.drives.length > 0 && !selectedDriveId) {
          setSelectedDriveId(dRes.drives[0].drive_id);
        }
      })
      .catch((err) => setError(err instanceof PortalApiError ? err.actionHint : 'Could not load applicants.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const driveApps = useMemo(
    () => apps.filter((a) => a.drive_id === selectedDriveId),
    [apps, selectedDriveId],
  );

  const runRanking = async (preview: boolean) => {
    if (!selectedDriveId) return;
    setError('');
    setMsg('');
    const weights = {
      cgpa: Number(wCgpa),
      skills: Number(wSkills),
      attendance: Number(wAtt),
      project: Number(wProj),
    };
    const sum = weights.cgpa + weights.skills + weights.attendance + weights.project;
    if (Object.values(weights).some((v) => Number.isNaN(v) || v < 0)) {
      setError('Weight values cannot be negative.');
      return;
    }
    if (Math.abs(sum - 100) > 0.01) {
      setError(`Weight vector must sum to 100 (currently ${sum}).`);
      return;
    }
    const pool = driveApps.length > 0 ? driveApps.map((a) => a.student_id) : undefined;
    const payload = {
      drive_id: selectedDriveId,
      algorithm,
      optimization_metric: metric,
      constraints: {
        top_k: Number(topK) || 10,
        min_score: Number(minScore) || 0,
      },
      weights,
      candidate_pool: pool,
    };
    try {
      const res = preview
        ? await portalApi.previewRanking(payload)
        : await portalApi.computeRanking(selectedDriveId, payload);
      setRanking(res as typeof ranking);
      setIsPreview(preview);
      setMsg(
        preview
          ? 'Ranking preview generated (not saved).'
          : `Ranking saved (${refCode(res.ranking_id)}).`,
      );
    } catch (err) {
      setError(err instanceof PortalApiError ? err.actionHint : 'Could not compute ranking.');
    }
  };

  const transition = async (app: Application & { _version?: number }, nextState: string) => {
    setError('');
    setMsg('');
    try {
      await portalApi.transitionApplication(app.application_id, nextState, app._version ?? app.version);
      setMsg(`Updated application to ${friendlyStatus(nextState)}.`);
      load();
    } catch (err) {
      setError(err instanceof PortalApiError ? err.actionHint : 'Transition failed.');
    }
  };

  const issueOffer = async (app: Application & { _version?: number }) => {
    setError('');
    setMsg('');
    try {
      await portalApi.commitOffer({
        application_id: app.application_id,
        expectedVersion: app._version ?? app.version,
        lease_id: app.lease_id || undefined,
      });
      setMsg('Offer issued and seat count updated.');
      load();
    } catch (err) {
      setError(err instanceof PortalApiError ? err.actionHint : 'Offer commit failed.');
    }
  };

  const compensate = async (app: Application) => {
    setError('');
    setMsg('');
    try {
      await portalApi.compensateOffer({
        application_id: app.application_id,
        lease_id: app.lease_id || undefined,
        reason: 'Manual compensation from placement review',
      });
      setMsg('Released held resources for this application.');
      load();
    } catch (err) {
      setError(err instanceof PortalApiError ? err.actionHint : 'Compensation failed.');
    }
  };

  const rankByStudent = useMemo(() => {
    const m = new Map<string, { rank: number; score: number }>();
    for (const c of ranking?.ordered_candidates || []) {
      m.set(c.student_id, { rank: c.rank, score: c.score });
    }
    return m;
  }, [ranking]);

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>Applicants &amp; Rankings</h1>
          <p className="sub">Review drive applicants, configure ranking weights, shortlist candidates, and issue offers.</p>
        </div>
        <select
          aria-label="Select drive"
          className="form-control"
          style={{ maxWidth: 280 }}
          value={selectedDriveId}
          onChange={(e) => {
            setSelectedDriveId(e.target.value);
            setRanking(null);
          }}
        >
          {drives.map((d) => (
            <option key={d.drive_id} value={d.drive_id}>
              {d.company} — {d.title || 'Campus Role'}
            </option>
          ))}
        </select>
      </div>

      {msg && <div className="alert-banner ok" role="status" style={{ marginBottom: '1rem' }}>{msg}</div>}
      {error && <div className="alert-banner err" role="alert" style={{ marginBottom: '1rem' }}>{error}</div>}

      <div className="card" style={{ marginBottom: '1.25rem' }}>
        <div className="card-head">
          <h2>Ranking Configuration</h2>
        </div>
        <div className="card-body">
          <div className="grid cols-4" style={{ gap: '.75rem' }}>
            <div className="form-group">
              <label htmlFor="rnk-algo" className="form-label">Algorithm</label>
              <select id="rnk-algo" className="form-control" value={algorithm} onChange={(e) => setAlgorithm(e.target.value as RankingAlgorithm)}>
                <option value="WEIGHTED_SCORE">Weighted score</option>
                <option value="HEAP_TOPK">Heap Top-K</option>
                <option value="MERGE_SORT">Merge sort</option>
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="rnk-metric" className="form-label">Optimization metric</label>
              <select id="rnk-metric" className="form-control" value={metric} onChange={(e) => setMetric(e.target.value)}>
                <option value="composite_score">Composite score</option>
                <option value="skill_first">Skill match priority</option>
                <option value="academic_merit">Academic merit</option>
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="rnk-topk" className="form-label">Top K</label>
              <input id="rnk-topk" className="form-control" type="number" min="1" value={topK} onChange={(e) => setTopK(e.target.value)} />
            </div>
            <div className="form-group">
              <label htmlFor="rnk-min" className="form-label">Min score</label>
              <input id="rnk-min" className="form-control" type="number" min="0" value={minScore} onChange={(e) => setMinScore(e.target.value)} />
            </div>
          </div>

          <div className="grid cols-4" style={{ gap: '.75rem', marginTop: '.75rem' }}>
            <div className="form-group">
              <label htmlFor="w-cgpa" className="form-label">CGPA weight</label>
              <input id="w-cgpa" className="form-control" type="number" value={wCgpa} onChange={(e) => setWCgpa(e.target.value)} />
            </div>
            <div className="form-group">
              <label htmlFor="w-skills" className="form-label">Skills weight</label>
              <input id="w-skills" className="form-control" type="number" value={wSkills} onChange={(e) => setWSkills(e.target.value)} />
            </div>
            <div className="form-group">
              <label htmlFor="w-att" className="form-label">Attendance weight</label>
              <input id="w-att" className="form-control" type="number" value={wAtt} onChange={(e) => setWAtt(e.target.value)} />
            </div>
            <div className="form-group">
              <label htmlFor="w-proj" className="form-label">Project weight</label>
              <input id="w-proj" className="form-control" type="number" value={wProj} onChange={(e) => setWProj(e.target.value)} />
            </div>
          </div>

          <div className="row" style={{ gap: '.5rem', justifyContent: 'flex-end', marginTop: '1rem' }}>
            <button type="button" className="btn btn-secondary" onClick={() => void runRanking(true)}>
              Preview ranking
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void runRanking(false)}>
              Compute &amp; save ranking
            </button>
          </div>
        </div>
      </div>

      {ranking && (
        <div className="card" style={{ marginBottom: '1.25rem' }}>
          <div className="card-head">
            <h2>{isPreview ? 'Ranking Preview' : 'Saved Ranking Result'}</h2>
            <span className="sub">
              Explored: {ranking.explored_candidate_count} · Tie-break: {ranking.tie_break_rule}
            </span>
          </div>
          <div className="card-body table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Rank</th>
                  <th scope="col">Student</th>
                  <th scope="col">Score</th>
                  <th scope="col">Breakdown</th>
                </tr>
              </thead>
              <tbody>
                {ranking.ordered_candidates.map((c) => {
                  const s = students.get(c.student_id);
                  const comp = ranking.components_by_student?.[c.student_id];
                  return (
                    <tr key={c.student_id}>
                      <td><b>#{c.rank}</b></td>
                      <td>{s ? `${s.name} (${c.student_id})` : c.student_id}</td>
                      <td><b>{c.score}</b></td>
                      <td className="sub">
                        {comp
                          ? `CGPA ${comp.cgpa ?? 0} · Skills ${comp.skills ?? 0} · Att ${comp.attendance ?? 0} · Proj ${comp.project ?? 0}`
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-head">
          <h2>Applicants ({driveApps.length})</h2>
        </div>
        <div className="card-body table-wrap">
          {loading ? (
            <p className="sub">Loading applicants…</p>
          ) : driveApps.length === 0 ? (
            <p className="sub">No applications submitted for this drive yet.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th scope="col">Student</th>
                  <th scope="col">Branch &amp; CGPA</th>
                  <th scope="col">Rank / Score</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {driveApps.map((a) => {
                  const s = students.get(a.student_id);
                  const r = rankByStudent.get(a.student_id);
                  return (
                    <tr key={a.application_id}>
                      <td>
                        <b>{s ? s.name : a.student_id}</b>
                        <div className="sub">ID: {a.student_id} · Ref: {refCode(a.application_id)}</div>
                      </td>
                      <td>{s ? `${s.branch} · CGPA ${s.cgpa}` : '—'}</td>
                      <td>{r ? `#${r.rank} (${r.score})` : '—'}</td>
                      <td>
                        <span className={`badge ${a.state === 'COMPENSATION_REQUIRED' ? 'badge-err' : 'badge-info'}`}>
                          {a.state === 'COMPENSATION_REQUIRED' ? 'Needs attention' : friendlyStatus(a.state)}
                        </span>
                      </td>
                      <td>
                        <div className="row" style={{ gap: '.35rem', flexWrap: 'wrap' }}>
                          {['APPLIED', 'SCREENING', 'RULE_EVALUATED'].includes(a.state) && (
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void transition(a, 'SHORTLISTED')}>
                              Shortlist
                            </button>
                          )}
                          {a.state === 'SHORTLISTED' && (
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void transition(a, 'INTERVIEW_SCHEDULED')}>
                              Schedule interview
                            </button>
                          )}
                          {a.state === 'INTERVIEW_SCHEDULED' && (
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void transition(a, 'SELECTED')}>
                              Mark selected
                            </button>
                          )}
                          {['SHORTLISTED', 'INTERVIEW_SCHEDULED', 'SELECTED'].includes(a.state) && (
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => void issueOffer(a)}>
                              Issue offer
                            </button>
                          )}
                          {a.state === 'COMPENSATION_REQUIRED' && (
                            <button type="button" className="btn btn-warn btn-sm" onClick={() => void compensate(a)}>
                              Retry / Release
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </section>
  );
};

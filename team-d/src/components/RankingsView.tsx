// Team D (UI): Lets users compute and inspect candidate rankings from Team B.
import React, { useEffect, useState } from 'react';
import { Drive, RankingResult } from '../../../shared/src/commonEnvelope';
import { PortalApiError, portalApi } from '../portalApi';

export const RankingsView: React.FC = () => {
  const [drives, setDrives] = useState<Drive[]>([]);
  const [selectedDrive, setSelectedDrive] = useState('DRV001');
  const [algorithm, setAlgorithm] = useState('WEIGHTED_SCORE');
  const [result, setResult] = useState<RankingResult | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    portalApi
      .getDrives()
      .then((res) => {
        setDrives(res.drives);
        if (res.drives.length > 0) setSelectedDrive(res.drives[0].drive_id);
      })
      .catch(() => {});
  }, []);

  const compute = async () => {
    setError('');
    try {
      const r = await portalApi.computeRanking(selectedDrive, algorithm);
      setResult(r);
    } catch (err) {
      setError(err instanceof PortalApiError ? err.actionHint : 'Ranking computation failed');
    }
  };

  useEffect(() => {
    void compute();
  }, [selectedDrive, algorithm]);

  return (
    <div>
      <div className="page-header" style={{ marginBottom: '1.25rem' }}>
        <h1>Candidate Rankings</h1>
        <p className="sub">Version-aware ranking computed by Team B using Skill Graph &amp; AVL Shortlist Index.</p>
      </div>

      <div className="card row" style={{ gap: '1rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
        <div>
          <label className="form-label">Drive</label>
          <select
            className="form-control"
            value={selectedDrive}
            onChange={(e) => setSelectedDrive(e.target.value)}
          >
            {drives.map((d) => (
              <option key={d.drive_id} value={d.drive_id}>
                {d.drive_id} — {d.company}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="form-label">Algorithm</label>
          <select
            className="form-control"
            value={algorithm}
            onChange={(e) => setAlgorithm(e.target.value)}
          >
            <option value="WEIGHTED_SCORE">WEIGHTED_SCORE</option>
            <option value="HEAP_TOPK">HEAP_TOPK</option>
            <option value="MERGE_SORT">MERGE_SORT</option>
          </select>
        </div>
      </div>

      {error && <div className="card form-error">{error}</div>}

      {result && (
        <div className="card">
          <div className="row between" style={{ marginBottom: '.75rem' }}>
            <span>
              <b>Ranking ID:</b> <span className="mono">{result.ranking_id}</span>
            </span>
            <span className="small muted mono">
              graph_version: {result.graph_version} · {result.tie_break_rule}
            </span>
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Student ID</th>
                <th>Score</th>
              </tr>
            </thead>
            <tbody>
              {result.ordered_candidates.slice(0, 15).map((c) => (
                <tr key={c.student_id}>
                  <td className="mono">#{c.rank}</td>
                  <td className="mono">{c.student_id}</td>
                  <td className="mono">{c.score}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

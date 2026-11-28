// Team D (UI): Displays placement conversion metrics and department breakdowns for TPO/Admin.
import React, { useEffect, useState } from 'react';
import { PortalApiError, portalApi } from '../portalApi';

export const AnalyticsView: React.FC = () => {
  const [perf, setPerf] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    portalApi
      .getPerformanceReport()
      .then((res) => setPerf(res))
      .catch((err) => setError(err instanceof PortalApiError ? err.actionHint : 'Failed to load analytics'));
  }, []);

  if (error) return <div className="card form-error">{error}</div>;
  if (!perf) return <div className="card">Loading analytics…</div>;

  const byDept = (perf.by_department || {}) as Record<
    string,
    { students: number; applications: number; offers: number }
  >;

  return (
    <div>
      <div className="page-header" style={{ marginBottom: '1.25rem' }}>
        <h1>Placement Analytics &amp; Reports</h1>
        <p className="sub">Departmental conversion and offer metrics from Team C.</p>
      </div>

      <div className="kpi-grid">
        <div className="kpi"><div className="kpi-label">Total Students</div><div className="kpi-val">{String(perf.total_students ?? 0)}</div></div>
        <div className="kpi"><div className="kpi-label">Total Drives</div><div className="kpi-val">{String(perf.total_drives ?? 0)}</div></div>
        <div className="kpi"><div className="kpi-label">Total Applications</div><div className="kpi-val">{String(perf.total_applications ?? 0)}</div></div>
        <div className="kpi"><div className="kpi-label">Conversion Rate</div><div className="kpi-val">{String(perf.conversion_rate_pct ?? 0)}%</div></div>
      </div>

      <div className="card" style={{ marginTop: '1.25rem' }}>
        <h3 style={{ marginBottom: '.75rem' }}>Department Breakdown</h3>
        <table className="data-table">
          <thead>
            <tr>
              <th>Branch</th>
              <th>Students</th>
              <th>Applications</th>
              <th>Offers</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(byDept).map(([branch, stats]) => (
              <tr key={branch}>
                <td><b>{branch}</b></td>
                <td>{stats.students}</td>
                <td>{stats.applications}</td>
                <td>{stats.offers}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// Team D (UI): Staff Placement Reports page with branch/company filters, SVG bar visualization, CSV export, and print view.
import React, { useEffect, useState } from 'react';
import { ALLOWED_BRANCHES, PortalApiError, portalApi } from '../portalApi';

export const ReportsView: React.FC = () => {
  const [report, setReport] = useState<Record<string, unknown> | null>(null);
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    portalApi
      .getReports()
      .then((res) => setReport(res))
      .catch((err) => setError(err instanceof PortalApiError ? err.actionHint : 'Could not load placement report.'))
      .finally(() => setLoading(false));
  }, []);

  const cohort = (report?.cohort || {}) as {
    total_students?: number;
    by_branch?: Record<string, { count: number; avgCgpa: number }>;
  };
  const byBranchEntries = Object.entries(cohort.by_branch || {}).filter(
    ([b]) => branchFilter === 'ALL' || b === branchFilter,
  );
  const maxCount = Math.max(1, ...byBranchEntries.map(([, v]) => v.count));

  const exportCsv = () => {
    const lines = ['Branch,Students,Average CGPA'];
    for (const [b, v] of byBranchEntries) {
      lines.push(`${b},${v.count},${v.avgCgpa}`);
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'placement-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>Placement Reports</h1>
          <p className="sub">Department performance, student readiness, and conversion summary.</p>
        </div>
        <div className="row page-actions" style={{ gap: '.5rem' }}>
          <select
            aria-label="Filter by department"
            className="form-control"
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
          >
            <option value="ALL">All departments</option>
            {ALLOWED_BRANCHES.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
          <button type="button" className="btn btn-secondary btn-sm" onClick={exportCsv}>
            Export CSV
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
            Print view
          </button>
        </div>
      </div>

      {error && <div className="alert-banner err" role="alert" style={{ marginBottom: '1rem' }}>{error}</div>}

      {loading || !report ? (
        <div className="card"><div className="card-body">Loading report…</div></div>
      ) : (
        <>
          <div className="grid cols-4" style={{ marginBottom: '1.25rem' }}>
            <div className="kpi">
              <div className="label">Total Students</div>
              <div className="val">{String(cohort.total_students ?? report.total_students ?? 0)}</div>
            </div>
            <div className="kpi">
              <div className="label">Total Drives</div>
              <div className="val">{String(report.total_drives ?? 0)}</div>
            </div>
            <div className="kpi">
              <div className="label">Total Applications</div>
              <div className="val">{String(report.total_applications ?? 0)}</div>
            </div>
            <div className="kpi">
              <div className="label">Offers Issued</div>
              <div className="val">{String(report.offers_issued ?? 0)}</div>
            </div>
          </div>

          <div className="card">
            <div className="card-head">
              <h2>Department Cohort Distribution</h2>
            </div>
            <div className="card-body">
              <svg
                width="100%"
                height={Math.max(120, byBranchEntries.length * 40)}
                role="img"
                aria-label="Department student count chart"
              >
                {byBranchEntries.map(([b, v], idx) => {
                  const pct = Math.round((v.count / maxCount) * 60);
                  const y = idx * 36 + 10;
                  return (
                    <g key={b}>
                      <text x="0" y={y + 16} fontSize="12" fill="currentColor">{b}</text>
                      <rect
                        x="100"
                        y={y + 2}
                        width={`${pct}%`}
                        height="20"
                        rx="4"
                        fill="var(--rit-navy)"
                      />
                      <text x="108" y={y + 16} fontSize="11" fill="#ffffff">
                        {v.count} (Avg {v.avgCgpa})
                      </text>
                    </g>
                  );
                })}
              </svg>

              <div className="table-wrap" style={{ marginTop: '1rem' }}>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Department</th>
                      <th scope="col">Students</th>
                      <th scope="col">Average CGPA</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byBranchEntries.map(([b, v]) => (
                      <tr key={b}>
                        <td><b>{b}</b></td>
                        <td>{v.count}</td>
                        <td>{v.avgCgpa}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
};

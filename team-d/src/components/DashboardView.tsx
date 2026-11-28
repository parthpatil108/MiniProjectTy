// Team D (UI): Main overview page showing KPI cards and active recruitment drives.
import React, { useEffect, useState } from 'react';
import { Application, Drive } from '../../../shared/src/commonEnvelope';
import { PortalApiError, portalApi } from '../portalApi';

export const DashboardView: React.FC<{ onNavigate: (path: string) => void }> = ({ onNavigate }) => {
  const [data, setData] = useState<{
    drives: Drive[];
    applications: Application[];
    alerts: string[];
    freshness: string;
    cohort: { total_students: number } | null;
  } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    portalApi
      .getDashboard()
      .then((res) => setData(res))
      .catch((err) => setError(err instanceof PortalApiError ? err.actionHint : 'Failed to load dashboard'));
  }, []);

  if (error) return <div className="card form-error">{error}</div>;
  if (!data) return <div className="card">Loading dashboard…</div>;

  const openDrives = data.drives.filter((d) => d.state === 'OPEN');
  const offers = data.applications.filter((a) => a.state === 'OFFER_ISSUED' || a.state === 'SELECTED');

  return (
    <div>
      <div className="page-header row between" style={{ marginBottom: '1.25rem' }}>
        <div>
          <h1>Placement Overview</h1>
          <p className="sub">Live aggregated state across Eligibility, Ranking, and System of Record.</p>
        </div>
        <span className="small muted mono">Freshness: {new Date(data.freshness).toLocaleTimeString()}</span>
      </div>

      {data.alerts.length > 0 && (
        <div className="card" style={{ borderLeft: '4px solid var(--accent-amber)', marginBottom: '1rem' }}>
          {data.alerts.map((a) => (
            <div key={a}>{a}</div>
          ))}
        </div>
      )}

      <div className="kpi-grid">
        <div className="kpi">
          <div className="kpi-label">Open Drives</div>
          <div className="kpi-val">{openDrives.length}</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Applications</div>
          <div className="kpi-val">{data.applications.length}</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Offers &amp; Selections</div>
          <div className="kpi-val">{offers.length}</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Cohort Size</div>
          <div className="kpi-val">{data.cohort?.total_students ?? '—'}</div>
        </div>
      </div>

      <div className="card" style={{ marginTop: '1.25rem' }}>
        <div className="row between" style={{ marginBottom: '.75rem' }}>
          <h3>Active Recruitment Drives</h3>
          <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('/drives')}>
            View all drives
          </button>
        </div>
        <table className="data-table">
          <thead>
            <tr>
              <th>Drive</th>
              <th>Company</th>
              <th>Package</th>
              <th>Seats</th>
              <th>Min CGPA</th>
              <th>State</th>
            </tr>
          </thead>
          <tbody>
            {openDrives.slice(0, 5).map((d) => (
              <tr key={d.drive_id}>
                <td className="mono">{d.drive_id}</td>
                <td><b>{d.company}</b></td>
                <td>{d.package}</td>
                <td>{d.seats}</td>
                <td>{d.criteria.min_cgpa}</td>
                <td><span className="badge badge-open">{d.state}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// Team D (UI): Main overview page showing placement counts and active recruitment drives.
import React, { useEffect, useState } from 'react';
import type { Application, Drive } from '../../../shared/src/commonEnvelope';
import { PortalApiError, formatDate, portalApi } from '../portalApi';

export const DashboardView: React.FC<{ onNavigate: (path: string) => void }> = ({ onNavigate }) => {
  const [data, setData] = useState<{
    drives: Drive[];
    applications: Application[];
    cohort: { total_students: number } | null;
  } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    portalApi
      .getDashboard()
      .then((res) => setData(res))
      .catch((err) => setError(err instanceof PortalApiError ? err.actionHint : 'Could not load dashboard.'));
  }, []);

  if (error) return <div className="card form-error">{error}</div>;
  if (!data) return <div className="card">Loading overview…</div>;

  const openDrives = data.drives.filter((d) => d.state === 'OPEN');
  const offers = data.applications.filter((a) => a.state === 'OFFER_ISSUED' || a.state === 'SELECTED');

  return (
    <div>
      <div className="page-header row between" style={{ marginBottom: '1.25rem' }}>
        <div>
          <h1>Placement Overview</h1>
          <p className="sub">Summary of active campus drives, applications, and offers.</p>
        </div>
      </div>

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
          <div className="kpi-label">Offers Issued</div>
          <div className="kpi-val">{offers.length}</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Registered Students</div>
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
        {openDrives.length === 0 ? (
          <p className="muted">No open drives right now. Check back soon.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Company</th>
                <th>Role</th>
                <th>Package</th>
                <th>Seats</th>
                <th>Min CGPA</th>
                <th>Deadline</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {openDrives.slice(0, 5).map((d) => (
                <tr key={d.drive_id}>
                  <td><b>{d.company}</b></td>
                  <td>{d.title || 'Campus Role'}</td>
                  <td>{d.package}</td>
                  <td>{d.seats}</td>
                  <td>{d.criteria.min_cgpa}</td>
                  <td>{formatDate(d.deadline)}</td>
                  <td><span className="badge badge-open">Open</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

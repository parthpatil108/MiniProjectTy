// Team D (UI): Student applications list showing company, role, friendly status, date, and withdrawal.
import React, { useEffect, useState } from 'react';
import type { Application, Drive } from '../../../shared/src/commonEnvelope';
import {
  PortalApiError,
  SessionUser,
  formatDate,
  friendlyStatus,
  portalApi,
} from '../portalApi';

const WITHDRAWABLE = new Set([
  'APPLIED',
  'SCREENING',
  'RULE_EVALUATED',
  'SHORTLISTED',
  'INTERVIEW_SCHEDULED',
  'WAITLISTED',
]);

export const ApplicationsView: React.FC<{ user: SessionUser }> = () => {
  const [apps, setApps] = useState<Application[]>([]);
  const [drivesById, setDrivesById] = useState<Record<string, Drive>>({});
  const [loading, setLoading] = useState(true);
  const [confirmWithdraw, setConfirmWithdraw] = useState<Application | null>(null);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [appsRes, drivesRes] = await Promise.all([
        portalApi.getApplications(),
        portalApi.getDrives(),
      ]);
      setApps(appsRes.applications);
      const map: Record<string, Drive> = {};
      for (const d of drivesRes.drives) map[d.drive_id] = d;
      setDrivesById(map);
    } catch (err) {
      setError(err instanceof PortalApiError ? err.actionHint : 'Could not load applications.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const withdraw = async (app: Application) => {
    setConfirmWithdraw(null);
    setMsg('');
    setError('');
    try {
      await portalApi.withdrawApplication(app.application_id);
      const d = drivesById[app.drive_id];
      setMsg(`Withdrawn application for ${d?.company || 'this drive'}.`);
      await load();
    } catch (err) {
      setError(err instanceof PortalApiError ? err.actionHint : 'Could not withdraw application.');
    }
  };

  return (
    <div>
      <div className="page-header" style={{ marginBottom: '1.25rem' }}>
        <h1>My Applications</h1>
        <p className="sub">Track your submitted applications and current selection status.</p>
      </div>

      {msg && <div className="card" style={{ borderLeft: '4px solid var(--accent-emerald)', marginBottom: '1rem' }}>{msg}</div>}
      {error && <div className="card form-error" style={{ marginBottom: '1rem' }}>{error}</div>}

      {confirmWithdraw && (
        <div className="card" style={{ borderLeft: '4px solid var(--accent-rose)', marginBottom: '1rem' }}>
          <p style={{ marginBottom: '.75rem' }}>
            Withdraw your application for{' '}
            <b>{drivesById[confirmWithdraw.drive_id]?.company || 'this drive'}</b>? This cannot be undone.
          </p>
          <div className="row" style={{ gap: '.5rem' }}>
            <button className="btn btn-danger btn-sm" onClick={() => void withdraw(confirmWithdraw)}>
              Confirm withdraw
            </button>
            <button className="btn btn-secondary btn-sm" onClick={() => setConfirmWithdraw(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="card">
        {loading ? (
          <p className="muted">Loading applications…</p>
        ) : apps.length === 0 ? (
          <p className="muted">You have not applied to any drives yet. Visit the Drives page to get started.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Company</th>
                <th>Role</th>
                <th>Status</th>
                <th>Applied On</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {apps.map((a) => {
                const d = drivesById[a.drive_id];
                return (
                  <tr key={a.application_id}>
                    <td><b>{d?.company || 'Campus Drive'}</b></td>
                    <td>{d?.title || 'Campus Role'}</td>
                    <td><span className="badge badge-info">{friendlyStatus(a.state)}</span></td>
                    <td>{formatDate(a.created_at)}</td>
                    <td>
                      {WITHDRAWABLE.has(a.state) && (
                        <button
                          className="btn btn-outline-danger btn-sm"
                          onClick={() => setConfirmWithdraw(a)}
                        >
                          Withdraw
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

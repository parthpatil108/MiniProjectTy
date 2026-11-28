// Team D (UI): Lists applications with withdraw (Student) and legal state-transition buttons (TPO/Admin).
import React, { useEffect, useState } from 'react';
import type { Application, ApplicationState } from '../../../shared/src/commonEnvelope';
import {
  PORTAL_ROLES,
  PORTAL_TRANSITIONS,
  PortalApiError,
  SessionUser,
  portalApi,
} from '../portalApi';

export const ApplicationsView: React.FC<{ user: SessionUser }> = ({ user }) => {
  const [apps, setApps] = useState<Application[]>([]);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = () => {
    portalApi
      .getApplications()
      .then((res) => setApps(res.applications))
      .catch((err) => setError(err instanceof PortalApiError ? err.actionHint : 'Failed to load applications'));
  };

  useEffect(() => {
    load();
  }, []);

  const withdraw = async (id: string) => {
    setMsg('');
    setError('');
    try {
      await portalApi.withdrawApplication(id);
      setMsg(`Application ${id} withdrawn.`);
      load();
    } catch (err) {
      setError(err instanceof PortalApiError ? err.actionHint : 'Withdraw failed');
    }
  };

  const transition = async (id: string, nextState: string, version: number) => {
    setMsg('');
    setError('');
    try {
      await portalApi.transitionApplication(id, nextState, version);
      setMsg(`Application ${id} transitioned to ${nextState}.`);
      load();
    } catch (err) {
      setError(err instanceof PortalApiError ? err.actionHint : 'Transition failed');
    }
  };

  const isStaff = user.role === PORTAL_ROLES.FACULTY_TPO || user.role === PORTAL_ROLES.PLACEMENT_ADMIN;

  return (
    <div>
      <div className="page-header" style={{ marginBottom: '1.25rem' }}>
        <h1>{isStaff ? 'Manage Applications' : 'My Applications'}</h1>
        <p className="sub">Authoritative state machine enforced by Team C System of Record.</p>
      </div>

      {msg && <div className="card" style={{ borderLeft: '4px solid var(--accent-emerald)', marginBottom: '1rem' }}>{msg}</div>}
      {error && <div className="card form-error" style={{ marginBottom: '1rem' }}>{error}</div>}

      <div className="card">
        {apps.length === 0 ? (
          <p className="muted">No applications submitted yet.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Application ID</th>
                <th>Student</th>
                <th>Drive</th>
                <th>State</th>
                <th>Version</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {apps.map((a) => {
                const nextAllowed = (PORTAL_TRANSITIONS[a.state as ApplicationState] || []).filter(
                  (s) => s !== 'WITHDRAWN' && s !== 'COMPENSATION_REQUIRED',
                );
                return (
                  <tr key={a.application_id}>
                    <td className="mono">{a.application_id}</td>
                    <td className="mono">{a.student_id}</td>
                    <td className="mono">{a.drive_id}</td>
                    <td><span className="badge badge-info">{a.state}</span></td>
                    <td className="mono">v{a.version}</td>
                    <td className="row" style={{ gap: '.4rem', flexWrap: 'wrap' }}>
                      {user.role === PORTAL_ROLES.STUDENT &&
                        (PORTAL_TRANSITIONS[a.state as ApplicationState] || []).includes('WITHDRAWN') && (
                          <button
                            className="btn btn-outline-danger btn-sm"
                            onClick={() => void withdraw(a.application_id)}
                          >
                            Withdraw
                          </button>
                        )}
                      {isStaff &&
                        nextAllowed.map((ns) => (
                          <button
                            key={ns}
                            className="btn btn-secondary btn-sm"
                            onClick={() => void transition(a.application_id, ns, a.version)}
                          >
                            → {ns}
                          </button>
                        ))}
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

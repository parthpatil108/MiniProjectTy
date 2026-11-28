// Team D (UI): Lists campus drives with criteria and an Apply button for Students.
import React, { useEffect, useState } from 'react';
import type { Drive } from '../../../shared/src/commonEnvelope';
import { PORTAL_ROLES, PortalApiError, SessionUser, portalApi } from '../portalApi';

export const DrivesView: React.FC<{ user: SessionUser }> = ({ user }) => {
  const [drives, setDrives] = useState<Drive[]>([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const load = () => {
    portalApi
      .getDrives()
      .then((res) => setDrives(res.drives))
      .catch((err) => setErrorMsg(err instanceof PortalApiError ? err.actionHint : 'Failed to load drives'));
  };

  useEffect(() => {
    load();
  }, []);

  const handleApply = async (driveId: string) => {
    if (!user.student_id) return;
    setStatusMsg('');
    setErrorMsg('');
    try {
      const res = await portalApi.submitApplication({
        student_id: user.student_id,
        drive_id: driveId,
        resume_version: 'v1',
        consent: true,
      });
      setStatusMsg(`Application ${res.application_id} submitted (${res.state}).`);
    } catch (err) {
      setErrorMsg(err instanceof PortalApiError ? err.actionHint : 'Application failed');
    }
  };

  return (
    <div>
      <div className="page-header" style={{ marginBottom: '1.25rem' }}>
        <h1>Recruitment Drives</h1>
        <p className="sub">Active and upcoming campus placement drives with eligibility criteria.</p>
      </div>

      {statusMsg && <div className="card" style={{ borderLeft: '4px solid var(--accent-emerald)', marginBottom: '1rem' }}>{statusMsg}</div>}
      {errorMsg && <div className="card form-error" style={{ marginBottom: '1rem' }}>{errorMsg}</div>}

      <div className="card">
        <table className="data-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Company &amp; Role</th>
              <th>Criteria</th>
              <th>Package</th>
              <th>Seats</th>
              <th>State</th>
              {user.role === PORTAL_ROLES.STUDENT && <th>Action</th>}
            </tr>
          </thead>
          <tbody>
            {drives.map((d) => (
              <tr key={d.drive_id}>
                <td className="mono">{d.drive_id}</td>
                <td>
                  <b>{d.company}</b>
                  <div className="small muted">{d.title}</div>
                </td>
                <td className="small">
                  CGPA ≥ {d.criteria.min_cgpa} · Backlogs ≤ {d.criteria.max_backlogs}
                  <div className="muted">{d.criteria.required_skill_tags.join(', ')}</div>
                </td>
                <td>{d.package}</td>
                <td>{d.seats}</td>
                <td>
                  <span className={`badge ${d.state === 'OPEN' ? 'badge-success' : 'badge-muted'}`}>
                    {d.state}
                  </span>
                </td>
                {user.role === PORTAL_ROLES.STUDENT && (
                  <td>
                    <button
                      className="btn btn-primary btn-sm"
                      disabled={d.state !== 'OPEN' || d.seats <= 0}
                      onClick={() => void handleApply(d.drive_id)}
                    >
                      Apply
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

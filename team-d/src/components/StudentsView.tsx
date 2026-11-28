// Team D (UI): Shows the student own academic profile (Student) or full student directory (TPO/Admin).
import React, { useEffect, useState } from 'react';
import type { StudentProfile } from '../../../shared/src/commonEnvelope';
import { PORTAL_ROLES, PortalApiError, SessionUser, portalApi } from '../portalApi';

export const StudentsView: React.FC<{ user: SessionUser }> = ({ user }) => {
  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user.role === PORTAL_ROLES.STUDENT && user.student_id) {
      portalApi
        .getStudent(user.student_id)
        .then((res) => setProfile(res.student))
        .catch((err) => setError(err instanceof PortalApiError ? err.actionHint : 'Failed to load profile'));
    } else {
      portalApi
        .getStudents()
        .then((res) => setStudents(res.students))
        .catch((err) => setError(err instanceof PortalApiError ? err.actionHint : 'Failed to load students'));
    }
  }, [user]);

  if (error) return <div className="card form-error">{error}</div>;

  if (user.role === PORTAL_ROLES.STUDENT) {
    if (!profile) return <div className="card">Loading profile…</div>;
    return (
      <div>
        <div className="page-header" style={{ marginBottom: '1.25rem' }}>
          <h1>My Academic Profile</h1>
          <p className="sub">Verified academic record maintained by Team C.</p>
        </div>
        <div className="card">
          <h3>{profile.name}</h3>
          <p className="small muted mono">{profile.student_id} · {profile.email}</p>
          <div className="kpi-grid" style={{ marginTop: '1rem' }}>
            <div className="kpi"><div className="kpi-label">Branch</div><div className="kpi-val">{profile.branch}</div></div>
            <div className="kpi"><div className="kpi-label">CGPA</div><div className="kpi-val">{profile.cgpa}</div></div>
            <div className="kpi"><div className="kpi-label">Backlogs</div><div className="kpi-val">{profile.backlogs}</div></div>
            <div className="kpi"><div className="kpi-label">Attendance</div><div className="kpi-val">{profile.attendance}%</div></div>
          </div>
          <div style={{ marginTop: '1rem' }}>
            <b>Skills:</b> {profile.skills.join(', ')}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header" style={{ marginBottom: '1.25rem' }}>
        <h1>Student Directory</h1>
        <p className="sub">Registered campus candidates indexed by CGPA and Student ID.</p>
      </div>
      <div className="card">
        <table className="data-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Name</th>
              <th>Branch</th>
              <th>CGPA</th>
              <th>Backlogs</th>
              <th>Skills</th>
            </tr>
          </thead>
          <tbody>
            {students.map((s) => (
              <tr key={s.student_id}>
                <td className="mono">{s.student_id}</td>
                <td><b>{s.name}</b></td>
                <td>{s.branch}</td>
                <td className="mono">{s.cgpa}</td>
                <td>{s.backlogs}</td>
                <td className="small">{s.skills.join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

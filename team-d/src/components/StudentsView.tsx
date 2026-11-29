// Team D (UI): Student academic profile page allowing updates to branch, CGPA, backlogs, and skills.
import React, { useEffect, useState } from 'react';
import type { StudentProfile } from '../../../shared/src/commonEnvelope';
import { ALLOWED_BRANCHES, PortalApiError, SessionUser, portalApi } from '../portalApi';

export const StudentsView: React.FC<{ user: SessionUser }> = ({ user }) => {
  const [profile, setProfile] = useState<(StudentProfile & { _version?: number }) | null>(null);
  const [branch, setBranch] = useState<string>(ALLOWED_BRANCHES[0]);
  const [cgpa, setCgpa] = useState('');
  const [backlogs, setBacklogs] = useState('0');
  const [skills, setSkills] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user.student_id) return;
    setLoading(true);
    portalApi
      .getStudent(user.student_id)
      .then((res) => {
        setProfile(res.student);
        setBranch(res.student.branch);
        setCgpa(String(res.student.cgpa));
        setBacklogs(String(res.student.backlogs));
        setSkills(res.student.skills.join(', '));
      })
      .catch((err) => setError(err instanceof PortalApiError ? err.actionHint : 'Could not load profile.'))
      .finally(() => setLoading(false));
  }, [user]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setMsg('');
    setError('');

    const cgpaNum = Number(cgpa);
    const backlogsNum = Number(backlogs);
    if (Number.isNaN(cgpaNum) || cgpaNum < 0 || cgpaNum > 10) {
      setError('CGPA must be between 0.00 and 10.00.');
      return;
    }
    if (!Number.isInteger(backlogsNum) || backlogsNum < 0) {
      setError('Active backlogs must be 0 or more.');
      return;
    }

    setSaving(true);
    try {
      const res = await portalApi.updateStudent(profile.student_id, {
        branch,
        cgpa: cgpaNum,
        backlogs: backlogsNum,
        skills: skills.split(',').map((s) => s.trim()).filter(Boolean),
        expectedVersion: profile._version,
      });
      setProfile(res.student);
      setMsg('Profile updated.');
    } catch (err) {
      setError(err instanceof PortalApiError ? err.actionHint : 'Could not save profile.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="card">Loading profile…</div>;
  if (!profile) return <div className="card form-error">{error || 'Profile not found.'}</div>;

  return (
    <div>
      <div className="page-header" style={{ marginBottom: '1.25rem' }}>
        <h1>My Profile</h1>
        <p className="sub">Review your institute details and keep your academic profile up to date.</p>
      </div>

      {msg && <div className="card" style={{ borderLeft: '4px solid var(--accent-emerald)', marginBottom: '1rem' }}>{msg}</div>}
      {error && <div className="card form-error" style={{ marginBottom: '1rem' }}>{error}</div>}

      <div className="card">
        <h3 style={{ marginBottom: '.25rem' }}>{profile.name}</h3>
        <p className="small muted" style={{ marginBottom: '1rem' }}>
          Student ID: <b>{profile.student_id}</b> · {profile.email}
        </p>

        <form onSubmit={(e) => void save(e)} noValidate>
          <div className="row" style={{ gap: '.75rem', flexWrap: 'wrap', marginBottom: '.75rem' }}>
            <div style={{ flex: 1, minWidth: 160 }}>
              <label className="form-label">Branch</label>
              <select className="form-control" value={branch} onChange={(e) => setBranch(e.target.value)}>
                {ALLOWED_BRANCHES.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>
            <div style={{ flex: 1, minWidth: 140 }}>
              <label className="form-label">CGPA</label>
              <input
                className="form-control"
                type="number"
                step="0.01"
                min="0"
                max="10"
                value={cgpa}
                onChange={(e) => setCgpa(e.target.value)}
              />
            </div>
            <div style={{ flex: 1, minWidth: 140 }}>
              <label className="form-label">Active backlogs</label>
              <input
                className="form-control"
                type="number"
                min="0"
                value={backlogs}
                onChange={(e) => setBacklogs(e.target.value)}
              />
            </div>
          </div>

          <div style={{ marginBottom: '1rem' }}>
            <label className="form-label">Skills (comma separated)</label>
            <input
              className="form-control"
              placeholder="Python, SQL, React"
              value={skills}
              onChange={(e) => setSkills(e.target.value)}
            />
          </div>

          <button className="btn btn-primary" type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </form>
      </div>
    </div>
  );
};

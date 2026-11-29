// Team D (UI): Student academic profile page allowing updates to branch, CGPA, backlogs, attendance, skills, project score, and resume label.
import React, { useEffect, useState } from 'react';
import type { StudentProfile } from '../../../shared/src/commonEnvelope';
import { SKILL_CATALOG, type CanonicalSkill } from '../../../shared/src/skillCatalog';
import { ALLOWED_BRANCHES, PortalApiError, SessionUser, portalApi } from '../portalApi';

export const StudentsView: React.FC<{ user: SessionUser }> = ({ user }) => {
  const [profile, setProfile] = useState<(StudentProfile & { _version?: number }) | null>(null);
  const [catalog, setCatalog] = useState<readonly CanonicalSkill[]>(SKILL_CATALOG);
  const [branch, setBranch] = useState<string>(ALLOWED_BRANCHES[0]);
  const [cgpa, setCgpa] = useState('');
  const [backlogs, setBacklogs] = useState('0');
  const [attendance, setAttendance] = useState('85');
  const [projectScore, setProjectScore] = useState('75');
  const [resumeVersion, setResumeVersion] = useState('v1.0');
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = () => {
    if (!user.student_id) return;
    setLoading(true);
    setError('');
    Promise.all([
      portalApi.getStudent(user.student_id),
      portalApi.getSkills().catch(() => SKILL_CATALOG),
    ])
      .then(([{ student }, skillsCatalog]) => {
        setCatalog(skillsCatalog);
        setProfile(student);
        setBranch(student.branch);
        setCgpa(String(student.cgpa));
        setBacklogs(String(student.backlogs));
        setAttendance(String(student.attendance_percent ?? student.attendance ?? 85));
        setProjectScore(String(student.project_score ?? 75));
        setResumeVersion(String(student.resume_version ?? 'v1.0'));
        setSelectedSkills(student.skills || []);
      })
      .catch((err) => setError(err instanceof PortalApiError ? err.actionHint : 'Could not load profile.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [user.student_id]);

  const toggleSkill = (id: string) => {
    setSelectedSkills((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user.student_id || !profile) return;
    setMsg('');
    setError('');
    const numCgpa = Number(cgpa);
    if (Number.isNaN(numCgpa) || numCgpa < 0 || numCgpa > 10) {
      setError('CGPA must be between 0.00 and 10.00.');
      return;
    }
    const numBacklogs = Number(backlogs);
    if (!Number.isInteger(numBacklogs) || numBacklogs < 0) {
      setError('Active backlogs must be 0 or more.');
      return;
    }
    const numAtt = Number(attendance);
    if (Number.isNaN(numAtt) || numAtt < 0 || numAtt > 100) {
      setError('Attendance must be between 0 and 100%.');
      return;
    }
    const numProj = Number(projectScore);
    if (Number.isNaN(numProj) || numProj < 0 || numProj > 100) {
      setError('Project score must be between 0 and 100.');
      return;
    }
    setSaving(true);
    try {
      const { student } = await portalApi.updateStudent(user.student_id, {
        branch,
        cgpa: numCgpa,
        backlogs: numBacklogs,
        attendance_percent: numAtt,
        project_score: numProj,
        resume_version: resumeVersion.trim() || 'v1.0',
        skills: selectedSkills,
        expectedVersion: profile._version,
      });
      setProfile(student);
      setMsg('Profile updated. Drive eligibility has been recalculated.');
    } catch (err) {
      if (err instanceof PortalApiError && err.code === 'VERSION_MISMATCH') {
        setError('Your profile was updated elsewhere. Click Reload to get the latest version.');
      } else {
        setError(err instanceof PortalApiError ? err.actionHint : 'Could not update profile.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>My Profile</h1>
          <p className="sub">Keep your academic record, skills, and resume label up to date.</p>
        </div>
        {error && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
            Reload
          </button>
        )}
      </div>

      {msg && (
        <div className="alert-banner ok" role="status" style={{ marginBottom: '1rem' }}>
          {msg}
        </div>
      )}
      {error && (
        <div className="alert-banner err" role="alert" style={{ marginBottom: '1rem' }}>
          {error}
        </div>
      )}

      {loading || !profile ? (
        <div className="card">
          <div className="card-body">Loading profile…</div>
        </div>
      ) : (
        <div className="card" style={{ maxWidth: 720 }}>
          <div className="card-body">
            <div className="row between" style={{ marginBottom: '1.25rem', flexWrap: 'wrap', gap: '.5rem' }}>
              <div>
                <h2 style={{ margin: 0 }}>{profile.name}</h2>
                <div className="sub">
                  Student ID: <b>{profile.student_id}</b> · {profile.email}
                </div>
              </div>
              <span className={`badge ${profile.academic_verified ? 'badge-ok' : 'badge-warn'}`}>
                {profile.academic_verified ? 'Academic record verified' : 'Pending verification'}
              </span>
            </div>

            <form onSubmit={(e) => void save(e)}>
              <div className="form-grid">
                <div className="form-group">
                  <label htmlFor="prof-branch" className="form-label">Branch</label>
                  <select
                    id="prof-branch"
                    className="form-control"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                  >
                    {ALLOWED_BRANCHES.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label htmlFor="prof-cgpa" className="form-label">CGPA</label>
                  <input
                    id="prof-cgpa"
                    className="form-control"
                    type="number"
                    step="0.01"
                    min="0"
                    max="10"
                    value={cgpa}
                    onChange={(e) => setCgpa(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="prof-backlogs" className="form-label">Active backlogs</label>
                  <input
                    id="prof-backlogs"
                    className="form-control"
                    type="number"
                    min="0"
                    value={backlogs}
                    onChange={(e) => setBacklogs(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="prof-attendance" className="form-label">Attendance (%)</label>
                  <input
                    id="prof-attendance"
                    className="form-control"
                    type="number"
                    min="0"
                    max="100"
                    value={attendance}
                    onChange={(e) => setAttendance(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="prof-project-score" className="form-label">Project score (0–100)</label>
                  <input
                    id="prof-project-score"
                    className="form-control"
                    type="number"
                    min="0"
                    max="100"
                    value={projectScore}
                    onChange={(e) => setProjectScore(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="prof-resume" className="form-label">Resume version label</label>
                  <input
                    id="prof-resume"
                    className="form-control"
                    value={resumeVersion}
                    onChange={(e) => setResumeVersion(e.target.value)}
                    placeholder="e.g. v2.1"
                    required
                  />
                </div>
              </div>

              <div className="form-group" style={{ marginTop: '.75rem' }}>
                <span className="form-label">Skills ({selectedSkills.length} selected)</span>
                <div className="skill-chips">
                  {catalog.map((sk) => {
                    const active = selectedSkills.includes(sk.id);
                    return (
                      <button
                        key={sk.id}
                        type="button"
                        className={`skill-chip ${active ? 'selected' : ''}`}
                        aria-pressed={active}
                        onClick={() => toggleSkill(sk.id)}
                      >
                        {sk.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="row" style={{ marginTop: '1rem', justifyContent: 'flex-end' }}>
                <button id="prof-save" type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving…' : 'Save changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};

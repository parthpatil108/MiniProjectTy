// Team D (UI): Student account creation page with live student ID preview, skill chips, and aligned validation.
import React, { useEffect, useRef, useState } from 'react';
import { SKILL_CATALOG, type CanonicalSkill } from '../../../shared/src/skillCatalog';
import { ALLOWED_BRANCHES, PortalApiError, SessionUser, portalApi } from '../portalApi';
import { EyeIcon, EyeOffIcon } from './Icons';

const EMAIL_RE = /^[0-9]{7}@ritindia\.edu$/;

export const RegisterView: React.FC<{
  onSuccess: (user: SessionUser) => void;
  onGoLogin: () => void;
}> = ({ onSuccess, onGoLogin }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [branch, setBranch] = useState<string>(ALLOWED_BRANCHES[0]);
  const [cgpa, setCgpa] = useState('');
  const [backlogs, setBacklogs] = useState('0');
  const [attendance, setAttendance] = useState('85');
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [catalog, setCatalog] = useState<readonly CanonicalSkill[]>(SKILL_CATALOG);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const pwRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    portalApi.getSkills().then((s) => setCatalog(s)).catch(() => {});
  }, []);

  const trimmedEmail = email.trim().toLowerCase();
  const derivedId = EMAIL_RE.test(trimmedEmail) ? trimmedEmail.slice(0, 7) : null;

  const toggleSkill = (id: string) => {
    setError('');
    setSelectedSkills((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleFieldPw = (
    ref: React.RefObject<HTMLInputElement | null>,
    setter: React.Dispatch<React.SetStateAction<boolean>>,
  ) => {
    const start = ref.current?.selectionStart ?? null;
    const end = ref.current?.selectionEnd ?? null;
    setter((v) => !v);
    requestAnimationFrame(() => {
      if (ref.current) {
        ref.current.focus();
        if (start !== null && end !== null) ref.current.setSelectionRange(start, end);
      }
    });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const tName = name.trim();
    if (tName.length < 2 || tName.length > 80) {
      setError('Full name must be between 2 and 80 characters.');
      return;
    }
    if (!EMAIL_RE.test(trimmedEmail)) {
      setError('Use your college email, e.g. 2403036@ritindia.edu');
      return;
    }
    if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
      setError('Password must be at least 8 characters with at least one letter and one number.');
      return;
    }
    if (password !== confirmPw) {
      setError('Passwords do not match.');
      return;
    }
    const numCgpa = Number(cgpa);
    if (cgpa === '' || Number.isNaN(numCgpa) || numCgpa < 0 || numCgpa > 10) {
      setError('CGPA must be between 0.00 and 10.00.');
      return;
    }
    const numBacklogs = Number(backlogs);
    if (!Number.isInteger(numBacklogs) || numBacklogs < 0) {
      setError('Active backlogs must be 0 or more.');
      return;
    }
    const numAtt = Number(attendance);
    if (attendance === '' || Number.isNaN(numAtt) || numAtt < 0 || numAtt > 100) {
      setError('Attendance must be between 0 and 100%.');
      return;
    }

    setLoading(true);
    try {
      const user = await portalApi.register({
        name: tName,
        email: trimmedEmail,
        password,
        branch,
        cgpa: numCgpa,
        backlogs: numBacklogs,
        attendance_percent: numAtt,
        skills: selectedSkills,
      });
      onSuccess(user);
    } catch (err) {
      setError(err instanceof PortalApiError ? err.actionHint : 'Could not create account.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-wrap">
      <section className="auth-hero" aria-label="About the portal">
        <div className="row" style={{ gap: '1rem', alignItems: 'center' }}>
          <div
            className="brand-logo-img"
            style={{ width: 64, height: 64, background: '#ffffff', padding: 4, borderRadius: 8 }}
          >
            <img
              src="/assets/logo.svg"
              alt="Rule-Based Placement Eligibility and Performance Analytics"
              title="Rule-Based Placement Eligibility and Performance Analytics"
            />
          </div>
          <div>
            <b style={{ fontSize: '1.15rem', display: 'block', letterSpacing: '-0.01em' }}>
              Rajarambapu Institute of Technology
            </b>
            <div
              style={{
                fontSize: '.74rem',
                color: '#fde047',
                letterSpacing: '.08em',
                fontWeight: 700,
                textTransform: 'uppercase',
              }}
            >
              Training &amp; Placement Cell · Autonomous Institute
            </div>
            <div style={{ fontSize: '.68rem', color: '#cbd5e1' }}>
              NAAC &apos;A&apos; Grade · Approved by AICTE, New Delhi
            </div>
          </div>
        </div>
        <div className="hero-divider-bar" />
        <h1>Rule-Based Placement Eligibility and Performance Analytics</h1>
      </section>

      <div className="auth-panel">
        <div className="auth-card auth-card-unified">
          <div className="auth-card-header" style={{ textAlign: 'center' }}>
            <h2>Create account</h2>
            <p className="sub" style={{ marginBottom: '1.1rem' }}>
              Register with your institute email to browse and apply for campus drives.
            </p>
          </div>
          {error && (
            <div id="register-error" className="auth-alert" role="alert">
              {error}
            </div>
          )}
          <form id="register-form" noValidate onSubmit={(e) => void submit(e)}>
            <div className="form-group">
              <label htmlFor="reg-name" className="form-label">Full name</label>
              <input
                id="reg-name"
                className="form-control"
                value={name}
                onChange={(e) => { setName(e.target.value); setError(''); }}
                placeholder="e.g. Aditya Joshi"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="reg-email" className="form-label">Institute Email</label>
              <input
                id="reg-email"
                className="form-control"
                type="email"
                value={email}
                onChange={(e) => { setEmail(e.target.value); setError(''); }}
                placeholder="2403036@ritindia.edu"
                required
              />
              {derivedId && (
                <div className="sub" style={{ marginTop: '.25rem' }}>
                  Your student ID: <b>{derivedId}</b>
                </div>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="reg-password" className="form-label">Password</label>
              <div className="pw-wrap">
                <input
                  ref={pwRef}
                  id="reg-password"
                  className="form-control"
                  type={showPw ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); setError(''); }}
                  required
                />
                <button
                  type="button"
                  className="pw-toggle"
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  aria-pressed={showPw}
                  onClick={() => toggleFieldPw(pwRef, setShowPw)}
                >
                  {showPw ? <EyeOffIcon /> : <EyeIcon />}
                </button>
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="reg-confirm" className="form-label">Confirm password</label>
              <div className="pw-wrap">
                <input
                  ref={confirmRef}
                  id="reg-confirm"
                  className="form-control"
                  type={showConfirmPw ? 'text' : 'password'}
                  value={confirmPw}
                  onChange={(e) => { setConfirmPw(e.target.value); setError(''); }}
                  required
                />
                <button
                  type="button"
                  className="pw-toggle"
                  aria-label={showConfirmPw ? 'Hide password' : 'Show password'}
                  aria-pressed={showConfirmPw}
                  onClick={() => toggleFieldPw(confirmRef, setShowConfirmPw)}
                >
                  {showConfirmPw ? <EyeOffIcon /> : <EyeIcon />}
                </button>
              </div>
            </div>

            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="reg-branch" className="form-label">Branch</label>
                <select
                  id="reg-branch"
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
                <label htmlFor="reg-cgpa" className="form-label">CGPA</label>
                <input
                  id="reg-cgpa"
                  className="form-control"
                  type="number"
                  step="0.01"
                  min="0"
                  max="10"
                  value={cgpa}
                  onChange={(e) => { setCgpa(e.target.value); setError(''); }}
                  placeholder="8.50"
                  required
                />
              </div>
            </div>

            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="reg-backlogs" className="form-label">Active backlogs</label>
                <input
                  id="reg-backlogs"
                  className="form-control"
                  type="number"
                  min="0"
                  value={backlogs}
                  onChange={(e) => { setBacklogs(e.target.value); setError(''); }}
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor="reg-attendance" className="form-label">Attendance (%)</label>
                <input
                  id="reg-attendance"
                  className="form-control"
                  type="number"
                  min="0"
                  max="100"
                  value={attendance}
                  onChange={(e) => { setAttendance(e.target.value); setError(''); }}
                  required
                />
              </div>
            </div>

            <div className="form-group">
              <span className="form-label">Skills ({selectedSkills.length} selected)</span>
              <div className="skill-chips" style={{ maxHeight: 130, overflowY: 'auto', padding: '0.25rem 0' }}>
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

            <button
              id="reg-submit"
              className="btn btn-primary"
              style={{ marginTop: '.25rem' }}
              type="submit"
              disabled={loading}
            >
              {loading ? 'Creating account…' : 'Create account'}
            </button>
          </form>

          <p className="sub" style={{ textAlign: 'center', marginTop: '1rem', marginBottom: 0 }}>
            Already have an account?{' '}
            <a
              className="link"
              href="#/login"
              onClick={(e) => {
                e.preventDefault();
                onGoLogin();
              }}
            >
              Sign in
            </a>
          </p>
        </div>
      </div>
    </div>
  );
};

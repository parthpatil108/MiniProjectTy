// Team D (UI): Student account creation page with live student ID preview and inline validation.
import React, { useState } from 'react';
import { ALLOWED_BRANCHES, PortalApiError, SessionUser, portalApi } from '../portalApi';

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
  const [branch, setBranch] = useState<string>(ALLOWED_BRANCHES[0]);
  const [cgpa, setCgpa] = useState('');
  const [backlogs, setBacklogs] = useState('0');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const trimmedEmail = email.trim().toLowerCase();
  const derivedId = EMAIL_RE.test(trimmedEmail) ? trimmedEmail.slice(0, 7) : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const tName = name.trim();
    if (tName.length < 2 || tName.length > 80) {
      setError('Full name must be between 2 and 80 characters.');
      return;
    }
    if (!EMAIL_RE.test(trimmedEmail)) {
      setError('Enter a valid 7-digit institute email (e.g. 2403036@ritindia.edu).');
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

    setLoading(true);
    try {
      const user = await portalApi.register({
        name: tName,
        email: trimmedEmail,
        password,
        branch,
        cgpa: numCgpa,
        backlogs: numBacklogs,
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
            <img src="/assets/logo.svg" alt="Rajarambapu Institute of Technology" />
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
        <h1>Student Account Registration</h1>
      </section>

      <div className="auth-panel">
        <div className="auth-card" style={{ maxWidth: 540 }}>
          <div className="auth-card-header">
            <h2>Create account</h2>
            <p className="sub" style={{ marginBottom: '1rem' }}>
              Register with your institute email to browse and apply for campus drives.
            </p>
          </div>
          <form id="register-form" noValidate onSubmit={(e) => void submit(e)}>
            <div className="form-group" style={{ marginBottom: '.75rem' }}>
              <label htmlFor="reg-name" className="form-label">Full name</label>
              <input
                id="reg-name"
                className="form-control"
                placeholder="e.g. Aditya Joshi"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="form-group" style={{ marginBottom: '.75rem' }}>
              <label htmlFor="reg-email" className="form-label">Institute Email</label>
              <input
                id="reg-email"
                className="form-control"
                type="email"
                placeholder="2403036@ritindia.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              {derivedId && (
                <div className="small muted" style={{ marginTop: '.25rem' }}>
                  Your student ID: <b>{derivedId}</b>
                </div>
              )}
            </div>

            <div className="row" style={{ gap: '.75rem', marginBottom: '.75rem' }}>
              <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                <label htmlFor="reg-password" className="form-label">Password</label>
                <input
                  id="reg-password"
                  className="form-control"
                  type={showPw ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
              <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                <label htmlFor="reg-confirm" className="form-label">Confirm password</label>
                <div className="row" style={{ gap: '.35rem' }}>
                  <input
                    id="reg-confirm"
                    className="form-control"
                    type={showPw ? 'text' : 'password'}
                    value={confirmPw}
                    onChange={(e) => setConfirmPw(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setShowPw((v) => !v)}
                  >
                    {showPw ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>
            </div>

            <div className="row" style={{ gap: '.75rem', marginBottom: '.75rem' }}>
              <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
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
              <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                <label htmlFor="reg-cgpa" className="form-label">CGPA</label>
                <input
                  id="reg-cgpa"
                  className="form-control"
                  type="number"
                  step="0.01"
                  min="0"
                  max="10"
                  placeholder="8.50"
                  value={cgpa}
                  onChange={(e) => setCgpa(e.target.value)}
                  required
                />
              </div>
              <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                <label htmlFor="reg-backlogs" className="form-label">Active backlogs</label>
                <input
                  id="reg-backlogs"
                  className="form-control"
                  type="number"
                  min="0"
                  value={backlogs}
                  onChange={(e) => setBacklogs(e.target.value)}
                  required
                />
              </div>
            </div>

            <div id="register-error" className="form-error" role="alert" style={{ minHeight: '1.2rem' }}>
              {error}
            </div>
            <button
              id="register-submit"
              className="btn btn-primary"
              style={{ width: '100%', marginTop: '.5rem' }}
              type="submit"
              disabled={loading}
            >
              {loading ? 'Creating account…' : 'Create account'}
            </button>
          </form>

          <p className="sub" style={{ textAlign: 'center', marginTop: '1rem' }}>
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

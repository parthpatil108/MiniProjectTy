// Team D (UI): Sign-in page with email/password form and quick demo account buttons.
import React, { useState } from 'react';
import { PortalApiError, SessionUser, portalApi } from '../portalApi';

const DEMO_ACCOUNTS = [
  { label: 'Student — Aditya Joshi (STU001 · CSE)', email: 'aditya.joshi@campus.edu', pw: 'student-demo-pass' },
  { label: 'Student — Sneha Nair (STU002 · CSE)', email: 'sneha.nair@campus.edu', pw: 'student-demo-pass' },
  { label: 'Faculty TPO — Dr. Meera Kulkarni', email: 'tpo@campus.edu', pw: 'tpo-demo-pass' },
  { label: 'Placement Admin — Vikram Deshpande', email: 'admin@campus.edu', pw: 'admin-demo-pass' },
];

export const LoginView: React.FC<{ onSuccess: (user: SessionUser) => void }> = ({ onSuccess }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (eEmail: string, ePw: string) => {
    setError('');
    if (!eEmail.trim() || !ePw) {
      setError('Enter your e-mail and password.');
      return;
    }
    setLoading(true);
    try {
      const user = await portalApi.login(eEmail.trim(), ePw);
      onSuccess(user);
    } catch (err) {
      setError(err instanceof PortalApiError ? err.actionHint : 'Sign in failed.');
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
            <img src="/assets/logo.svg" alt="Placement Platform logo" />
          </div>
          <div>
            <b style={{ fontSize: '1.15rem', display: 'block', letterSpacing: '-0.01em' }}>
              Placement Platform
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
              Campus Placement Cell · Eligibility &amp; Analytics
            </div>
            <div style={{ fontSize: '.68rem', color: '#cbd5e1' }}>
              4-Service Integrated Architecture
            </div>
          </div>
        </div>
        <div className="hero-divider-bar" />
        <h1>Rule-Based Placement Eligibility and Performance Analytics Platform</h1>
      </section>

      <div className="auth-panel">
        <div className="auth-card">
          <div className="auth-card-header">
            <h2>Campus Sign In &amp; Drive Access</h2>
            <p className="sub" style={{ marginBottom: '1.25rem' }}>
              Enter your campus credentials to access recruitment drives, eligibility checks, and analytics.
            </p>
          </div>
          <form
            id="login-form"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void submit(email, password);
            }}
          >
            <div className="form-group" style={{ marginBottom: '.9rem' }}>
              <label htmlFor="login-email" className="form-label">
                Campus E-mail
              </label>
              <input
                id="login-email"
                className="form-control"
                type="email"
                autoComplete="username"
                placeholder="aditya.joshi@campus.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="form-group" style={{ marginBottom: '.4rem' }}>
              <label htmlFor="login-password" className="form-label">
                Password
              </label>
              <input
                id="login-password"
                className="form-control"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <div id="login-error" className="form-error" role="alert" style={{ minHeight: '1.2rem' }}>
              {error}
            </div>
            <button
              id="login-submit"
              className="btn btn-primary"
              style={{ width: '100%', marginTop: '.5rem' }}
              type="submit"
              disabled={loading}
            >
              {loading ? 'Signing in…' : 'Sign In to Placement Platform'}
            </button>
          </form>

          <hr className="divider" />
          <details>
            <summary className="small muted" style={{ cursor: 'pointer', fontWeight: 600 }}>
              Demo Accounts (Quick Evaluation)
            </summary>
            <div className="demo-list">
              {DEMO_ACCOUNTS.map((d) => (
                <button
                  key={d.email}
                  type="button"
                  className="demo-btn"
                  onClick={() => {
                    setEmail(d.email);
                    setPassword(d.pw);
                    void submit(d.email, d.pw);
                  }}
                >
                  <span>{d.label}</span>
                  <span className="muted mono">{d.email}</span>
                </button>
              ))}
            </div>
          </details>
        </div>
      </div>
    </div>
  );
};

// Team D (UI): Sign-in page with email/password form and link to student registration.
import React, { useState } from 'react';
import { PortalApiError, SessionUser, portalApi } from '../portalApi';

export const LoginView: React.FC<{
  notice?: string;
  onSuccess: (user: SessionUser) => void;
  onGoRegister: () => void;
}> = ({ notice, onSuccess, onGoRegister }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Enter your institute email and password.');
      return;
    }
    setLoading(true);
    try {
      const user = await portalApi.login(email.trim(), password);
      onSuccess(user);
    } catch (err) {
      setError(err instanceof PortalApiError ? err.actionHint : 'Invalid email or password.');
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
        <h1>Campus Placement &amp; Recruitment Portal</h1>
      </section>

      <div className="auth-panel">
        <div className="auth-card">
          <div className="auth-card-header">
            <h2>Sign In</h2>
            <p className="sub" style={{ marginBottom: '1.25rem' }}>
              Enter your institute credentials to view placement drives and applications.
            </p>
          </div>
          {notice && (
            <div className="form-error" role="status" style={{ marginBottom: '.75rem' }}>
              {notice}
            </div>
          )}
          <form id="login-form" noValidate onSubmit={(e) => void submit(e)}>
            <div className="form-group" style={{ marginBottom: '.9rem' }}>
              <label htmlFor="login-email" className="form-label">
                Institute Email
              </label>
              <input
                id="login-email"
                className="form-control"
                type="email"
                autoComplete="username"
                placeholder="2403036@ritindia.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="form-group" style={{ marginBottom: '.4rem' }}>
              <label htmlFor="login-password" className="form-label">
                Password
              </label>
              <div className="row" style={{ gap: '.4rem' }}>
                <input
                  id="login-password"
                  className="form-control"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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
              {loading ? 'Signing in…' : 'Sign In'}
            </button>
          </form>

          <p className="sub" style={{ textAlign: 'center', marginTop: '1rem' }}>
            New student?{' '}
            <a
              className="link"
              href="#/register"
              onClick={(e) => {
                e.preventDefault();
                onGoRegister();
              }}
            >
              Create account
            </a>
          </p>
        </div>
      </div>
    </div>
  );
};

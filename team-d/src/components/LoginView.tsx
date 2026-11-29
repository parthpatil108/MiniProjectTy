// Team D (UI): Sign-in page with aligned form, eye password toggle, and clear inline validation.
import React, { useRef, useState } from 'react';
import { PortalApiError, SessionUser, portalApi } from '../portalApi';
import { EyeIcon, EyeOffIcon } from './Icons';

const COLLEGE_EMAIL_RE = /^([0-9]{7}|tpo|admin)@ritindia\.edu$/;

export const LoginView: React.FC<{
  notice?: string;
  onSuccess: (user: SessionUser) => void;
  onGoRegister: () => void;
}> = ({ notice, onSuccess, onGoRegister }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const pwRef = useRef<HTMLInputElement>(null);

  const togglePw = () => {
    const input = pwRef.current;
    const start = input?.selectionStart ?? null;
    const end = input?.selectionEnd ?? null;
    setShowPw((v) => !v);
    requestAnimationFrame(() => {
      if (pwRef.current) {
        pwRef.current.focus();
        if (start !== null && end !== null) {
          pwRef.current.setSelectionRange(start, end);
        }
      }
    });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmed = email.trim().toLowerCase();
    const errs: { email?: string; password?: string } = {};
    if (!trimmed) {
      errs.email = 'Enter your email address';
    } else if (!COLLEGE_EMAIL_RE.test(trimmed)) {
      errs.email = 'Use your college email, e.g. 2403036@ritindia.edu';
    }
    if (!password) {
      errs.password = 'Enter your password';
    }
    if (errs.email || errs.password) {
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    setLoading(true);
    try {
      const user = await portalApi.login(trimmed, password);
      onSuccess(user);
    } catch (err) {
      setError(
        err instanceof PortalApiError
          ? err.actionHint
          : 'Incorrect email or password. Please check your details and try again.',
      );
      setPassword('');
      requestAnimationFrame(() => pwRef.current?.focus());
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
            <h2>Sign In</h2>
            <p className="sub" style={{ marginBottom: '1.25rem' }}>
              Enter your institute credentials to view placement drives and applications.
            </p>
          </div>
          {notice && (
            <div className="auth-alert" role="status">
              {notice}
            </div>
          )}
          {error && (
            <div id="login-error" className="auth-alert" role="alert">
              {error}
            </div>
          )}
          <form id="login-form" noValidate onSubmit={(e) => void submit(e)}>
            <div className="form-group">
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
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError('');
                  if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                }}
                aria-invalid={Boolean(fieldErrors.email)}
                required
              />
              {fieldErrors.email && <div className="form-error">{fieldErrors.email}</div>}
            </div>
            <div className="form-group">
              <label htmlFor="login-password" className="form-label">
                Password
              </label>
              <div className="pw-wrap">
                <input
                  ref={pwRef}
                  id="login-password"
                  className="form-control"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError('');
                    if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
                  }}
                  aria-invalid={Boolean(fieldErrors.password)}
                  required
                />
                <button
                  type="button"
                  className="pw-toggle"
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  aria-pressed={showPw}
                  onClick={togglePw}
                >
                  {showPw ? <EyeOffIcon /> : <EyeIcon />}
                </button>
              </div>
              {fieldErrors.password && <div className="form-error">{fieldErrors.password}</div>}
            </div>
            <button
              id="login-submit"
              className="btn btn-primary"
              style={{ marginTop: '.5rem' }}
              type="submit"
              disabled={loading}
            >
              {loading ? 'Signing in…' : 'Sign In'}
            </button>
          </form>

          <p className="sub" style={{ textAlign: 'center', marginTop: '1rem', marginBottom: 0 }}>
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

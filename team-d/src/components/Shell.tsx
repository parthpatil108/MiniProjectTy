// Team D (UI): Shared page shell with role-based navigation, live connection status, notification bell, and settings.
import React, { useEffect, useState } from 'react';
import type { UserRole } from '../../../shared/src/commonEnvelope';
import { PORTAL_ROLES, SessionUser } from '../portalApi';
import { BellIcon } from './Icons';

interface NavItem {
  path: string;
  label: string;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

function getNavForRole(role: UserRole): NavGroup[] {
  if (role === PORTAL_ROLES.STUDENT) {
    return [
      {
        title: 'My Placement',
        items: [
          { path: '/dashboard', label: 'Dashboard' },
          { path: '/drives', label: 'Drives' },
          { path: '/applications', label: 'My Applications' },
          { path: '/notifications', label: 'Notifications' },
          { path: '/profile', label: 'Profile' },
        ],
      },
    ];
  }
  if (role === PORTAL_ROLES.FACULTY_TPO) {
    return [
      {
        title: 'Placement Cell',
        items: [
          { path: '/dashboard', label: 'Dashboard' },
          { path: '/drives', label: 'Drives' },
          { path: '/rankings', label: 'Applicants & Rankings' },
          { path: '/schedule', label: 'Interview Schedule' },
          { path: '/reports', label: 'Reports' },
          { path: '/audit', label: 'Activity' },
        ],
      },
    ];
  }
  return [
    {
      title: 'Placement Operations',
      items: [
        { path: '/dashboard', label: 'Dashboard' },
        { path: '/drives', label: 'Drives' },
        { path: '/rankings', label: 'Applicants & Rankings' },
        { path: '/schedule', label: 'Interview Schedule' },
        { path: '/reports', label: 'Reports' },
        { path: '/audit', label: 'Activity' },
      ],
    },
    {
      title: 'Administration',
      items: [
        { path: '/insights', label: 'Engine Insights' },
        { path: '/users', label: 'Users' },
      ],
    },
  ];
}

export function roleDisplayLabel(role: UserRole): string {
  if (role === PORTAL_ROLES.FACULTY_TPO) return 'Faculty / TPO';
  if (role === PORTAL_ROLES.PLACEMENT_ADMIN) return 'Placement Admin';
  return 'Student';
}

export const Shell: React.FC<{
  user: SessionUser;
  route: string;
  unreadCount?: number;
  liveStatus?: 'live' | 'reconnecting' | 'offline';
  lastUpdated?: string;
  notice?: string;
  onDismissNotice?: () => void;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  children: React.ReactNode;
}> = ({
  user,
  route,
  unreadCount = 0,
  liveStatus = 'live',
  lastUpdated,
  notice,
  onDismissNotice,
  onNavigate,
  onLogout,
  children,
}) => {
  const [navOpen, setNavOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const groups = getNavForRole(user.role);

  useEffect(() => {
    document.body.classList.toggle('nav-open', navOpen);
    return () => document.body.classList.remove('nav-open');
  }, [navOpen]);

  const liveText =
    liveStatus === 'live'
      ? 'Live'
      : liveStatus === 'reconnecting'
        ? 'Reconnecting…'
        : 'Not live – data may be out of date';

  const liveColor =
    liveStatus === 'live'
      ? 'var(--accent-emerald)'
      : liveStatus === 'reconnecting'
        ? 'var(--accent-amber)'
        : 'var(--accent-rose)';

  return (
    <div id="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      <header id="header-container" role="banner">
        <div className="topbar">
          <div className="topbar-left">
            <button
              className="menu-btn"
              aria-label="Toggle navigation"
              aria-expanded={navOpen}
              onClick={() => setNavOpen((v) => !v)}
            >
              &#9776;
            </button>
            <a
              href="#/dashboard"
              className="header-brand"
              style={{ textDecoration: 'none' }}
              title="Rule-Based Placement Eligibility and Performance Analytics"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/dashboard');
              }}
            >
              <div className="brand-logo-img">
                <img
                  src="/assets/logo.svg"
                  alt="Rule-Based Placement Eligibility and Performance Analytics"
                  title="Rule-Based Placement Eligibility and Performance Analytics"
                />
              </div>
              <div className="brand-titles">
                <span className="brand-institution">Rajarambapu Institute of Technology</span>
                <span className="brand-name" title="Rule-Based Placement Eligibility and Performance Analytics">
                  Rule-Based Placement Eligibility and Performance Analytics
                </span>
                <span className="brand-sub">Training &amp; Placement Cell · Autonomous Institute</span>
              </div>
            </a>
          </div>

          <div className="topbar-right">
            <div
              className="live-pill"
              aria-live="polite"
              title={lastUpdated ? `Last updated ${lastUpdated}` : liveText}
            >
              <span
                className="dot"
                style={{ backgroundColor: liveColor, width: 8, height: 8, borderRadius: '50%', display: 'inline-block' }}
              />
              <span className="txt">
                {liveText}
                {lastUpdated ? ` · ${lastUpdated}` : ''}
              </span>
            </div>

            {user.role === PORTAL_ROLES.STUDENT && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
                onClick={() => onNavigate('/notifications')}
                style={{ position: 'relative' }}
              >
                <BellIcon size={18} />
                {unreadCount > 0 && (
                  <span
                    className="badge badge-info"
                    style={{ marginLeft: '0.25rem', fontSize: '0.7rem' }}
                  >
                    {unreadCount}
                  </span>
                )}
              </button>
            )}

            <div className="user-menu">
              <button
                className="user-chip"
                aria-haspopup="true"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}
              >
                <span className="avatar">{user.name.charAt(0).toUpperCase()}</span>
                <span className="who">
                  <b>{user.name}</b>
                  <span>{roleDisplayLabel(user.role)}</span>
                </span>
              </button>
              {menuOpen && (
                <div className="dropdown open" role="menu">
                  <button
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onNavigate('/settings');
                    }}
                  >
                    Settings
                  </button>
                  <button
                    role="menuitem"
                    style={{ color: '#b91c1c' }}
                    onClick={() => {
                      setMenuOpen(false);
                      onLogout();
                    }}
                  >
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <div id="app-body">
        <aside id="sidebar-container" aria-label="Primary navigation">
          <nav aria-label="Primary navigation">
            {groups.map((g) => (
              <div className="side-section" key={g.title}>
                <div className="side-title">{g.title}</div>
                {g.items.map((item) => (
                  <a
                    key={item.path}
                    href={`#${item.path}`}
                    className={`side-link ${route === item.path ? 'active' : ''}`}
                    onClick={(e) => {
                      e.preventDefault();
                      setNavOpen(false);
                      onNavigate(item.path);
                    }}
                  >
                    <span>{item.label}</span>
                  </a>
                ))}
              </div>
            ))}
          </nav>
          <div className="side-footer">
            <div className="side-credit-card">
              <div className="side-credit-tag">
                <span className="credit-star">★</span> RIT PLACEMENT CELL
              </div>
              <div className="side-credit-body">
                <b>Rule-Based Placement Eligibility and Performance Analytics</b>
              </div>
              <div className="side-credit-meta">Rajarambapu Institute of Technology</div>
            </div>
          </div>
        </aside>

        {navOpen && (
          <div id="nav-backdrop" className="nav-backdrop" onClick={() => setNavOpen(false)} />
        )}

        <main id="main-content" tabIndex={-1}>
          {notice && (
            <div className="alert-banner warn" role="status" style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>{notice}</span>
              {onDismissNotice && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={onDismissNotice}>
                  Dismiss
                </button>
              )}
            </div>
          )}
          {children}
        </main>

        <footer id="footer">
          <div className="footer-slim">
            <span>Rajarambapu Institute of Technology</span>
          </div>
        </footer>
      </div>
    </div>
  );
};

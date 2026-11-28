// Team D (UI): Shared page shell with top bar, role-based sidebar drawer, live status pill, and footer.
import React, { useEffect, useState } from 'react';
import type { UserRole } from '../../../shared/src/commonEnvelope';
import { PORTAL_ROLES, SessionUser } from '../portalApi';

interface NavItem {
  path: string;
  label: string;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

function navForRole(role: UserRole): NavGroup[] {
  if (role === PORTAL_ROLES.PLACEMENT_ADMIN) {
    return [
      {
        title: 'Administration',
        items: [
          { path: '/dashboard', label: 'Dashboard' },
          { path: '/drives', label: 'Drives' },
          { path: '/students', label: 'Students' },
          { path: '/applications', label: 'Applications' },
        ],
      },
      {
        title: 'Insights',
        items: [
          { path: '/rankings', label: 'Rankings' },
          { path: '/analytics', label: 'Analytics' },
        ],
      },
      {
        title: 'Assurance',
        items: [
          { path: '/audit', label: 'Audit Logs' },
          { path: '/system', label: 'System & Recovery' },
          { path: '/notifications', label: 'Live Events' },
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
          { path: '/applications', label: 'Review Applications' },
          { path: '/drives', label: 'Drives' },
          { path: '/students', label: 'Students' },
        ],
      },
      {
        title: 'Ranking & Analytics',
        items: [
          { path: '/rankings', label: 'Rankings' },
          { path: '/analytics', label: 'Analytics' },
          { path: '/notifications', label: 'Live Events' },
        ],
      },
    ];
  }
  return [
    {
      title: 'My Placement',
      items: [
        { path: '/dashboard', label: 'Dashboard' },
        { path: '/drives', label: 'Drives & Companies' },
        { path: '/applications', label: 'My Applications' },
      ],
    },
    {
      title: 'Insights',
      items: [
        { path: '/rankings', label: 'Rankings' },
        { path: '/students', label: 'My Profile' },
        { path: '/notifications', label: 'Notifications' },
      ],
    },
  ];
}

export const Shell: React.FC<{
  user: SessionUser;
  route: string;
  streamStatus: 'LIVE' | 'RECONNECTING' | 'OFFLINE';
  onNavigate: (path: string) => void;
  onLogout: () => void;
  children: React.ReactNode;
}> = ({ user, route, streamStatus, onNavigate, onLogout, children }) => {
  const [navOpen, setNavOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    document.body.classList.toggle('nav-open', navOpen);
    return () => document.body.classList.remove('nav-open');
  }, [navOpen]);

  const groups = navForRole(user.role);
  const pillClass =
    streamStatus === 'LIVE' ? 'live' : streamStatus === 'RECONNECTING' ? 'stale' : 'down';
  const pillText =
    streamStatus === 'LIVE' ? 'Live' : streamStatus === 'RECONNECTING' ? 'Reconnecting' : 'Offline';

  return (
    <div id="app" className={navOpen ? 'nav-open' : ''}>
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
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/dashboard');
              }}
            >
              <div className="brand-logo-img">
                <img src="/assets/logo.svg" alt="Placement Platform Logo" />
              </div>
              <div className="brand-titles">
                <span className="brand-institution">Placement Platform</span>
                <span className="brand-name">Campus Recruitment &amp; Eligibility</span>
                <span className="brand-sub">Rule-Based Analytics &amp; System of Record</span>
              </div>
            </a>
          </div>

          <div className="topbar-right">
            <span className={`live-pill ${pillClass}`} aria-live="polite">
              <span className="dot" />
              <span className="txt">{pillText}</span>
            </span>
            <div className="user-menu">
              <button
                className="user-chip"
                aria-haspopup="true"
                onClick={() => setMenuOpen((v) => !v)}
              >
                <span className="avatar">{user.name.charAt(0).toUpperCase()}</span>
                <span className="who">
                  <b>{user.name}</b>
                  <span>{user.role}</span>
                </span>
              </button>
              {menuOpen && (
                <div className="dropdown open" role="menu">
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
        <aside id="sidebar-container" aria-label="Primary navigation drawer">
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
                <span className="credit-star">★</span> PLACEMENT PLATFORM
              </div>
              <div className="side-credit-body">
                <b>Campus Placement Cell</b>
              </div>
              <div className="side-credit-meta">Unified 4-Service Architecture</div>
            </div>
          </div>
        </aside>

        {navOpen && (
          <div
            id="nav-backdrop"
            className="nav-backdrop"
            onClick={() => setNavOpen(false)}
          />
        )}

        <main id="main-content" tabIndex={-1}>
          {children}
        </main>

        <footer id="footer">
          <div className="footer-slim">
            <span>© 2026 Placement Platform · Campus Recruitment &amp; Eligibility</span>
            <span>React 18 · TypeScript · Custom JSON-File DBMS</span>
          </div>
        </footer>
      </div>
    </div>
  );
};

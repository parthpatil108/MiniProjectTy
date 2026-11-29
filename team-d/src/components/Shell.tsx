// Team D (UI): Shared page shell with top bar, role-based sidebar drawer, and institutional footer.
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
        title: 'Placement Cell',
        items: [
          { path: '/dashboard', label: 'Dashboard' },
          { path: '/drives', label: 'Drives' },
          { path: '/audit', label: 'Activity' },
          { path: '/users', label: 'Users' },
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
          { path: '/audit', label: 'Activity' },
        ],
      },
    ];
  }
  return [
    {
      title: 'My Placement',
      items: [
        { path: '/dashboard', label: 'Dashboard' },
        { path: '/drives', label: 'Drives' },
        { path: '/applications', label: 'My applications' },
        { path: '/students', label: 'Profile' },
      ],
    },
  ];
}

function roleDisplayLabel(role: UserRole): string {
  if (role === PORTAL_ROLES.PLACEMENT_ADMIN) return 'Placement Admin';
  if (role === PORTAL_ROLES.FACULTY_TPO) return 'Training & Placement Officer';
  return 'Student';
}

export const Shell: React.FC<{
  user: SessionUser;
  route: string;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  children: React.ReactNode;
}> = ({ user, route, onNavigate, onLogout, children }) => {
  const [navOpen, setNavOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    document.body.classList.toggle('nav-open', navOpen);
    return () => document.body.classList.remove('nav-open');
  }, [navOpen]);

  const groups = navForRole(user.role);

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
                <img src="/assets/logo.svg" alt="Rajarambapu Institute of Technology" />
              </div>
              <div className="brand-titles">
                <span className="brand-institution">Rajarambapu Institute of Technology</span>
                <span className="brand-name">Training &amp; Placement Cell</span>
                <span className="brand-sub">Autonomous Institute · NAAC &apos;A&apos; Grade</span>
              </div>
            </a>
          </div>

          <div className="topbar-right">
            <div className="user-menu">
              <button
                className="user-chip"
                aria-haspopup="true"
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
                <span className="credit-star">★</span> PLACEMENT PORTAL
              </div>
              <div className="side-credit-body">
                <b>Training &amp; Placement Cell</b>
              </div>
              <div className="side-credit-meta">Rajarambapu Institute of Technology</div>
            </div>
          </div>
        </aside>

        {navOpen && (
          <div id="nav-backdrop" className="nav-backdrop" onClick={() => setNavOpen(false)} />
        )}

        <main id="main-content" tabIndex={-1}>
          {children}
        </main>

        <footer id="footer">
          <div className="footer-slim">
            <span>© 2026 Rajarambapu Institute of Technology · Training &amp; Placement Cell</span>
          </div>
        </footer>
      </div>
    </div>
  );
};

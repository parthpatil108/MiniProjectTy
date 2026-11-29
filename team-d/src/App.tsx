// Team D (UI): Root React component handling hash routing, session state, role guards, SSE live stream, and page titles.
import React, { useEffect, useState } from 'react';
import { ApplicantsRankingsView } from './components/ApplicantsRankings';
import { ApplicationsView } from './components/ApplicationsView';
import { AuditSystemView } from './components/AuditSystemView';
import { DashboardView } from './components/DashboardView';
import { DrivesView } from './components/DrivesView';
import { EngineInsightsView } from './components/EngineInsights';
import { InterviewScheduleView } from './components/InterviewSchedule';
import { LoginView } from './components/LoginView';
import { NotificationsView } from './components/Notifications';
import { RegisterView } from './components/Register';
import { ReportsView } from './components/Reports';
import { SettingsView, applySavedPreferences } from './components/Settings';
import { Shell } from './components/Shell';
import { StudentsView } from './components/StudentsView';
import { UsersView } from './components/Users';
import {
  PORTAL_ROLES,
  SessionUser,
  getStoredUser,
  portalApi,
  setSessionExpiredHandler,
} from './portalApi';

const PRODUCT_TITLE = 'Rule-Based Placement Eligibility and Performance Analytics';
const NOTIF_READ_KEY = 'rit_notif_read_ts';
const LAST_EVENT_KEY = 'rit_last_event_id';

function parseHashRoute(): string {
  const raw = window.location.hash.replace(/^#/, '') || '/dashboard';
  return raw.split('?')[0];
}

function pageTitleForRoute(route: string): string {
  const map: Record<string, string> = {
    '/login': 'Sign In',
    '/register': 'Create Account',
    '/dashboard': 'Dashboard',
    '/drives': 'Drives',
    '/applications': 'My Applications',
    '/notifications': 'Notifications',
    '/profile': 'Profile',
    '/students': 'Profile',
    '/rankings': 'Applicants & Rankings',
    '/schedule': 'Interview Schedule',
    '/reports': 'Reports',
    '/audit': 'Activity',
    '/insights': 'Engine Insights',
    '/users': 'Users',
    '/settings': 'Settings',
  };
  const prefix = map[route] || 'Dashboard';
  return `${prefix} – ${PRODUCT_TITLE}`;
}

function isRouteAllowed(route: string, role: SessionUser['role']): boolean {
  if (route === '/dashboard' || route === '/drives' || route === '/settings') return true;
  if (role === PORTAL_ROLES.STUDENT) {
    return ['/applications', '/notifications', '/profile', '/students'].includes(route);
  }
  if (role === PORTAL_ROLES.FACULTY_TPO) {
    return ['/rankings', '/schedule', '/reports', '/audit'].includes(route);
  }
  if (role === PORTAL_ROLES.PLACEMENT_ADMIN) {
    return ['/rankings', '/schedule', '/reports', '/audit', '/insights', '/users'].includes(route);
  }
  return false;
}

export const App: React.FC = () => {
  const [user, setUser] = useState<SessionUser | null>(() => getStoredUser());
  const [route, setRoute] = useState<string>(() => parseHashRoute());
  const [notice, setNotice] = useState('');
  const [liveStatus, setLiveStatus] = useState<'live' | 'reconnecting' | 'offline'>('live');
  const [lastUpdated, setLastUpdated] = useState(() =>
    new Date().toLocaleTimeString('en-GB', { hour12: false }),
  );
  const [liveTick, setLiveTick] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    applySavedPreferences();
  }, []);

  useEffect(() => {
    document.body.className = user ? '' : 'auth-layout';
  }, [user]);

  useEffect(() => {
    const effective = !user
      ? route === '/register'
        ? '/register'
        : '/login'
      : route;
    document.title = pageTitleForRoute(effective);
  }, [user, route]);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setUser(null);
      setNotice('Your session has expired. Please sign in again.');
      window.location.hash = '#/login';
      setRoute('/login');
    });
  }, []);

  useEffect(() => {
    const onHash = () => setRoute(parseHashRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Redirect forbidden or unknown routes to /dashboard with a short notice
  useEffect(() => {
    if (!user) return;
    if (!isRouteAllowed(route, user.role)) {
      setNotice('You do not have permission to open that page.');
      window.location.hash = '#/dashboard';
      setRoute('/dashboard');
    }
  }, [user, route]);

  // Live SSE subscription while authenticated
  useEffect(() => {
    if (!user) return;
    let es: EventSource | null = null;
    let staleTimer: ReturnType<typeof setTimeout> | null = null;

    const resetStaleTimer = () => {
      if (staleTimer) clearTimeout(staleTimer);
      staleTimer = setTimeout(() => {
        setLiveStatus('offline');
      }, 45000);
    };

    try {
      es = new EventSource('/api/v1/ui/stream');
      es.onopen = () => {
        setLiveStatus('live');
        setLastUpdated(new Date().toLocaleTimeString('en-GB', { hour12: false }));
        resetStaleTimer();
      };
      es.onmessage = (ev) => {
        if (ev.lastEventId) localStorage.setItem(LAST_EVENT_KEY, ev.lastEventId);
        setLiveStatus('live');
        setLastUpdated(new Date().toLocaleTimeString('en-GB', { hour12: false }));
        setLiveTick((t) => t + 1);
        resetStaleTimer();
      };
      es.onerror = () => {
        setLiveStatus('reconnecting');
      };
    } catch {
      setLiveStatus('offline');
    }

    return () => {
      if (staleTimer) clearTimeout(staleTimer);
      es?.close();
    };
  }, [user?.user_id]);

  // Student unread notifications badge count
  useEffect(() => {
    if (!user || user.role !== PORTAL_ROLES.STUDENT) return;
    const lastRead = localStorage.getItem(NOTIF_READ_KEY) || '';
    portalApi
      .getNotifications()
      .then((res) => {
        const count = res.notifications.filter((n) => !lastRead || n.timestamp > lastRead).length;
        setUnreadCount(count);
      })
      .catch(() => {});
  }, [user?.user_id, liveTick, route]);

  const navigate = (path: string) => {
    window.location.hash = `#${path}`;
    setRoute(path);
  };

  if (!user) {
    if (route === '/register') {
      return (
        <RegisterView
          onSuccess={(u) => {
            setNotice('');
            setUser(u);
            navigate('/dashboard');
          }}
          onGoLogin={() => navigate('/login')}
        />
      );
    }
    return (
      <LoginView
        notice={notice}
        onSuccess={(u) => {
          setNotice('');
          setUser(u);
          navigate('/dashboard');
        }}
        onGoRegister={() => navigate('/register')}
      />
    );
  }

  const renderView = () => {
    if (route === '/drives') return <DrivesView user={user} onNavigate={navigate} />;
    if (route === '/settings') return <SettingsView />;
    if (route === '/applications' && user.role === PORTAL_ROLES.STUDENT) {
      return <ApplicationsView user={user} liveTick={liveTick} lastUpdated={lastUpdated} />;
    }
    if (route === '/notifications' && user.role === PORTAL_ROLES.STUDENT) {
      return <NotificationsView onMarkRead={() => setUnreadCount(0)} />;
    }
    if ((route === '/profile' || route === '/students') && user.role === PORTAL_ROLES.STUDENT) {
      return <StudentsView user={user} />;
    }
    if (
      route === '/rankings' &&
      (user.role === PORTAL_ROLES.FACULTY_TPO || user.role === PORTAL_ROLES.PLACEMENT_ADMIN)
    ) {
      return <ApplicantsRankingsView />;
    }
    if (
      route === '/schedule' &&
      (user.role === PORTAL_ROLES.FACULTY_TPO || user.role === PORTAL_ROLES.PLACEMENT_ADMIN)
    ) {
      return <InterviewScheduleView />;
    }
    if (
      route === '/reports' &&
      (user.role === PORTAL_ROLES.FACULTY_TPO || user.role === PORTAL_ROLES.PLACEMENT_ADMIN)
    ) {
      return <ReportsView />;
    }
    if (
      route === '/audit' &&
      (user.role === PORTAL_ROLES.FACULTY_TPO || user.role === PORTAL_ROLES.PLACEMENT_ADMIN)
    ) {
      return <AuditSystemView />;
    }
    if (route === '/insights' && user.role === PORTAL_ROLES.PLACEMENT_ADMIN) {
      return <EngineInsightsView liveStatus={liveStatus} lastUpdated={lastUpdated} />;
    }
    if (route === '/users' && user.role === PORTAL_ROLES.PLACEMENT_ADMIN) {
      return <UsersView user={user} />;
    }
    return (
      <DashboardView
        user={user}
        liveTick={liveTick}
        lastUpdated={lastUpdated}
        onNavigate={navigate}
      />
    );
  };

  return (
    <Shell
      user={user}
      route={route}
      unreadCount={unreadCount}
      liveStatus={liveStatus}
      lastUpdated={lastUpdated}
      notice={notice}
      onDismissNotice={() => setNotice('')}
      onNavigate={navigate}
      onLogout={() => {
        void portalApi.logout().finally(() => {
          setUser(null);
          setNotice('');
          navigate('/login');
        });
      }}
    >
      {renderView()}
    </Shell>
  );
};

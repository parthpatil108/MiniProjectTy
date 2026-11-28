// Team D (UI): Root React component handling hash routing, session state, and SSE connection.
import React, { useEffect, useState } from 'react';
import { PORTAL_ROLES, SessionUser, getStoredUser, portalApi } from './portalApi';
import { AnalyticsView } from './components/AnalyticsView';
import { ApplicationsView } from './components/ApplicationsView';
import { AuditSystemView } from './components/AuditSystemView';
import { DashboardView } from './components/DashboardView';
import { DrivesView } from './components/DrivesView';
import { LoginView } from './components/LoginView';
import { LiveEventItem, NotificationsView } from './components/NotificationsView';
import { RankingsView } from './components/RankingsView';
import { Shell } from './components/Shell';
import { StudentsView } from './components/StudentsView';

function parseHashRoute(): string {
  const raw = window.location.hash.replace(/^#/, '') || '/dashboard';
  return raw.split('?')[0];
}

export const App: React.FC = () => {
  const [user, setUser] = useState<SessionUser | null>(() => getStoredUser());
  const [route, setRoute] = useState<string>(() => parseHashRoute());
  const [streamStatus, setStreamStatus] = useState<'LIVE' | 'RECONNECTING' | 'OFFLINE'>('OFFLINE');
  const [events, setEvents] = useState<LiveEventItem[]>([]);

  useEffect(() => {
    document.body.className = user ? '' : 'auth-layout';
  }, [user]);

  useEffect(() => {
    const onHash = () => setRoute(parseHashRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (!user) {
      setStreamStatus('OFFLINE');
      return;
    }
    const es = new EventSource('/api/v1/ui/stream');
    es.onopen = () => setStreamStatus('LIVE');
    es.addEventListener('outbox', (e) => {
      setStreamStatus('LIVE');
      try {
        const parsed = JSON.parse((e as MessageEvent).data) as LiveEventItem;
        setEvents((prev) => [parsed, ...prev].slice(0, 50));
      } catch {
        // ignore malformed event
      }
    });
    es.onerror = () => setStreamStatus('RECONNECTING');
    return () => es.close();
  }, [user]);

  const navigate = (path: string) => {
    window.location.hash = `#${path}`;
    setRoute(path);
  };

  if (!user) {
    return (
      <LoginView
        onSuccess={(u) => {
          setUser(u);
          navigate('/dashboard');
        }}
      />
    );
  }

  const renderView = () => {
    switch (route) {
      case '/drives':
        return <DrivesView user={user} />;
      case '/applications':
        return <ApplicationsView user={user} />;
      case '/students':
        return <StudentsView user={user} />;
      case '/rankings':
        return <RankingsView />;
      case '/analytics':
        return user.role === PORTAL_ROLES.STUDENT ? <DashboardView onNavigate={navigate} /> : <AnalyticsView />;
      case '/audit':
        return user.role === PORTAL_ROLES.PLACEMENT_ADMIN ? (
          <AuditSystemView mode="audit" />
        ) : (
          <div className="card form-error">Forbidden: Placement_Admin role required.</div>
        );
      case '/system':
        return user.role === PORTAL_ROLES.PLACEMENT_ADMIN ? (
          <AuditSystemView mode="system" />
        ) : (
          <div className="card form-error">Forbidden: Placement_Admin role required.</div>
        );
      case '/notifications':
        return <NotificationsView events={events} />;
      default:
        return <DashboardView onNavigate={navigate} />;
    }
  };

  return (
    <Shell
      user={user}
      route={route}
      streamStatus={streamStatus}
      onNavigate={navigate}
      onLogout={() => {
        void portalApi.logout().then(() => {
          setUser(null);
          navigate('/login');
        });
      }}
    >
      {renderView()}
    </Shell>
  );
};

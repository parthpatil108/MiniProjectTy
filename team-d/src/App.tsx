// Team D (UI): Root React component handling hash routing, session state, and role guards.
import React, { useEffect, useState } from 'react';
import { ApplicationsView } from './components/ApplicationsView';
import { AuditSystemView } from './components/AuditSystemView';
import { DashboardView } from './components/DashboardView';
import { DrivesView } from './components/DrivesView';
import { LoginView } from './components/LoginView';
import { RegisterView } from './components/Register';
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

function parseHashRoute(): string {
  const raw = window.location.hash.replace(/^#/, '') || '/dashboard';
  return raw.split('?')[0];
}

export const App: React.FC = () => {
  const [user, setUser] = useState<SessionUser | null>(() => getStoredUser());
  const [route, setRoute] = useState<string>(() => parseHashRoute());
  const [notice, setNotice] = useState('');

  useEffect(() => {
    document.body.className = user ? '' : 'auth-layout';
  }, [user]);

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
    if (route === '/drives') return <DrivesView user={user} />;
    if (route === '/applications' && user.role === PORTAL_ROLES.STUDENT) {
      return <ApplicationsView user={user} />;
    }
    if (route === '/students' && user.role === PORTAL_ROLES.STUDENT) {
      return <StudentsView user={user} />;
    }
    if (
      route === '/audit' &&
      (user.role === PORTAL_ROLES.FACULTY_TPO || user.role === PORTAL_ROLES.PLACEMENT_ADMIN)
    ) {
      return <AuditSystemView />;
    }
    if (route === '/users' && user.role === PORTAL_ROLES.PLACEMENT_ADMIN) {
      return <UsersView user={user} />;
    }
    return <DashboardView onNavigate={navigate} />;
  };

  return (
    <Shell
      user={user}
      route={route}
      onNavigate={navigate}
      onLogout={() => {
        void portalApi.logout().then(() => {
          setNotice('');
          setUser(null);
          navigate('/login');
        });
      }}
    >
      {renderView()}
    </Shell>
  );
};

// Team D (UI): Student notifications feed showing application updates, offers, and interview slots.
import React, { useEffect, useState } from 'react';
import { PortalApiError, formatDate, friendlyStatus, portalApi } from '../portalApi';

const NOTIF_READ_KEY = 'rit_notif_read_ts';

export const NotificationsView: React.FC<{ onMarkRead?: () => void }> = ({ onMarkRead }) => {
  const [items, setItems] = useState<
    Array<{
      id: string;
      application_id: string;
      drive_id: string;
      company: string;
      role: string;
      state: string;
      lease_id: string | null;
      timestamp: string;
    }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    portalApi
      .getNotifications()
      .then((res) => {
        setItems(res.notifications);
        localStorage.setItem(NOTIF_READ_KEY, new Date().toISOString());
        onMarkRead?.();
      })
      .catch((err) => setError(err instanceof PortalApiError ? err.actionHint : 'Could not load notifications.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const describe = (state: string, leaseId: string | null): string => {
    if (state === 'OFFER_ISSUED') return 'An offer has been issued for this drive.';
    if (state === 'INTERVIEW_SCHEDULED') {
      return leaseId ? 'An interview slot has been assigned to you.' : 'Your interview has been scheduled.';
    }
    if (state === 'SHORTLISTED') return 'You have been shortlisted for the next round.';
    if (state === 'WAITLISTED') return 'You are currently on the waitlist.';
    if (state === 'WITHDRAWN') return 'You withdrew this application.';
    if (state === 'EXPIRED') return 'This slot reservation expired.';
    return `Application status updated to ${friendlyStatus(state)}.`;
  };

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>Notifications</h1>
          <p className="sub">Recent updates on your campus placement applications and interview slots.</p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
          Refresh
        </button>
      </div>

      {error && (
        <div className="alert-banner err" role="alert" style={{ marginBottom: '1rem' }}>
          {error}
        </div>
      )}

      <div className="card">
        <div className="card-body">
          {loading ? (
            <p className="sub">Loading notifications…</p>
          ) : items.length === 0 ? (
            <p className="sub">No notifications yet. Apply to an eligible drive to receive updates here.</p>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '.75rem' }}>
              {items.map((n) => (
                <li
                  key={n.id}
                  style={{
                    border: '1px solid var(--border-color)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '.85rem 1rem',
                  }}
                >
                  <div className="row between" style={{ gap: '.5rem', flexWrap: 'wrap' }}>
                    <b>{n.company}{n.role ? ` — ${n.role}` : ''}</b>
                    <span className="badge badge-info">{friendlyStatus(n.state)}</span>
                  </div>
                  <p className="sub" style={{ margin: '.3rem 0' }}>{describe(n.state, n.lease_id)}</p>
                  <div className="sub" style={{ fontSize: '.78rem' }}>{formatDate(n.timestamp)}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
};

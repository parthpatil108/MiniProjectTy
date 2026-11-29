// Team D (UI): Plain-language activity feed for Training & Placement Officers and Admins.
import React, { useEffect, useState } from 'react';
import { PortalApiError, formatDate, portalApi } from '../portalApi';

function describeEntry(entry: Record<string, unknown>): { text: string; time: string } {
  const action = String(entry.action || '');
  const after = (entry.after || {}) as Record<string, unknown>;
  const before = (entry.before || {}) as Record<string, unknown>;
  const company = String(after.company || before.company || '');
  const title = String(after.title || before.title || '');
  const name = String(after.name || after.display_name || (after.user as Record<string, unknown> | undefined)?.display_name || '');
  const ts = String(entry.timestamp || '');
  const d = new Date(ts);
  const timeStr = Number.isNaN(d.getTime())
    ? ''
    : `${formatDate(ts)}, ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;

  if (action === 'DRIVE_CREATED') return { text: `Created drive for ${company}${title ? ` – ${title}` : ''}`, time: timeStr };
  if (action === 'DRIVE_UPDATED') return { text: `Updated ${company || 'recruitment'} drive${title ? ` (${title})` : ''}`, time: timeStr };
  if (action === 'DRIVE_DELETED') return { text: `Deleted ${company || 'recruitment'} drive`, time: timeStr };
  if (action === 'STUDENT_REGISTERED') return { text: `${name || 'A student'} created an account`, time: timeStr };
  if (action === 'STUDENT_UPDATED') return { text: `${name || 'A student'} updated their academic profile`, time: timeStr };
  if (action === 'APPLICATION_CREATED') return { text: 'New student application submitted', time: timeStr };
  if (action === 'OFFER_COMMITTED') return { text: 'Offer issued to selected candidate', time: timeStr };
  if (action === 'USER_DISABLED') return { text: `Disabled account for ${name || 'a user'}`, time: timeStr };
  if (action === 'USER_ENABLED') return { text: `Enabled account for ${name || 'a user'}`, time: timeStr };
  if (action.startsWith('APPLICATION_STATE_')) {
    return { text: `Application moved to ${action.replace('APPLICATION_STATE_', '').toLowerCase().replace(/_/g, ' ')}`, time: timeStr };
  }
  return { text: action.toLowerCase().replace(/_/g, ' '), time: timeStr };
}

export const AuditSystemView: React.FC = () => {
  const [entries, setEntries] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    portalApi
      .getActivity()
      .then((res) => setEntries(res.entries.filter((e) => !String(e.action || '').startsWith('SEED_'))))
      .catch((err) => setError(err instanceof PortalApiError ? err.actionHint : 'Could not load activity.'))
      .finally(() => setLoading(false));
  }, []);

  if (error) return <div className="card form-error">{error}</div>;

  return (
    <div>
      <div className="page-header" style={{ marginBottom: '1.25rem' }}>
        <h1>Recent Activity</h1>
        <p className="sub">Summary of recent placement cell and student actions.</p>
      </div>
      <div className="card">
        {loading ? (
          <p className="muted">Loading activity…</p>
        ) : entries.length === 0 ? (
          <p className="muted">No recent activity yet.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Event</th>
                <th>When</th>
              </tr>
            </thead>
            <tbody>
              {entries.slice(0, 40).map((e, idx) => {
                const item = describeEntry(e);
                return (
                  <tr key={idx}>
                    <td>{item.text}</td>
                    <td className="small muted">{item.time}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

// Team D (UI): Staff Activity log (read-only append-only audit trail) with Reference code search and expandable summaries.
import React, { useEffect, useState } from 'react';
import { PortalApiError, formatDate, portalApi, refCode } from '../portalApi';

const ACTION_LABELS: Record<string, string> = {
  STUDENT_REGISTERED: 'Student account registered',
  STUDENT_CREATED: 'Student profile created',
  STUDENT_UPDATED: 'Student profile updated',
  DRIVE_CREATED: 'Drive created',
  DRIVE_UPDATED: 'Drive updated',
  DRIVE_CLOSED: 'Drive closed',
  DRIVE_REOPENED: 'Drive reopened',
  DRIVE_DELETED: 'Drive deleted',
  USER_STATUS_UPDATED: 'Account status updated',
  APPLICATION_CREATED: 'Application submitted',
  APPLICATION_WITHDRAWN: 'Application withdrawn',
  OFFER_COMMITTED: 'Offer issued',
  OFFER_COMPENSATED: 'Offer reservation released',
};

export const AuditSystemView: React.FC = () => {
  const [entries, setEntries] = useState<Array<Record<string, unknown>>>([]);
  const [search, setSearch] = useState('');
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    portalApi
      .getActivity()
      .then((res) => setEntries(res.entries))
      .catch((err) => setError(err instanceof PortalApiError ? err.actionHint : 'Could not load activity log.'))
      .finally(() => setLoading(false));
  }, []);

  const filtered = entries.filter((e) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    const action = String(e.action || '');
    const label = ACTION_LABELS[action] || action;
    const rc = refCode(String(e.correlation_id || ''));
    return (
      label.toLowerCase().includes(q) ||
      String(e.actor || '').toLowerCase().includes(q) ||
      String(e.entity_id || '').toLowerCase().includes(q) ||
      rc.toLowerCase().includes(q)
    );
  });

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>Placement Activity</h1>
          <p className="sub">Immutable record of recent placement, drive, and account actions.</p>
        </div>
      </div>

      {error && (
        <div className="alert-banner err" role="alert" style={{ marginBottom: '1rem' }}>
          {error}
        </div>
      )}

      <div className="card">
        <div className="card-body">
          <input
            aria-label="Filter activity"
            className="form-control"
            style={{ maxWidth: 360, marginBottom: '1rem' }}
            placeholder="Search by action, actor, or Reference code…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          {loading ? (
            <p className="sub">Loading activity…</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Action</th>
                    <th scope="col">Actor</th>
                    <th scope="col">Reference code</th>
                    <th scope="col">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.slice(0, 100).map((e, idx) => {
                    const action = String(e.action || '');
                    const isOpen = expandedIdx === idx;
                    return (
                      <React.Fragment key={idx}>
                        <tr>
                          <td>{formatDate(String(e.timestamp || ''))}</td>
                          <td><b>{ACTION_LABELS[action] || action}</b></td>
                          <td>{String(e.actor || '—')}</td>
                          <td><code>{refCode(String(e.correlation_id || ''))}</code></td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setExpandedIdx(isOpen ? null : idx)}
                            >
                              {isOpen ? 'Hide' : 'View'}
                            </button>
                          </td>
                        </tr>
                        {isOpen && (
                          <tr>
                            <td colSpan={5} className="sub">
                              Record: {String(e.entity_table || 'record')} · {String(e.entity_id || '—')}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={5} className="sub">No matching activity entries.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

// Team D (UI): Staff Interview Schedule view showing interview slot leases, holders, expiry, and stuck-lease release.
import React, { useEffect, useState } from 'react';
import { PortalApiError, formatDate, portalApi, refCode } from '../portalApi';

export const InterviewScheduleView: React.FC = () => {
  const [leases, setLeases] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    portalApi
      .getLocks()
      .then((res) => setLeases(res.active_leases))
      .catch((err) => setError(err instanceof PortalApiError ? err.actionHint : 'Could not load interview slots.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const release = async (leaseId: string) => {
    setMsg('');
    setError('');
    try {
      await portalApi.releaseLock(leaseId);
      setMsg('Interview slot reservation released.');
      load();
    } catch (err) {
      setError(err instanceof PortalApiError ? err.actionHint : 'Could not release slot.');
    }
  };

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>Interview Schedule</h1>
          <p className="sub">Monitor reserved interview slots, holders, and lease expirations.</p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
          Refresh
        </button>
      </div>

      {msg && <div className="alert-banner ok" role="status" style={{ marginBottom: '1rem' }}>{msg}</div>}
      {error && <div className="alert-banner err" role="alert" style={{ marginBottom: '1rem' }}>{error}</div>}

      <div className="card">
        <div className="card-body table-wrap">
          {loading ? (
            <p className="sub">Loading interview slots…</p>
          ) : leases.length === 0 ? (
            <p className="sub">No active interview slot reservations right now.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th scope="col">Slot</th>
                  <th scope="col">Reference</th>
                  <th scope="col">Holder</th>
                  <th scope="col">Expires</th>
                  <th scope="col">Status</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {leases.map((l) => {
                  const id = String(l.lease_id);
                  const expired = l.expires_at ? new Date(String(l.expires_at)).getTime() < Date.now() : false;
                  return (
                    <tr key={id}>
                      <td><b>{String(l.slot_id)}</b></td>
                      <td>{refCode(id)}</td>
                      <td>{String(l.owner_id)}</td>
                      <td>{formatDate(String(l.expires_at || ''))}</td>
                      <td>
                        <span className={`badge ${expired ? 'badge-warn' : 'badge-ok'}`}>
                          {expired ? 'Expired' : 'Held'}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-outline-danger btn-sm"
                          onClick={() => void release(id)}
                        >
                          Release slot
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </section>
  );
};

// Team D (UI): Displays Team C audit logs and WAL recovery verification for Placement_Admin.
import React, { useEffect, useState } from 'react';
import { PortalApiError, portalApi } from '../portalApi';

export const AuditSystemView: React.FC<{ mode: 'audit' | 'system' }> = ({ mode }) => {
  const [entries, setEntries] = useState<Array<Record<string, unknown>>>([]);
  const [recovery, setRecovery] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    if (mode === 'audit') {
      portalApi
        .getAudit()
        .then((res) => setEntries(res.entries))
        .catch((err) => setError(err instanceof PortalApiError ? err.actionHint : 'Failed to load audit log'));
    } else {
      portalApi
        .verifyRecovery()
        .then((res) => setRecovery(res))
        .catch((err) => setError(err instanceof PortalApiError ? err.actionHint : 'Recovery check failed'));
    }
  }, [mode]);

  if (error) return <div className="card form-error">{error}</div>;

  if (mode === 'system') {
    return (
      <div>
        <div className="page-header" style={{ marginBottom: '1.25rem' }}>
          <h1>System &amp; WAL Recovery</h1>
          <p className="sub">Team C Custom DBMS checkpoint, WAL backlog, and table integrity status.</p>
        </div>
        <div className="card">
          {!recovery ? (
            'Verifying recovery state…'
          ) : (
            <pre className="mono small">{JSON.stringify(recovery, null, 2)}</pre>
          )}
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header" style={{ marginBottom: '1.25rem' }}>
        <h1>Audit Logs</h1>
        <p className="sub">Append-only transactional audit trail (Placement_Admin view).</p>
      </div>
      <div className="card">
        <table className="data-table">
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Action</th>
              <th>Entity</th>
              <th>Actor</th>
              <th>Correlation ID</th>
            </tr>
          </thead>
          <tbody>
            {entries.slice(0, 30).map((e, idx) => (
              <tr key={idx}>
                <td className="mono small">{String(e.timestamp || '')}</td>
                <td><span className="badge badge-info">{String(e.action || '')}</span></td>
                <td className="mono small">{String(e.entity_table)}:{String(e.entity_id)}</td>
                <td className="mono small">{String(e.actor || '')}</td>
                <td className="mono small">{String(e.correlation_id || '')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

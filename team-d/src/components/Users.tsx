// Team D (UI): Admin-only user management page to search accounts and enable or disable access.
import React, { useEffect, useState } from 'react';
import type { UserAccount } from '../../../shared/src/commonEnvelope';
import { PortalApiError, SessionUser, portalApi } from '../portalApi';

export const UsersView: React.FC<{ user: SessionUser }> = ({ user }) => {
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [confirmUser, setConfirmUser] = useState<UserAccount | null>(null);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await portalApi.getUsers();
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof PortalApiError ? err.actionHint : 'Could not load users.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const toggleStatus = async (target: UserAccount) => {
    setConfirmUser(null);
    setMsg('');
    setError('');
    const nextStatus = target.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    try {
      await portalApi.setUserStatus(target.user_id, nextStatus);
      setMsg(
        nextStatus === 'DISABLED'
          ? `Disabled account for ${target.display_name}.`
          : `Enabled account for ${target.display_name}.`,
      );
      await load();
    } catch (err) {
      setError(err instanceof PortalApiError ? err.actionHint : 'Could not update account status.');
    }
  };

  const filtered = users.filter((u) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      u.display_name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.student_id || '').includes(q)
    );
  });

  return (
    <div>
      <div className="page-header" style={{ marginBottom: '1.25rem' }}>
        <h1>User Accounts</h1>
        <p className="sub">Manage student and placement cell portal access.</p>
      </div>

      {msg && <div className="card" style={{ borderLeft: '4px solid var(--accent-emerald)', marginBottom: '1rem' }}>{msg}</div>}
      {error && <div className="card form-error" style={{ marginBottom: '1rem' }}>{error}</div>}

      {confirmUser && (
        <div className="card" style={{ borderLeft: '4px solid var(--accent-rose)', marginBottom: '1rem' }}>
          <p style={{ marginBottom: '.75rem' }}>
            {confirmUser.status === 'ACTIVE'
              ? `Disable account for ${confirmUser.display_name} (${confirmUser.email})? They will not be able to sign in.`
              : `Enable account for ${confirmUser.display_name} (${confirmUser.email})?`}
          </p>
          <div className="row" style={{ gap: '.5rem' }}>
            <button className="btn btn-danger btn-sm" onClick={() => void toggleStatus(confirmUser)}>
              Confirm
            </button>
            <button className="btn btn-secondary btn-sm" onClick={() => setConfirmUser(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="card" style={{ marginBottom: '1rem' }}>
        <input
          className="form-control"
          placeholder="Search by name, email, or student ID"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="card">
        {loading ? (
          <p className="muted">Loading accounts…</p>
        ) : filtered.length === 0 ? (
          <p className="muted">No accounts match your search.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email / ID</th>
                <th>Role</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((u) => {
                const isSelf = u.user_id === user.user_id;
                return (
                  <tr key={u.user_id}>
                    <td><b>{u.display_name}</b></td>
                    <td>
                      {u.email}
                      {u.student_id && <div className="small muted">ID: {u.student_id}</div>}
                    </td>
                    <td>{u.role.replace('_', ' ')}</td>
                    <td>
                      <span className={`badge ${u.status === 'ACTIVE' ? 'badge-open' : 'badge-not_eligible'}`}>
                        {u.status === 'ACTIVE' ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td>
                      <button
                        className={`btn btn-sm ${u.status === 'ACTIVE' ? 'btn-outline-danger' : 'btn-secondary'}`}
                        disabled={isSelf}
                        title={isSelf ? 'You cannot disable your own account' : undefined}
                        onClick={() => setConfirmUser(u)}
                      >
                        {u.status === 'ACTIVE' ? 'Disable' : 'Enable'}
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
  );
};

// Team D (UI): Student applications list and detail view with progress tracker, queue position, decision, slot, and withdrawal.
import React, { useEffect, useState } from 'react';
import type { Application, Drive, EligibilityDecision, RankingResult } from '../../../shared/src/commonEnvelope';
import {
  PortalApiError,
  SessionUser,
  formatDate,
  friendlyStatus,
  portalApi,
  refCode,
} from '../portalApi';

const WITHDRAWABLE = new Set([
  'APPLIED',
  'SCREENING',
  'RULE_EVALUATED',
  'SHORTLISTED',
  'INTERVIEW_SCHEDULED',
  'WAITLISTED',
]);

const PIPELINE_STEPS = ['Applied', 'Eligibility check', 'Ranking', 'Notified', 'Updated'];

function stepIndexForState(state: string): number {
  if (state === 'APPLIED' || state === 'SCREENING') return 1;
  if (state === 'RULE_EVALUATED') return 2;
  if (state === 'SHORTLISTED' || state === 'WAITLISTED') return 3;
  if (state === 'INTERVIEW_SCHEDULED' || state === 'SELECTED') return 4;
  return 5;
}

export const ApplicationsView: React.FC<{ user: SessionUser; liveTick?: number; lastUpdated?: string }> = ({
  user,
  liveTick = 0,
  lastUpdated,
}) => {
  const [apps, setApps] = useState<Application[]>([]);
  const [drives, setDrives] = useState<Map<string, Drive>>(new Map());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{
    application: Application & { ranking_status?: string };
    decision: EligibilityDecision | null;
    ranking: RankingResult | null;
  } | null>(null);
  const [confirmWithdrawId, setConfirmWithdrawId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = () => {
    setError('');
    Promise.all([portalApi.getApplications(), portalApi.getDrives()])
      .then(([aRes, dRes]) => {
        setApps(aRes.applications);
        setDrives(new Map(dRes.drives.map((d) => [d.drive_id, d])));
      })
      .catch((err) => setError(err instanceof PortalApiError ? err.actionHint : 'Could not load applications.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [liveTick]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    portalApi
      .getApplicationDetail(selectedId)
      .then((res) => setDetail({ application: res.application, decision: res.decision, ranking: res.ranking }))
      .catch(() => {});
  }, [selectedId, liveTick]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmWithdrawId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const withdraw = async (id: string) => {
    setMsg('');
    setError('');
    try {
      await portalApi.withdrawApplication(id);
      setConfirmWithdrawId(null);
      setMsg('Application withdrawn and any held slot was released.');
      load();
    } catch (err) {
      setError(err instanceof PortalApiError ? err.actionHint : 'Could not withdraw application.');
    }
  };

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>My Applications</h1>
          <p className="sub">Track your submitted campus placement applications, progress, and interview slots.</p>
        </div>
        {lastUpdated && <span className="sub">Last updated {lastUpdated}</span>}
      </div>

      {msg && (
        <div className="alert-banner ok" role="status" style={{ marginBottom: '1rem' }}>
          {msg}
        </div>
      )}
      {error && (
        <div className="alert-banner err" role="alert" style={{ marginBottom: '1rem' }}>
          {error}
        </div>
      )}

      <div className="card">
        <div className="card-body table-wrap">
          {loading ? (
            <p className="sub">Loading applications…</p>
          ) : apps.length === 0 ? (
            <p className="sub">You have not applied to any drives yet.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th scope="col">Company</th>
                  <th scope="col">Role</th>
                  <th scope="col">Package</th>
                  <th scope="col">Status</th>
                  <th scope="col">Applied on</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {apps.map((a) => {
                  const drive = drives.get(a.drive_id);
                  return (
                    <tr key={a.application_id}>
                      <td><b>{drive ? drive.company : 'Campus Drive'}</b></td>
                      <td>{drive?.title || 'Campus Role'}</td>
                      <td>{drive?.package || '—'}</td>
                      <td><span className="badge badge-info">{friendlyStatus(a.state)}</span></td>
                      <td>{formatDate(a.created_at)}</td>
                      <td>
                        <div className="row" style={{ gap: '.4rem' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setSelectedId(a.application_id)}
                          >
                            Details
                          </button>
                          {WITHDRAWABLE.has(a.state) && (
                            <button
                              type="button"
                              className="btn btn-outline-danger btn-sm"
                              onClick={() => setConfirmWithdrawId(a.application_id)}
                            >
                              Withdraw
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {detail && (
        <div className="card" style={{ marginTop: '1.25rem' }}>
          <div className="card-head">
            <div>
              <h2 style={{ margin: 0 }}>
                {drives.get(detail.application.drive_id)?.company || 'Campus Drive'} — Application Detail
              </h2>
              <span className="sub">Reference code: {refCode(detail.application.application_id)}</span>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelectedId(null)}>
              Close
            </button>
          </div>
          <div className="card-body">
            <div className="progress-track" aria-label="Application progress">
              {PIPELINE_STEPS.map((label, idx) => {
                const activeIdx = stepIndexForState(detail.application.state);
                const cls = idx + 1 < activeIdx ? 'done' : idx + 1 === activeIdx ? 'active' : '';
                return (
                  <div key={label} className={`progress-step ${cls}`}>
                    {idx + 1}. {label}
                  </div>
                );
              })}
            </div>

            <div className="grid cols-3" style={{ marginTop: '1rem' }}>
              <div>
                <div className="sub">Current status</div>
                <b>{friendlyStatus(detail.application.state)}</b>
              </div>
              <div>
                <div className="sub">Resume version</div>
                <b>{detail.application.resume_version}</b>
              </div>
              <div>
                <div className="sub">Interview slot</div>
                <b>{detail.application.lease_id ? `Reserved (${refCode(detail.application.lease_id)})` : 'Not assigned yet'}</b>
              </div>
            </div>

            {detail.decision && (
              <div style={{ marginTop: '1rem' }}>
                <div className="sub">Eligibility check</div>
                <b>{detail.decision.eligibility_result}</b>
                {detail.decision.failed_rules && detail.decision.failed_rules.length > 0 && (
                  <p className="sub" style={{ marginTop: '.25rem' }}>
                    Notes: {detail.decision.failed_rules.join(', ')}
                  </p>
                )}
              </div>
            )}

            {detail.application.ranking_status === 'DEGRADED' && (
              <div className="alert-banner warn" style={{ marginTop: '.75rem' }}>
                Ranking is being retried automatically. Your application remains valid.
              </div>
            )}

            {detail.ranking && detail.ranking.ordered_candidates && (
              <div style={{ marginTop: '.75rem' }}>
                <div className="sub">Shortlist position</div>
                <b>
                  {(() => {
                    const pos = detail.ranking.ordered_candidates.find(
                      (c) => c.student_id === user.student_id,
                    );
                    return pos ? `Rank #${pos.rank} (Score ${pos.score})` : 'Under review';
                  })()}
                </b>
              </div>
            )}
          </div>
        </div>
      )}

      {confirmWithdrawId && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="withdraw-title"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            zIndex: 1000,
          }}
        >
          <div className="card" style={{ maxWidth: 420, width: '100%' }}>
            <div className="card-body">
              <h2 id="withdraw-title" style={{ marginTop: 0 }}>Withdraw application?</h2>
              <p className="sub">
                Withdrawing this application will release any reserved interview slot or seat.
              </p>
              <div className="row" style={{ gap: '.5rem', justifyContent: 'flex-end', marginTop: '1rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setConfirmWithdrawId(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => void withdraw(confirmWithdrawId)}
                >
                  Confirm withdrawal
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

// Team D (UI): Role-aware Dashboard — Student placement summary or TPO/Admin Live Operations view.
import React, { useEffect, useState } from 'react';
import type { Application, Drive, RankingResult } from '../../../shared/src/commonEnvelope';
import {
  PORTAL_ROLES,
  PortalApiError,
  SessionUser,
  formatDate,
  friendlyStatus,
  portalApi,
} from '../portalApi';

export const DashboardView: React.FC<{
  user: SessionUser;
  liveTick?: number;
  lastUpdated?: string;
  onNavigate: (path: string) => void;
}> = ({ user, liveTick = 0, lastUpdated, onNavigate }) => {
  const [data, setData] = useState<{
    drives: Drive[];
    applications: Application[];
    cohort: { total_students: number } | null;
  } | null>(null);
  const [selectedDriveId, setSelectedDriveId] = useState('');
  const [queueInfo, setQueueInfo] = useState<{
    policy: string;
    queue_depth: number;
    items: Array<Record<string, unknown>>;
  } | null>(null);
  const [shortlist, setShortlist] = useState<RankingResult | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const isStaff =
    user.role === PORTAL_ROLES.FACULTY_TPO || user.role === PORTAL_ROLES.PLACEMENT_ADMIN;

  const load = () => {
    setError('');
    portalApi
      .getDashboard()
      .then((res) => {
        setData({ drives: res.drives, applications: res.applications, cohort: res.cohort });
        if (isStaff && res.drives.length > 0 && !selectedDriveId) {
          setSelectedDriveId(res.drives[0].drive_id);
        }
      })
      .catch((err) => setError(err instanceof PortalApiError ? err.actionHint : 'Could not load dashboard.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [liveTick]);

  useEffect(() => {
    if (!isStaff || !selectedDriveId) return;
    portalApi
      .getDriveQueue(selectedDriveId)
      .then((q) => setQueueInfo(q))
      .catch(() => setQueueInfo(null));
    portalApi
      .previewRanking({ drive_id: selectedDriveId, constraints: { top_k: 5 } })
      .then((r) => setShortlist(r))
      .catch(() => setShortlist(null));
  }, [isStaff, selectedDriveId, liveTick]);

  const openDrives = data ? data.drives.filter((d) => d.state === 'OPEN') : [];
  const totalSeats = openDrives.reduce((s, d) => s + (d.seats_total ?? d.seats), 0);
  const remainingSeats = openDrives.reduce((s, d) => s + d.seats, 0);
  const offersCount = data
    ? data.applications.filter((a) => a.state === 'OFFER_ISSUED').length
    : 0;
  const waitlistCount = data
    ? data.applications.filter((a) => a.state === 'WAITLISTED').length
    : 0;
  const attentionApps = data
    ? data.applications.filter((a) => a.state === 'COMPENSATION_REQUIRED')
    : [];

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>{isStaff ? 'Live Placement Operations' : 'Placement Overview'}</h1>
          <p className="sub">
            {isStaff
              ? 'Real-time overview of open drives, evaluation queues, seat availability, and alerts.'
              : 'Summary of active campus drives, your applications, and offers.'}
          </p>
        </div>
        {lastUpdated && <span className="sub">Last updated {lastUpdated}</span>}
      </div>

      {error && (
        <div className="alert-banner err" role="alert" style={{ marginBottom: '1rem' }}>
          {error}{' '}
          <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
            Retry
          </button>
        </div>
      )}

      {loading && !data ? (
        <div className="card">
          <div className="card-body">Loading overview…</div>
        </div>
      ) : (
        <>
          <div className="grid cols-4" style={{ marginBottom: '1.25rem' }}>
            <div className="kpi" onClick={() => onNavigate('/drives')} style={{ cursor: 'pointer' }}>
              <div className="label">Open Drives</div>
              <div className="val">{openDrives.length}</div>
            </div>
            <div
              className="kpi"
              onClick={() => onNavigate(isStaff ? '/rankings' : '/applications')}
              style={{ cursor: 'pointer' }}
            >
              <div className="label">{isStaff ? 'Total Applications' : 'My Applications'}</div>
              <div className="val">{data?.applications.length ?? 0}</div>
            </div>
            <div className="kpi">
              <div className="label">Seats Remaining</div>
              <div className="val">
                {remainingSeats}/{totalSeats}
              </div>
            </div>
            <div className="kpi">
              <div className="label">{isStaff ? 'Offers / Waitlist' : 'Offers Issued'}</div>
              <div className="val">
                {isStaff ? `${offersCount} / ${waitlistCount}` : offersCount}
              </div>
            </div>
          </div>

          {isStaff && attentionApps.length > 0 && (
            <div className="alert-banner warn" role="alert" style={{ marginBottom: '1rem' }}>
              <b>Action needed:</b> {attentionApps.length} application(s) require offer retry or release in{' '}
              <a
                href="#/rankings"
                className="link"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/rankings');
                }}
              >
                Applicants &amp; Rankings
              </a>
              .
            </div>
          )}

          {isStaff && data && data.drives.length > 0 && (
            <div className="grid cols-2" style={{ marginBottom: '1.25rem' }}>
              <div className="card">
                <div className="card-head">
                  <h2>Evaluation Queue</h2>
                  <select
                    aria-label="Select drive for queue"
                    className="form-control"
                    style={{ maxWidth: 220 }}
                    value={selectedDriveId}
                    onChange={(e) => setSelectedDriveId(e.target.value)}
                  >
                    {data.drives.map((d) => (
                      <option key={d.drive_id} value={d.drive_id}>
                        {d.company}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="card-body">
                  {!queueInfo || queueInfo.items.length === 0 ? (
                    <p className="sub">No candidates currently queued for this drive.</p>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th scope="col">Pos</th>
                            <th scope="col">Student ID</th>
                            <th scope="col">Status</th>
                            <th scope="col">Est. Wait</th>
                          </tr>
                        </thead>
                        <tbody>
                          {queueInfo.items.slice(0, 8).map((item) => (
                            <tr key={String(item.request_id)}>
                              <td>#{String(item.queue_position)}</td>
                              <td>{String(item.student_id)}</td>
                              <td>{String(item.eligibility_result || item.state)}</td>
                              <td>{String(item.estimated_evaluation_time_ms)} ms</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              <div className="card">
                <div className="card-head">
                  <h2>Top Shortlist Preview</h2>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onNavigate('/rankings')}
                  >
                    Full Rankings
                  </button>
                </div>
                <div className="card-body">
                  {!shortlist || shortlist.ordered_candidates.length === 0 ? (
                    <p className="sub">No ranked candidates available for this drive.</p>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th scope="col">Rank</th>
                            <th scope="col">Student ID</th>
                            <th scope="col">Score</th>
                          </tr>
                        </thead>
                        <tbody>
                          {shortlist.ordered_candidates.slice(0, 5).map((c) => (
                            <tr key={c.student_id}>
                              <td>#{c.rank}</td>
                              <td>{c.student_id}</td>
                              <td>{c.score}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="card">
            <div className="card-head">
              <h2>Active Recruitment Drives</h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onNavigate('/drives')}
              >
                View all drives
              </button>
            </div>
            <div className="card-body table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Company</th>
                    <th scope="col">Role</th>
                    <th scope="col">Package</th>
                    <th scope="col">Seats</th>
                    <th scope="col">Min CGPA</th>
                    <th scope="col">Deadline</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {openDrives.slice(0, 5).map((d) => (
                    <tr key={d.drive_id}>
                      <td><b>{d.company}</b></td>
                      <td>{d.title || 'Campus Role'}</td>
                      <td>{d.package}</td>
                      <td>{d.seats}/{d.seats_total ?? d.seats}</td>
                      <td>{d.criteria.min_cgpa}</td>
                      <td>{formatDate(d.deadline)}</td>
                      <td><span className="badge badge-ok">{d.state}</span></td>
                    </tr>
                  ))}
                  {openDrives.length === 0 && (
                    <tr>
                      <td colSpan={7} className="sub">No open drives right now.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {!isStaff && data && data.applications.length > 0 && (
            <div className="card" style={{ marginTop: '1.25rem' }}>
              <div className="card-head">
                <h2>Recent Application Updates</h2>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onNavigate('/applications')}
                >
                  Open My Applications
                </button>
              </div>
              <div className="card-body table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Company</th>
                      <th scope="col">Status</th>
                      <th scope="col">Updated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.applications.slice(0, 5).map((a) => {
                      const d = data.drives.find((x) => x.drive_id === a.drive_id);
                      return (
                        <tr key={a.application_id}>
                          <td><b>{d ? d.company : 'Campus Drive'}</b></td>
                          <td><span className="badge badge-info">{friendlyStatus(a.state)}</span></td>
                          <td>{formatDate(a.updated_at || a.created_at)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
};

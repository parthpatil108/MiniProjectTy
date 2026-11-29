// Team D (UI): Drives list, Add/Edit drive form, confirmation dialogs, and staff applicant review.
import React, { useEffect, useState } from 'react';
import type {
  Application,
  Drive,
  RankedCandidate,
  StudentProfile,
} from '../../../shared/src/commonEnvelope';
import {
  ALLOWED_BRANCHES,
  PORTAL_ROLES,
  PortalApiError,
  SessionUser,
  formatDate,
  friendlyStatus,
  portalApi,
} from '../portalApi';

interface DriveFormState {
  company: string;
  title: string;
  package: string;
  location: string;
  description: string;
  seats: string;
  deadline: string;
  min_cgpa: string;
  max_backlogs: string;
  allowed_branches: string[];
  required_skill_tags: string;
}

const emptyForm = (): DriveFormState => ({
  company: '',
  title: '',
  package: '',
  location: '',
  description: '',
  seats: '1',
  deadline: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
  min_cgpa: '7.0',
  max_backlogs: '0',
  allowed_branches: ['CSE', 'IT'],
  required_skill_tags: '',
});

function checkEligibility(student: StudentProfile | null, drive: Drive): { ok: boolean; reason: string } {
  if (!student) return { ok: true, reason: '' };
  const c = drive.criteria;
  if (student.cgpa < c.min_cgpa) return { ok: false, reason: `Requires CGPA ${c.min_cgpa} or higher` };
  if (student.backlogs > c.max_backlogs) return { ok: false, reason: `Allows at most ${c.max_backlogs} backlog(s)` };
  if (c.allowed_branches.length > 0 && !c.allowed_branches.includes(student.branch)) {
    return { ok: false, reason: `Open to ${c.allowed_branches.join(', ')} branches` };
  }
  return { ok: true, reason: 'Meets academic criteria' };
}

export const DrivesView: React.FC<{ user: SessionUser }> = ({ user }) => {
  const isStaff = user.role === PORTAL_ROLES.FACULTY_TPO || user.role === PORTAL_ROLES.PLACEMENT_ADMIN;

  const [drives, setDrives] = useState<Drive[]>([]);
  const [studentProfile, setStudentProfile] = useState<StudentProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'CLOSED'>('ALL');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [editingDrive, setEditingDrive] = useState<Drive | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<DriveFormState>(emptyForm());
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [confirmAction, setConfirmAction] = useState<{
    type: 'delete' | 'close';
    drive: Drive;
  } | null>(null);

  const [detailDrive, setDetailDrive] = useState<Drive | null>(null);
  const [applicants, setApplicants] = useState<Application[]>([]);
  const [studentsById, setStudentsById] = useState<Record<string, StudentProfile>>({});
  const [rankingsByStudent, setRankingsByStudent] = useState<Record<string, RankedCandidate>>({});

  const load = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const dRes = await portalApi.getDrives();
      setDrives(dRes.drives);
      if (user.role === PORTAL_ROLES.STUDENT && user.student_id) {
        const sRes = await portalApi.getStudent(user.student_id);
        setStudentProfile(sRes.student);
      }
    } catch (err) {
      setErrorMsg(err instanceof PortalApiError ? err.actionHint : 'Could not load drives.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [user]);

  const openAdd = () => {
    setEditingDrive(null);
    setForm(emptyForm());
    setFormError('');
    setShowForm(true);
  };

  const openEdit = (d: Drive) => {
    setEditingDrive(d);
    setForm({
      company: d.company,
      title: d.title || '',
      package: d.package,
      location: d.location || '',
      description: d.description || '',
      seats: String(d.seats),
      deadline: d.deadline ? d.deadline.slice(0, 10) : '',
      min_cgpa: String(d.criteria.min_cgpa),
      max_backlogs: String(d.criteria.max_backlogs),
      allowed_branches: [...d.criteria.allowed_branches],
      required_skill_tags: d.criteria.required_skill_tags.join(', '),
    });
    setFormError('');
    setShowForm(true);
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const seatsNum = Number(form.seats);
    const cgpaNum = Number(form.min_cgpa);
    const backlogsNum = Number(form.max_backlogs);

    if (!form.company.trim() || !form.title.trim() || !form.package.trim()) {
      setFormError('Company name, role title, and package are required.');
      return;
    }
    if (!Number.isInteger(seatsNum) || seatsNum < 1) {
      setFormError('Seats must be at least 1.');
      return;
    }
    if (Number.isNaN(cgpaNum) || cgpaNum < 0 || cgpaNum > 10) {
      setFormError('Minimum CGPA must be between 0 and 10.');
      return;
    }
    if (!Number.isInteger(backlogsNum) || backlogsNum < 0) {
      setFormError('Maximum backlogs must be 0 or more.');
      return;
    }
    if (form.allowed_branches.length === 0) {
      setFormError('Select at least one allowed branch.');
      return;
    }

    const payload = {
      company: form.company.trim(),
      title: form.title.trim(),
      package: form.package.trim(),
      location: form.location.trim() || 'Campus',
      description: form.description.trim(),
      seats: seatsNum,
      deadline: form.deadline ? new Date(form.deadline).toISOString() : undefined,
      criteria: {
        min_cgpa: cgpaNum,
        max_backlogs: backlogsNum,
        allowed_branches: form.allowed_branches,
        min_attendance: 75,
        required_skill_tags: form.required_skill_tags
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      },
    };

    setSaving(true);
    try {
      if (editingDrive) {
        await portalApi.updateDrive(editingDrive.drive_id, {
          ...payload,
          expectedVersion: (editingDrive as Drive & { _version?: number })._version ?? editingDrive.version,
        });
        setStatusMsg(`Updated ${payload.company} – ${payload.title}.`);
      } else {
        await portalApi.createDrive(payload);
        setStatusMsg(`Created ${payload.company} – ${payload.title}.`);
      }
      setShowForm(false);
      await load();
    } catch (err) {
      setFormError(err instanceof PortalApiError ? err.actionHint : 'Could not save drive.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirm = async () => {
    if (!confirmAction) return;
    const { type, drive } = confirmAction;
    setConfirmAction(null);
    setStatusMsg('');
    setErrorMsg('');
    try {
      if (type === 'delete') {
        await portalApi.deleteDrive(drive.drive_id);
        setStatusMsg(`Deleted ${drive.company} – ${drive.title || 'drive'}.`);
      } else {
        const ver = (drive as Drive & { _version?: number })._version ?? drive.version;
        await portalApi.closeDrive(drive.drive_id, ver);
        setStatusMsg(`Closed ${drive.company} – ${drive.title || 'drive'}.`);
      }
      await load();
    } catch (err) {
      setErrorMsg(err instanceof PortalApiError ? err.actionHint : 'Action failed.');
    }
  };

  const handleReopen = async (drive: Drive) => {
    setStatusMsg('');
    setErrorMsg('');
    try {
      const ver = (drive as Drive & { _version?: number })._version ?? drive.version;
      await portalApi.reopenDrive(drive.drive_id, ver);
      setStatusMsg(`Reopened ${drive.company} – ${drive.title || 'drive'}.`);
      await load();
    } catch (err) {
      setErrorMsg(err instanceof PortalApiError ? err.actionHint : 'Could not reopen drive.');
    }
  };

  const openApplicants = async (drive: Drive) => {
    setDetailDrive(drive);
    setErrorMsg('');
    try {
      const [appsRes, stuRes, rnkRes] = await Promise.all([
        portalApi.getApplications(),
        portalApi.getStudents(),
        portalApi.computeRanking(drive.drive_id).catch(() => null),
      ]);
      setApplicants(appsRes.applications.filter((a) => a.drive_id === drive.drive_id));
      const sMap: Record<string, StudentProfile> = {};
      for (const s of stuRes.students) sMap[s.student_id] = s;
      setStudentsById(sMap);
      const rMap: Record<string, RankedCandidate> = {};
      if (rnkRes) {
        for (const c of rnkRes.ordered_candidates) rMap[c.student_id] = c;
      }
      setRankingsByStudent(rMap);
    } catch (err) {
      setErrorMsg(err instanceof PortalApiError ? err.actionHint : 'Could not load applicants.');
    }
  };

  const handleApply = async (drive: Drive) => {
    if (!user.student_id) return;
    setStatusMsg('');
    setErrorMsg('');
    try {
      await portalApi.submitApplication({
        student_id: user.student_id,
        drive_id: drive.drive_id,
        resume_version: 'v1',
        consent: true,
      });
      setStatusMsg(`Applied to ${drive.company} – ${drive.title || 'Campus Role'}.`);
    } catch (err) {
      setErrorMsg(err instanceof PortalApiError ? err.actionHint : 'Could not submit application.');
    }
  };

  const filteredDrives = drives.filter((d) => {
    if (statusFilter !== 'ALL' && d.state !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        d.company.toLowerCase().includes(q) ||
        (d.title || '').toLowerCase().includes(q) ||
        (d.location || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  if (detailDrive) {
    return (
      <div>
        <div className="page-header row between" style={{ marginBottom: '1.25rem' }}>
          <div>
            <h1>{detailDrive.company} — {detailDrive.title || 'Applicants'}</h1>
            <p className="sub">
              {detailDrive.package} · {detailDrive.location || 'Campus'} · {detailDrive.seats} seat(s) remaining · Deadline {formatDate(detailDrive.deadline)}
            </p>
          </div>
          <button className="btn btn-secondary" onClick={() => setDetailDrive(null)}>
            Back to drives
          </button>
        </div>

        {statusMsg && <div className="card" style={{ borderLeft: '4px solid var(--accent-emerald)', marginBottom: '1rem' }}>{statusMsg}</div>}
        {errorMsg && <div className="card form-error" style={{ marginBottom: '1rem' }}>{errorMsg}</div>}

        <div className="card">
          {applicants.length === 0 ? (
            <p className="muted">No students have applied to this drive yet.</p>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Student ID</th>
                  <th>Name</th>
                  <th>Branch</th>
                  <th>CGPA</th>
                  <th>Rank</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {applicants.map((a) => {
                  const st = studentsById[a.student_id];
                  const rnk = rankingsByStudent[a.student_id];
                  const nextState =
                    a.state === 'APPLIED'
                      ? 'SCREENING'
                      : a.state === 'SCREENING'
                        ? 'RULE_EVALUATED'
                        : a.state === 'RULE_EVALUATED'
                          ? 'SHORTLISTED'
                          : a.state === 'SHORTLISTED'
                            ? 'INTERVIEW_SCHEDULED'
                            : a.state === 'INTERVIEW_SCHEDULED'
                              ? 'SELECTED'
                              : a.state === 'SELECTED'
                                ? 'OFFER_ISSUED'
                                : null;
                  return (
                    <tr key={a.application_id}>
                      <td className="mono">{a.student_id}</td>
                      <td><b>{st?.name || a.student_id}</b></td>
                      <td>{st?.branch || '—'}</td>
                      <td>{st?.cgpa ?? '—'}</td>
                      <td>{rnk ? `#${rnk.rank}` : '—'}</td>
                      <td><span className="badge badge-info">{friendlyStatus(a.state)}</span></td>
                      <td>
                        {nextState && (
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              void portalApi
                                .transitionApplication(a.application_id, nextState, a.version)
                                .then(() => openApplicants(detailDrive))
                                .catch((err) =>
                                  setErrorMsg(err instanceof PortalApiError ? err.actionHint : 'Could not update status.'),
                                );
                            }}
                          >
                            Move to {friendlyStatus(nextState)}
                          </button>
                        )}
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
  }

  return (
    <div>
      <div className="page-header row between" style={{ marginBottom: '1.25rem', flexWrap: 'wrap', gap: '.75rem' }}>
        <div>
          <h1>Recruitment Drives</h1>
          <p className="sub">Active and closed campus placement drives.</p>
        </div>
        {isStaff && (
          <button className="btn btn-primary" onClick={openAdd}>
            Add drive
          </button>
        )}
      </div>

      {statusMsg && <div className="card" style={{ borderLeft: '4px solid var(--accent-emerald)', marginBottom: '1rem' }}>{statusMsg}</div>}
      {errorMsg && <div className="card form-error" style={{ marginBottom: '1rem' }}>{errorMsg}</div>}

      {confirmAction && (
        <div className="card" style={{ borderLeft: '4px solid var(--accent-rose)', marginBottom: '1rem' }}>
          <p style={{ marginBottom: '.75rem' }}>
            {confirmAction.type === 'delete'
              ? `Delete ${confirmAction.drive.company} – ${confirmAction.drive.title || 'drive'}? This cannot be undone.`
              : `Close ${confirmAction.drive.company} – ${confirmAction.drive.title || 'drive'}? Students will no longer be able to apply.`}
          </p>
          <div className="row" style={{ gap: '.5rem' }}>
            <button className="btn btn-danger btn-sm" onClick={() => void handleConfirm()}>
              Confirm
            </button>
            <button className="btn btn-secondary btn-sm" onClick={() => setConfirmAction(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {showForm && isStaff && (
        <div className="card" style={{ marginBottom: '1.25rem' }}>
          <h3 style={{ marginBottom: '.75rem' }}>{editingDrive ? 'Edit Drive' : 'Add Drive'}</h3>
          <form onSubmit={(e) => void submitForm(e)} noValidate>
            <div className="row" style={{ gap: '.75rem', flexWrap: 'wrap', marginBottom: '.75rem' }}>
              <div style={{ flex: 1, minWidth: 200 }}>
                <label className="form-label">Company name</label>
                <input
                  className="form-control"
                  value={form.company}
                  onChange={(e) => setForm({ ...form, company: e.target.value })}
                  required
                />
              </div>
              <div style={{ flex: 1, minWidth: 200 }}>
                <label className="form-label">Role title</label>
                <input
                  className="form-control"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  required
                />
              </div>
              <div style={{ width: 130 }}>
                <label className="form-label">Package (LPA)</label>
                <input
                  className="form-control"
                  placeholder="12 LPA"
                  value={form.package}
                  onChange={(e) => setForm({ ...form, package: e.target.value })}
                  required
                />
              </div>
              <div style={{ width: 150 }}>
                <label className="form-label">Location</label>
                <input
                  className="form-control"
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                />
              </div>
            </div>

            <div className="row" style={{ gap: '.75rem', flexWrap: 'wrap', marginBottom: '.75rem' }}>
              <div style={{ width: 100 }}>
                <label className="form-label">Seats</label>
                <input
                  className="form-control"
                  type="number"
                  min="1"
                  value={form.seats}
                  onChange={(e) => setForm({ ...form, seats: e.target.value })}
                />
              </div>
              <div style={{ width: 170 }}>
                <label className="form-label">Deadline</label>
                <input
                  className="form-control"
                  type="date"
                  value={form.deadline}
                  onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                />
              </div>
              <div style={{ width: 120 }}>
                <label className="form-label">Min CGPA</label>
                <input
                  className="form-control"
                  type="number"
                  step="0.1"
                  min="0"
                  max="10"
                  value={form.min_cgpa}
                  onChange={(e) => setForm({ ...form, min_cgpa: e.target.value })}
                />
              </div>
              <div style={{ width: 130 }}>
                <label className="form-label">Max backlogs</label>
                <input
                  className="form-control"
                  type="number"
                  min="0"
                  value={form.max_backlogs}
                  onChange={(e) => setForm({ ...form, max_backlogs: e.target.value })}
                />
              </div>
              <div style={{ flex: 1, minWidth: 200 }}>
                <label className="form-label">Required skills (comma separated)</label>
                <input
                  className="form-control"
                  placeholder="Python, SQL"
                  value={form.required_skill_tags}
                  onChange={(e) => setForm({ ...form, required_skill_tags: e.target.value })}
                />
              </div>
            </div>

            <div style={{ marginBottom: '.75rem' }}>
              <label className="form-label">Allowed branches</label>
              <div className="row" style={{ gap: '.75rem', flexWrap: 'wrap' }}>
                {ALLOWED_BRANCHES.map((b) => (
                  <label key={b} className="row" style={{ gap: '.3rem', alignItems: 'center' }}>
                    <input
                      type="checkbox"
                      checked={form.allowed_branches.includes(b)}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...form.allowed_branches, b]
                          : form.allowed_branches.filter((x) => x !== b);
                        setForm({ ...form, allowed_branches: next });
                      }}
                    />
                    <span>{b}</span>
                  </label>
                ))}
              </div>
            </div>

            <div style={{ marginBottom: '.75rem' }}>
              <label className="form-label">Description</label>
              <input
                className="form-control"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>

            {formError && <div className="form-error" style={{ marginBottom: '.5rem' }}>{formError}</div>}
            <div className="row" style={{ gap: '.5rem' }}>
              <button className="btn btn-primary btn-sm" type="submit" disabled={saving}>
                {saving ? 'Saving…' : 'Save drive'}
              </button>
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                onClick={() => setShowForm(false)}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="card row" style={{ gap: '.75rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
        <input
          className="form-control"
          style={{ flex: 1, minWidth: 200 }}
          placeholder="Search by company, role, or location"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="form-control"
          style={{ width: 160 }}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'OPEN' | 'CLOSED')}
        >
          <option value="ALL">All statuses</option>
          <option value="OPEN">Open</option>
          <option value="CLOSED">Closed</option>
        </select>
      </div>

      <div className="card">
        {loading ? (
          <p className="muted">Loading drives…</p>
        ) : filteredDrives.length === 0 ? (
          <p className="muted">No drives match your search.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Company &amp; Role</th>
                <th>Criteria</th>
                <th>Package</th>
                <th>Seats</th>
                <th>Deadline</th>
                <th>Status</th>
                <th>{isStaff ? 'Manage' : 'Eligibility & Action'}</th>
              </tr>
            </thead>
            <tbody>
              {filteredDrives.map((d) => {
                const elig = checkEligibility(studentProfile, d);
                const pastDeadline = d.deadline ? new Date(d.deadline).getTime() < Date.now() : false;
                const closedOrExpired = d.state !== 'OPEN' || pastDeadline || d.seats <= 0;
                return (
                  <tr key={d.drive_id}>
                    <td>
                      <b>{d.company}</b>
                      <div className="small muted">{d.title || 'Campus Role'}{d.location ? ` · ${d.location}` : ''}</div>
                    </td>
                    <td className="small">
                      CGPA ≥ {d.criteria.min_cgpa} · Backlogs ≤ {d.criteria.max_backlogs}
                      <div className="muted">{d.criteria.allowed_branches.join(', ')}</div>
                    </td>
                    <td>{d.package}</td>
                    <td>{d.seats}/{d.seats_total ?? d.seats}</td>
                    <td>{formatDate(d.deadline)}</td>
                    <td>
                      <span className={`badge ${d.state === 'OPEN' ? 'badge-open' : 'badge-closed'}`}>
                        {d.state === 'OPEN' ? 'Open' : 'Closed'}
                      </span>
                    </td>
                    <td>
                      {isStaff ? (
                        <div className="row" style={{ gap: '.35rem', flexWrap: 'wrap' }}>
                          <button className="btn btn-secondary btn-sm" onClick={() => void openApplicants(d)}>
                            Applicants
                          </button>
                          <button className="btn btn-secondary btn-sm" onClick={() => openEdit(d)}>
                            Edit
                          </button>
                          {d.state === 'OPEN' ? (
                            <button
                              className="btn btn-warn btn-sm"
                              onClick={() => setConfirmAction({ type: 'close', drive: d })}
                            >
                              Close
                            </button>
                          ) : (
                            <button className="btn btn-secondary btn-sm" onClick={() => void handleReopen(d)}>
                              Reopen
                            </button>
                          )}
                          <button
                            className="btn btn-outline-danger btn-sm"
                            onClick={() => setConfirmAction({ type: 'delete', drive: d })}
                          >
                            Delete
                          </button>
                        </div>
                      ) : (
                        <div className="row" style={{ gap: '.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                          <span
                            className={`badge ${elig.ok ? 'badge-eligible' : 'badge-not_eligible'}`}
                            title={elig.reason}
                          >
                            {elig.ok ? 'Eligible' : 'Not eligible'}
                          </span>
                          <button
                            className="btn btn-primary btn-sm"
                            disabled={closedOrExpired || !elig.ok}
                            title={
                              d.state !== 'OPEN'
                                ? 'Drive is closed'
                                : pastDeadline
                                  ? 'Deadline has passed'
                                  : d.seats <= 0
                                    ? 'No seats remaining'
                                    : !elig.ok
                                      ? elig.reason
                                      : 'Apply to this drive'
                            }
                            onClick={() => void handleApply(d)}
                          >
                            Apply
                          </button>
                          {!elig.ok && <span className="small muted">{elig.reason}</span>}
                        </div>
                      )}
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

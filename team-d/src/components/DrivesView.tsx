// Team D (UI): Drives list, student skill-match & eligibility check, consent apply modal, and staff Add/Edit/Close/Delete.
import React, { useEffect, useMemo, useState } from 'react';
import type {
  Application,
  Drive,
  PreferredSkillWeight,
  StudentProfile,
} from '../../../shared/src/commonEnvelope';
import {
  SKILL_CATALOG,
  type CanonicalSkill,
  getSkillDisplayName,
} from '../../../shared/src/skillCatalog';
import {
  ALLOWED_BRANCHES,
  PORTAL_ROLES,
  PortalApiError,
  SessionUser,
  formatDate,
  portalApi,
} from '../portalApi';
import { CheckIcon, XIcon } from './Icons';

interface StudentDriveEval {
  status: 'ELIGIBLE' | 'CONDITIONAL' | 'NOT_ELIGIBLE';
  reasons: string[];
  haveRequired: string[];
  missingRequired: string[];
  havePreferred: string[];
  missingPreferred: string[];
  matchPercent: number;
  checks: Array<{ label: string; ok: boolean; detail: string }>;
}

function evaluateDriveForStudent(student: StudentProfile | null, drive: Drive): StudentDriveEval | null {
  if (!student) return null;
  const owned = new Set((student.skills || []).map((s) => s.toLowerCase()));
  const c = drive.criteria;
  const req = c.required_skills ?? c.required_skill_tags ?? [];
  const pref = c.preferred_skills ?? [];
  const minAtt = c.min_attendance_percent ?? c.min_attendance ?? 0;
  const stuAtt = student.attendance_percent ?? student.attendance ?? 0;

  const haveRequired = req.filter((id) => owned.has(id.toLowerCase())).map(getSkillDisplayName);
  const missingRequired = req.filter((id) => !owned.has(id.toLowerCase())).map(getSkillDisplayName);
  const havePreferred = pref.filter((p) => owned.has(p.skill.toLowerCase())).map((p) => getSkillDisplayName(p.skill));
  const missingPreferred = pref.filter((p) => !owned.has(p.skill.toLowerCase())).map((p) => getSkillDisplayName(p.skill));

  const totalPrefW = pref.reduce((s, p) => s + (Number(p.weightage) || 0), 0);
  const matchedPrefW = pref
    .filter((p) => owned.has(p.skill.toLowerCase()))
    .reduce((s, p) => s + (Number(p.weightage) || 0), 0);
  const prefCov = totalPrefW > 0 ? Math.round((matchedPrefW / totalPrefW) * 100) : 100;
  const reqCov = req.length > 0 ? Math.round((haveRequired.length / req.length) * 100) : 100;
  const matchPercent = pref.length > 0 ? Math.round(reqCov * 0.6 + prefCov * 0.4) : reqCov;

  const okCgpa = student.cgpa >= c.min_cgpa;
  const okBacklogs = student.backlogs <= c.max_backlogs;
  const okBranch = c.allowed_branches.length === 0 || c.allowed_branches.includes(student.branch);
  const okAtt = stuAtt >= minAtt;
  const okSkills = missingRequired.length === 0;

  const reasons: string[] = [];
  if (!okCgpa) reasons.push(`Minimum CGPA ${c.min_cgpa} required (yours: ${student.cgpa}).`);
  if (!okBacklogs) reasons.push(`Maximum ${c.max_backlogs} backlogs allowed (yours: ${student.backlogs}).`);
  if (!okBranch) reasons.push(`Open to ${c.allowed_branches.join(', ')} (yours: ${student.branch}).`);
  if (!okAtt) reasons.push(`Minimum ${minAtt}% attendance required (yours: ${stuAtt}%).`);
  if (!okSkills) reasons.push(`You need ${missingRequired.join(', ')} for this drive.`);

  const hardPass = okCgpa && okBacklogs && okBranch && okAtt && okSkills;
  let status: StudentDriveEval['status'];
  if (!hardPass) status = 'NOT_ELIGIBLE';
  else if (prefCov < 50) {
    status = 'CONDITIONAL';
    reasons.push(`Recommended skills to strengthen: ${missingPreferred.join(', ')}.`);
  } else status = 'ELIGIBLE';

  return {
    status,
    reasons,
    haveRequired,
    missingRequired,
    havePreferred,
    missingPreferred,
    matchPercent,
    checks: [
      { label: 'CGPA', ok: okCgpa, detail: `${student.cgpa} (min ${c.min_cgpa})` },
      { label: 'Backlogs', ok: okBacklogs, detail: `${student.backlogs} (max ${c.max_backlogs})` },
      { label: 'Branch', ok: okBranch, detail: `${student.branch} (${c.allowed_branches.join(', ')})` },
      { label: 'Attendance', ok: okAtt, detail: `${stuAtt}% (min ${minAtt}%)` },
      {
        label: 'Required Skills',
        ok: okSkills,
        detail: okSkills ? 'All matched' : `Missing ${missingRequired.join(', ')}`,
      },
    ],
  };
}

function parsePackageLpa(pkg?: string): number {
  const m = String(pkg || '').match(/([\d.]+)/);
  return m ? Number(m[1]) : 0;
}

function daysUntil(iso?: string): number | null {
  if (!iso) return null;
  const diff = new Date(iso).getTime() - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

export const DrivesView: React.FC<{ user: SessionUser; onNavigate?: (path: string) => void }> = ({
  user,
  onNavigate,
}) => {
  const [drives, setDrives] = useState<Drive[]>([]);
  const [apps, setApps] = useState<Application[]>([]);
  const [student, setStudent] = useState<StudentProfile | null>(null);
  const [catalog, setCatalog] = useState<readonly CanonicalSkill[]>(SKILL_CATALOG);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'CLOSING_SOON' | 'CLOSED'>('ALL');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [skillFilter, setSkillFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'deadline' | 'package' | 'match'>('deadline');

  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  // Student apply modal state
  const [applyDrive, setApplyDrive] = useState<{ drive: Drive; evalInfo: StudentDriveEval | null } | null>(null);
  const [consent, setConsent] = useState(false);
  const [resumeLabel, setResumeLabel] = useState('v1.0');
  const [applying, setApplying] = useState(false);
  const [attemptKey, setAttemptKey] = useState('');

  // Staff Add / Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editDrive, setEditDrive] = useState<Drive | null>(null);
  const [company, setCompany] = useState('');
  const [title, setTitle] = useState('');
  const [pkg, setPkg] = useState('');
  const [location, setLocation] = useState('');
  const [seats, setSeats] = useState('2');
  const [minCgpa, setMinCgpa] = useState('7.0');
  const [maxBacklogs, setMaxBacklogs] = useState('0');
  const [minAtt, setMinAtt] = useState('75');
  const [deadline, setDeadline] = useState('2027-01-30');
  const [branches, setBranches] = useState<string[]>(['CSE', 'IT']);
  const [reqSkills, setReqSkills] = useState<string[]>(['java', 'sql', 'oop']);
  const [prefSkills, setPrefSkills] = useState<PreferredSkillWeight[]>([
    { skill: 'dbms', weightage: 50 },
    { skill: 'testing', weightage: 50 },
  ]);
  const [confirmAction, setConfirmAction] = useState<{
    kind: 'close' | 'reopen' | 'delete';
    drive: Drive;
  } | null>(null);

  const isStaff =
    user.role === PORTAL_ROLES.FACULTY_TPO || user.role === PORTAL_ROLES.PLACEMENT_ADMIN;

  const load = () => {
    setLoading(true);
    setError('');
    Promise.all([
      portalApi.getDrives(),
      portalApi.getApplications(),
      portalApi.getSkills().catch(() => SKILL_CATALOG),
      user.student_id ? portalApi.getStudent(user.student_id).catch(() => null) : Promise.resolve(null),
    ])
      .then(([dRes, aRes, skills, sRes]) => {
        setDrives(dRes.drives);
        setApps(aRes.applications);
        setCatalog(skills);
        if (sRes?.student) {
          setStudent(sRes.student);
          setResumeLabel(sRes.student.resume_version || 'v1.0');
        }
      })
      .catch((err) => setError(err instanceof PortalApiError ? err.actionHint : 'Could not load drives.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [user.student_id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setApplyDrive(null);
        setFormOpen(false);
        setConfirmAction(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const appliedMap = useMemo(() => {
    const m = new Map<string, Application>();
    for (const a of apps) {
      if (a.state !== 'WITHDRAWN') m.set(a.drive_id, a);
    }
    return m;
  }, [apps]);

  const filteredDrives = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = drives.filter((d) => {
      const days = daysUntil(d.deadline);
      if (statusFilter === 'OPEN' && d.state !== 'OPEN') return false;
      if (statusFilter === 'CLOSED' && d.state !== 'CLOSED') return false;
      if (statusFilter === 'CLOSING_SOON' && !(d.state === 'OPEN' && days !== null && days >= 0 && days <= 14)) {
        return false;
      }
      if (branchFilter !== 'ALL' && !d.criteria.allowed_branches.includes(branchFilter)) return false;
      if (skillFilter !== 'ALL') {
        const allSkills = [
          ...(d.criteria.required_skills ?? d.criteria.required_skill_tags ?? []),
          ...(d.criteria.preferred_skills ?? []).map((p) => p.skill),
        ].map((s) => s.toLowerCase());
        if (!allSkills.includes(skillFilter.toLowerCase())) return false;
      }
      if (!q) return true;
      return (
        d.company.toLowerCase().includes(q) ||
        (d.title || '').toLowerCase().includes(q) ||
        (d.location || '').toLowerCase().includes(q)
      );
    });
    return list.sort((a, b) => {
      if (sortBy === 'package') return parsePackageLpa(b.package) - parsePackageLpa(a.package);
      if (sortBy === 'match' && student) {
        const ea = evaluateDriveForStudent(student, a)?.matchPercent ?? 0;
        const eb = evaluateDriveForStudent(student, b)?.matchPercent ?? 0;
        return eb - ea;
      }
      return String(a.deadline || '').localeCompare(String(b.deadline || ''));
    });
  }, [drives, search, statusFilter, branchFilter, skillFilter, sortBy, student]);

  const openApplyModal = (drive: Drive, evalInfo: StudentDriveEval | null) => {
    setConsent(false);
    setResumeLabel(student?.resume_version || 'v1.0');
    setAttemptKey(crypto.randomUUID());
    setApplyDrive({ drive, evalInfo });
  };

  const confirmApply = async () => {
    if (!applyDrive || !user.student_id || !consent || applying) return;
    setApplying(true);
    setError('');
    setMsg('');
    try {
      await portalApi.submitApplication(
        {
          student_id: user.student_id,
          drive_id: applyDrive.drive.drive_id,
          resume_version: resumeLabel.trim() || 'v1.0',
          consent: true,
        },
        attemptKey,
      );
      setMsg(`Application submitted for ${applyDrive.drive.company}.`);
      setApplyDrive(null);
      load();
    } catch (err) {
      setError(err instanceof PortalApiError ? err.actionHint : 'Could not submit application.');
    } finally {
      setApplying(false);
    }
  };

  const openAdd = () => {
    setEditDrive(null);
    setCompany('');
    setTitle('');
    setPkg('');
    setLocation('Pune');
    setSeats('2');
    setMinCgpa('7.0');
    setMaxBacklogs('0');
    setMinAtt('75');
    setDeadline('2027-01-30');
    setBranches(['CSE', 'IT']);
    setReqSkills(['java', 'sql', 'oop']);
    setPrefSkills([
      { skill: 'dbms', weightage: 50 },
      { skill: 'testing', weightage: 50 },
    ]);
    setFormOpen(true);
  };

  const openEdit = (d: Drive) => {
    setEditDrive(d);
    setCompany(d.company);
    setTitle(d.title || '');
    setPkg(d.package);
    setLocation(d.location || '');
    setSeats(String(d.seats));
    setMinCgpa(String(d.criteria.min_cgpa));
    setMaxBacklogs(String(d.criteria.max_backlogs));
    setMinAtt(String(d.criteria.min_attendance_percent ?? d.criteria.min_attendance ?? 75));
    setDeadline(d.deadline ? d.deadline.slice(0, 10) : '2027-01-30');
    setBranches(d.criteria.allowed_branches);
    setReqSkills(d.criteria.required_skills ?? d.criteria.required_skill_tags ?? []);
    setPrefSkills(d.criteria.preferred_skills ?? []);
    setFormOpen(true);
  };

  const saveDrive = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMsg('');
    if (prefSkills.length > 0) {
      const sum = prefSkills.reduce((s, p) => s + Number(p.weightage || 0), 0);
      if (Math.abs(sum - 100) > 0.01) {
        setError(`Preferred skill weights must sum to 100 (currently ${sum}).`);
        return;
      }
    }
    const payload = {
      company: company.trim(),
      title: title.trim(),
      package: pkg.trim(),
      location: location.trim(),
      seats: Number(seats),
      deadline: `${deadline}T18:00:00.000Z`,
      criteria: {
        min_cgpa: Number(minCgpa),
        max_backlogs: Number(maxBacklogs),
        min_attendance: Number(minAtt),
        min_attendance_percent: Number(minAtt),
        allowed_branches: branches,
        required_skill_tags: reqSkills,
        required_skills: reqSkills,
        preferred_skills: prefSkills,
      },
      expectedVersion: editDrive?.version,
    };
    try {
      if (editDrive) {
        await portalApi.updateDrive(editDrive.drive_id, payload);
        setMsg(`Updated ${company} – ${title}.`);
      } else {
        await portalApi.createDrive(payload);
        setMsg(`Created drive for ${company} – ${title}.`);
      }
      setFormOpen(false);
      load();
    } catch (err) {
      setError(err instanceof PortalApiError ? err.actionHint : 'Could not save drive.');
    }
  };

  const runConfirmedAction = async () => {
    if (!confirmAction) return;
    const { kind, drive } = confirmAction;
    setError('');
    setMsg('');
    try {
      if (kind === 'close') {
        await portalApi.closeDrive(drive.drive_id, drive.version);
        setMsg(`Closed ${drive.company}.`);
      } else if (kind === 'reopen') {
        await portalApi.reopenDrive(drive.drive_id, drive.version);
        setMsg(`Reopened ${drive.company}.`);
      } else {
        await portalApi.deleteDrive(drive.drive_id);
        setMsg(`Deleted ${drive.company} – ${drive.title || 'drive'}.`);
      }
      setConfirmAction(null);
      load();
    } catch (err) {
      setConfirmAction(null);
      setError(err instanceof PortalApiError ? err.actionHint : 'Action failed.');
    }
  };

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>Recruitment Drives</h1>
          <p className="sub">
            {isStaff
              ? 'Create, update, close, or remove campus recruitment drives.'
              : 'Check your academic and skill match before applying to open campus drives.'}
          </p>
        </div>
        {isStaff && (
          <button id="add-drive-btn" type="button" className="btn btn-primary" onClick={openAdd}>
            Add drive
          </button>
        )}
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

      <div className="card" style={{ marginBottom: '1rem' }}>
        <div className="card-body">
          <div className="grid cols-4" style={{ gap: '.75rem' }}>
            <input
              aria-label="Search drives"
              className="form-control"
              placeholder="Search company, role, location…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              aria-label="Filter by status"
              className="form-control"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            >
              <option value="ALL">All statuses</option>
              <option value="OPEN">Open</option>
              <option value="CLOSING_SOON">Closing soon</option>
              <option value="CLOSED">Closed</option>
            </select>
            <select
              aria-label="Filter by branch"
              className="form-control"
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
            >
              <option value="ALL">All branches</option>
              {ALLOWED_BRANCHES.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
            <div className="row" style={{ gap: '.5rem' }}>
              <select
                aria-label="Filter by skill"
                className="form-control"
                value={skillFilter}
                onChange={(e) => setSkillFilter(e.target.value)}
              >
                <option value="ALL">All skills</option>
                {catalog.map((sk) => (
                  <option key={sk.id} value={sk.id}>{sk.name}</option>
                ))}
              </select>
              <select
                aria-label="Sort drives"
                className="form-control"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              >
                <option value="deadline">Sort: Deadline</option>
                <option value="package">Sort: Package</option>
                {!isStaff && <option value="match">Sort: Skill Match</option>}
              </select>
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-body table-wrap">
          {loading ? (
            <p className="sub">Loading drives…</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th scope="col">Company &amp; Role</th>
                  <th scope="col">Criteria &amp; Skills</th>
                  <th scope="col">Package</th>
                  <th scope="col">Seats</th>
                  <th scope="col">Deadline</th>
                  <th scope="col">Status</th>
                  <th scope="col">{isStaff ? 'Manage' : 'Eligibility & Action'}</th>
                </tr>
              </thead>
              <tbody>
                {filteredDrives.map((d) => {
                  const evalInfo = !isStaff ? evaluateDriveForStudent(student, d) : null;
                  const existingApp = appliedMap.get(d.drive_id);
                  const days = daysUntil(d.deadline);
                  const req = d.criteria.required_skills ?? d.criteria.required_skill_tags ?? [];
                  return (
                    <tr key={d.drive_id}>
                      <td>
                        <b>{d.company}</b>
                        <div className="sub">{d.title || 'Campus Role'} · {d.location || 'India'}</div>
                      </td>
                      <td>
                        <div className="sub">
                          CGPA ≥ {d.criteria.min_cgpa} · Backlogs ≤ {d.criteria.max_backlogs} · {d.criteria.allowed_branches.join(', ')}
                        </div>
                        <div className="sub" style={{ marginTop: '.2rem' }}>
                          Required: {req.map(getSkillDisplayName).join(', ') || 'None'}
                        </div>
                        {evalInfo && (
                          <div style={{ marginTop: '.4rem', maxWidth: 260 }}>
                            <div className="row between" style={{ fontSize: '.75rem', marginBottom: '.15rem' }}>
                              <span>Skill match</span>
                              <b>{evalInfo.matchPercent}%</b>
                            </div>
                            <div className="skill-bar">
                              <div className="skill-bar-fill" style={{ width: `${evalInfo.matchPercent}%` }} />
                            </div>
                            {evalInfo.haveRequired.length > 0 && (
                              <div className="sub" style={{ fontSize: '.74rem', marginTop: '.2rem' }}>
                                Skills you have: {evalInfo.haveRequired.join(', ')}
                              </div>
                            )}
                            {evalInfo.missingRequired.length > 0 && (
                              <div className="sub" style={{ fontSize: '.74rem', color: 'var(--accent-rose)' }}>
                                Skills you&apos;re missing: {evalInfo.missingRequired.join(', ')}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td><b>{d.package}</b></td>
                      <td>{d.seats}/{d.seats_total ?? d.seats}</td>
                      <td>
                        {formatDate(d.deadline)}
                        {days !== null && days >= 0 && days <= 14 && d.state === 'OPEN' && (
                          <div className="badge badge-warn" style={{ marginTop: '.2rem' }}>
                            Closing in {days}d
                          </div>
                        )}
                      </td>
                      <td>
                        <span className={`badge ${d.state === 'OPEN' ? 'badge-ok' : 'badge-warn'}`}>
                          {d.state}
                        </span>
                      </td>
                      <td>
                        {isStaff ? (
                          <div className="row" style={{ gap: '.35rem', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => onNavigate?.('/rankings')}
                            >
                              Applicants
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => openEdit(d)}
                            >
                              Edit
                            </button>
                            {d.state === 'OPEN' ? (
                              <button
                                type="button"
                                className="btn btn-warn btn-sm"
                                onClick={() => setConfirmAction({ kind: 'close', drive: d })}
                              >
                                Close
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => setConfirmAction({ kind: 'reopen', drive: d })}
                              >
                                Reopen
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-outline-danger btn-sm"
                              onClick={() => setConfirmAction({ kind: 'delete', drive: d })}
                            >
                              Delete
                            </button>
                          </div>
                        ) : existingApp ? (
                          <span className="badge badge-info">Applied</span>
                        ) : d.state !== 'OPEN' || d.seats <= 0 ? (
                          <span className="sub">Closed</span>
                        ) : evalInfo?.status === 'NOT_ELIGIBLE' ? (
                          <div>
                            <span className="badge badge-err">Not eligible</span>
                            <div className="sub" style={{ fontSize: '.76rem', marginTop: '.25rem' }}>
                              {evalInfo.reasons[0]}
                            </div>
                          </div>
                        ) : (
                          <div>
                            <span
                              className={`badge ${evalInfo?.status === 'CONDITIONAL' ? 'badge-warn' : 'badge-ok'}`}
                              style={{ marginBottom: '.35rem', display: 'inline-block' }}
                            >
                              {evalInfo?.status === 'CONDITIONAL' ? 'Conditional' : 'Eligible'}
                            </span>
                            <div>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => openApplyModal(d, evalInfo)}
                              >
                                Apply
                              </button>
                            </div>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filteredDrives.length === 0 && (
                  <tr>
                    <td colSpan={7} className="sub">No drives match your filters.</td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {applyDrive && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="apply-modal-title"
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
          <div className="card" style={{ maxWidth: 520, width: '100%' }}>
            <div className="card-body">
              <h2 id="apply-modal-title" style={{ marginTop: 0 }}>
                Apply to {applyDrive.drive.company}
              </h2>
              <p className="sub">{applyDrive.drive.title} · {applyDrive.drive.package}</p>

              {applyDrive.evalInfo && (
                <div style={{ margin: '.75rem 0' }}>
                  {applyDrive.evalInfo.checks.map((chk) => (
                    <div key={chk.label} className="row between" style={{ padding: '.25rem 0', fontSize: '.85rem' }}>
                      <span>
                        {chk.ok ? <CheckIcon size={14} /> : <XIcon size={14} />} {chk.label}
                      </span>
                      <span className="sub">{chk.detail}</span>
                    </div>
                  ))}
                  {applyDrive.evalInfo.status === 'CONDITIONAL' && (
                    <div className="alert-banner warn" style={{ marginTop: '.5rem' }}>
                      Conditional match: improve preferred skills ({applyDrive.evalInfo.missingPreferred.join(', ')}) to strengthen your ranking.
                    </div>
                  )}
                </div>
              )}

              <div className="form-group" style={{ marginTop: '.75rem' }}>
                <label htmlFor="apply-resume" className="form-label">Resume version</label>
                <input
                  id="apply-resume"
                  className="form-control"
                  value={resumeLabel}
                  onChange={(e) => setResumeLabel(e.target.value)}
                />
              </div>

              <label className="row" style={{ gap: '.5rem', alignItems: 'center', marginTop: '.75rem', cursor: 'pointer' }}>
                <input
                  id="apply-consent"
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                />
                <span style={{ fontSize: '.85rem' }}>
                  I confirm my academic details are accurate and consent to apply for this drive.
                </span>
              </label>

              <div className="row" style={{ gap: '.5rem', justifyContent: 'flex-end', marginTop: '1rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setApplyDrive(null)}
                >
                  Cancel
                </button>
                <button
                  id="confirm-apply-btn"
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!consent || applying}
                  onClick={() => void confirmApply()}
                >
                  {applying ? 'Submitting…' : 'Confirm & Submit'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {formOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="drive-form-title"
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
          <div className="card" style={{ maxWidth: 640, width: '100%', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="card-body">
              <h2 id="drive-form-title" style={{ marginTop: 0 }}>
                {editDrive ? `Edit ${editDrive.company}` : 'Add Recruitment Drive'}
              </h2>
              <form onSubmit={(e) => void saveDrive(e)}>
                <div className="form-grid">
                  <div className="form-group">
                    <label htmlFor="drv-company" className="form-label">Company</label>
                    <input id="drv-company" className="form-control" value={company} onChange={(e) => setCompany(e.target.value)} required />
                  </div>
                  <div className="form-group">
                    <label htmlFor="drv-title" className="form-label">Role</label>
                    <input id="drv-title" className="form-control" value={title} onChange={(e) => setTitle(e.target.value)} required />
                  </div>
                  <div className="form-group">
                    <label htmlFor="drv-pkg" className="form-label">Package</label>
                    <input id="drv-pkg" className="form-control" value={pkg} onChange={(e) => setPkg(e.target.value)} placeholder="12 LPA" required />
                  </div>
                  <div className="form-group">
                    <label htmlFor="drv-loc" className="form-label">Location</label>
                    <input id="drv-loc" className="form-control" value={location} onChange={(e) => setLocation(e.target.value)} />
                  </div>
                  <div className="form-group">
                    <label htmlFor="drv-seats" className="form-label">Seats</label>
                    <input id="drv-seats" className="form-control" type="number" min="1" value={seats} onChange={(e) => setSeats(e.target.value)} required />
                  </div>
                  <div className="form-group">
                    <label htmlFor="drv-cgpa" className="form-label">Minimum CGPA</label>
                    <input id="drv-cgpa" className="form-control" type="number" step="0.1" min="0" max="10" value={minCgpa} onChange={(e) => setMinCgpa(e.target.value)} required />
                  </div>
                  <div className="form-group">
                    <label htmlFor="drv-backlogs" className="form-label">Max backlogs</label>
                    <input id="drv-backlogs" className="form-control" type="number" min="0" value={maxBacklogs} onChange={(e) => setMaxBacklogs(e.target.value)} required />
                  </div>
                  <div className="form-group">
                    <label htmlFor="drv-att" className="form-label">Min attendance (%)</label>
                    <input id="drv-att" className="form-control" type="number" min="0" max="100" value={minAtt} onChange={(e) => setMinAtt(e.target.value)} required />
                  </div>
                  <div className="form-group">
                    <label htmlFor="drv-deadline" className="form-label">Deadline</label>
                    <input id="drv-deadline" className="form-control" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} required />
                  </div>
                </div>

                <div className="form-group" style={{ marginTop: '.75rem' }}>
                  <span className="form-label">Allowed branches</span>
                  <div className="skill-chips">
                    {ALLOWED_BRANCHES.map((b) => {
                      const active = branches.includes(b);
                      return (
                        <button
                          key={b}
                          type="button"
                          className={`skill-chip ${active ? 'selected' : ''}`}
                          onClick={() =>
                            setBranches((prev) =>
                              prev.includes(b) ? prev.filter((x) => x !== b) : [...prev, b],
                            )
                          }
                        >
                          {b}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="form-group" style={{ marginTop: '.75rem' }}>
                  <span className="form-label">Required skills ({reqSkills.length})</span>
                  <div className="skill-chips" style={{ maxHeight: 110, overflowY: 'auto' }}>
                    {catalog.map((sk) => {
                      const active = reqSkills.includes(sk.id);
                      return (
                        <button
                          key={sk.id}
                          type="button"
                          className={`skill-chip ${active ? 'selected' : ''}`}
                          onClick={() =>
                            setReqSkills((prev) =>
                              prev.includes(sk.id) ? prev.filter((x) => x !== sk.id) : [...prev, sk.id],
                            )
                          }
                        >
                          {sk.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="row" style={{ gap: '.5rem', justifyContent: 'flex-end', marginTop: '1rem' }}>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setFormOpen(false)}>
                    Cancel
                  </button>
                  <button id="drv-save-btn" type="submit" className="btn btn-primary btn-sm">
                    {editDrive ? 'Save changes' : 'Create drive'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {confirmAction && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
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
              <h2 style={{ marginTop: 0 }}>
                {confirmAction.kind === 'delete'
                  ? `Delete ${confirmAction.drive.company}?`
                  : confirmAction.kind === 'close'
                    ? `Close ${confirmAction.drive.company}?`
                    : `Reopen ${confirmAction.drive.company}?`}
              </h2>
              <p className="sub">
                {confirmAction.kind === 'delete'
                  ? 'Drives with existing applications cannot be deleted.'
                  : confirmAction.kind === 'close'
                    ? 'Students will no longer be able to submit new applications.'
                    : 'Students will be able to apply again until the deadline.'}
              </p>
              <div className="row" style={{ gap: '.5rem', justifyContent: 'flex-end', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmAction(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${confirmAction.kind === 'delete' ? 'btn-danger' : 'btn-primary'}`}
                  onClick={() => void runConfirmedAction()}
                >
                  Confirm
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

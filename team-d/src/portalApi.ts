// Team D (UI): Browser HTTP helper that maps backend errors and statuses to plain-language messages.
import type {
  Application,
  Drive,
  EligibilityDecision,
  ErrorCode,
  RankingResult,
  StudentProfile,
  UserAccount,
  UserRole,
} from '../../shared/src/commonEnvelope';
import type { CanonicalSkill } from '../../shared/src/skillCatalog';

export function refCode(raw?: string | null): string {
  if (!raw) return '—';
  return String(raw).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase() || '—';
}

export const PORTAL_ROLES = {
  STUDENT: 'Student',
  FACULTY_TPO: 'Faculty_TPO',
  PLACEMENT_ADMIN: 'Placement_Admin',
} as const;

export const ALLOWED_BRANCHES = ['CSE', 'IT', 'ENTC', 'MECH', 'ELECTRICAL'] as const;

export const STATUS_LABELS: Record<string, string> = {
  APPLIED: 'Submitted',
  SCREENING: 'Under review',
  RULE_EVALUATED: 'Evaluated',
  SHORTLISTED: 'Shortlisted',
  INTERVIEW_SCHEDULED: 'Interview scheduled',
  SELECTED: 'Selected',
  OFFER_ISSUED: 'Offer issued',
  NOT_ELIGIBLE: 'Not eligible',
  WAITLISTED: 'Waitlisted',
  WITHDRAWN: 'Withdrawn',
  EXPIRED: 'Expired',
  COMPENSATION_REQUIRED: 'Processing',
};

export function friendlyStatus(state: string): string {
  return STATUS_LABELS[state] || state;
}

export function formatDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export interface SessionUser {
  user_id: string;
  role: UserRole;
  name: string;
  email: string;
  student_id: string | null;
}

export class PortalApiError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly status: number,
    public readonly actionHint: string,
  ) {
    super(message);
  }
}

const FRIENDLY_ERRORS: Record<string, string> = {
  UNAUTHORIZED: 'Your session has expired. Please sign in again.',
  ACCOUNT_DISABLED: 'This account is disabled. Please contact the placement cell.',
  FORBIDDEN: 'You do not have permission to perform this action.',
  NOT_FOUND: 'The requested item could not be found.',
  VERSION_MISMATCH: 'Someone else changed this record. Reload to see the latest version.',
  SLOT_UNAVAILABLE: 'No seats are remaining for this drive.',
  DRIVE_CLOSED: 'This drive is closed and no longer accepts applications.',
  LOCK_TIMEOUT: 'This item is busy right now. Please try again in a moment.',
  RATE_LIMITED: 'Too many requests. Please wait a moment before trying again.',
  UPSTREAM_UNAVAILABLE: "We can't reach the server right now. Please try again in a moment.",
};

export function mapErrorCodeToAction(code: ErrorCode, fallbackMsg: string): string {
  if (code === 'VALIDATION_ERROR' || code === 'STATE_CONFLICT' || code === 'RULE_CONFLICT') {
    return fallbackMsg || 'Please check your details and try again.';
  }
  return FRIENDLY_ERRORS[code] || 'Something went wrong. Please try again.';
}

const TOKEN_KEY = 'placement_jwt';
const USER_KEY = 'placement_user';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): SessionUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as SessionUser) : null;
  } catch {
    return null;
  }
}

export function setSession(token: string, user: SessionUser): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

let onExpiredHandler: (() => void) | null = null;
export function setSessionExpiredHandler(fn: () => void): void {
  onExpiredHandler = fn;
}

async function requestJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(url, { ...init, headers });
  } catch {
    throw new PortalApiError(
      'UPSTREAM_UNAVAILABLE',
      'Network error',
      502,
      "We can't reach the server right now. Please try again in a moment.",
    );
  }
  let json: { data?: T; error?: { code: ErrorCode; message: string } } = {};
  try {
    json = (await res.json()) as {
      data?: T;
      error?: { code: ErrorCode; message: string };
    };
  } catch {
    if (!res.ok) {
      throw new PortalApiError(
        'UPSTREAM_UNAVAILABLE',
        'Invalid server response',
        res.status,
        "We can't reach the server right now. Please try again in a moment.",
      );
    }
  }
  if (!res.ok || json.error) {
    const code = json.error?.code || 'INTERNAL_ERROR';
    const msg = json.error?.message || 'Request failed';
    if (url === '/api/v1/ui/session' && code === 'UNAUTHORIZED') {
      throw new PortalApiError(
        code,
        msg,
        res.status,
        'Incorrect email or password. Please check your details and try again.',
      );
    }
    if (code === 'UNAUTHORIZED' && url !== '/api/v1/ui/session') {
      clearSession();
      onExpiredHandler?.();
    }
    throw new PortalApiError(code, msg, res.status, mapErrorCodeToAction(code, msg));
  }
  return json.data as T;
}

export const portalApi = {
  login: async (email: string, password: string) => {
    const data = await requestJson<{ token: string; user: SessionUser }>('/api/v1/ui/session', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setSession(data.token, data.user);
    return data.user;
  },
  register: async (payload: {
    name: string;
    email: string;
    password: string;
    branch: string;
    cgpa: number;
    backlogs: number;
    attendance_percent?: number;
    skills?: string[];
  }) => {
    const data = await requestJson<{ token: string; user: SessionUser }>('/api/v1/ui/register', {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify(payload),
    });
    setSession(data.token, data.user);
    return data.user;
  },
  logout: async () => {
    await requestJson('/api/v1/ui/session', { method: 'DELETE' }).catch(() => {});
    clearSession();
  },
  getDashboard: () =>
    requestJson<{
      user: SessionUser;
      drives: Drive[];
      applications: Application[];
      cohort: { total_students: number } | null;
      freshness: string;
    }>('/api/v1/ui/dashboard'),
  getDrives: () => requestJson<{ drives: Drive[] }>('/api/v1/drives'),
  createDrive: (payload: Record<string, unknown>) =>
    requestJson<{ drive: Drive }>('/api/v1/drives', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateDrive: (id: string, payload: Record<string, unknown>) =>
    requestJson<{ drive: Drive }>(`/api/v1/drives/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  closeDrive: (id: string, expectedVersion?: number) =>
    requestJson<{ drive: Drive }>(`/api/v1/drives/${encodeURIComponent(id)}/close`, {
      method: 'POST',
      body: JSON.stringify({ expectedVersion }),
    }),
  reopenDrive: (id: string, expectedVersion?: number) =>
    requestJson<{ drive: Drive }>(`/api/v1/drives/${encodeURIComponent(id)}/reopen`, {
      method: 'POST',
      body: JSON.stringify({ expectedVersion }),
    }),
  deleteDrive: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/v1/drives/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  getStudents: () => requestJson<{ students: StudentProfile[] }>('/api/v1/students'),
  getStudent: (id: string) => requestJson<{ student: StudentProfile & { _version?: number } }>(`/api/v1/students/${encodeURIComponent(id)}`),
  updateStudent: (id: string, payload: Record<string, unknown>) =>
    requestJson<{ student: StudentProfile & { _version?: number } }>(`/api/v1/students/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getSkills: async () => {
    const data = await requestJson<{ skills: CanonicalSkill[] }>('/api/v1/skills');
    return data.skills;
  },
  getApplications: () => requestJson<{ applications: Application[] }>('/api/v1/applications'),
  getApplicationDetail: (id: string) =>
    requestJson<{
      application: Application & { _version?: number; ranking_status?: string };
      decision: EligibilityDecision | null;
      ranking: RankingResult | null;
      freshness: string;
      permissions: string[];
    }>(`/api/v1/ui/applications/${encodeURIComponent(id)}`),
  submitApplication: (
    payload: {
      student_id: string;
      drive_id: string;
      resume_version: string;
      consent: boolean;
    },
    idempotencyKey?: string,
  ) =>
    requestJson<{ application?: Application; application_id?: string; state?: string; queue_position?: number }>(
      '/api/v1/applications',
      {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey || crypto.randomUUID() },
        body: JSON.stringify(payload),
      },
    ),
  withdrawApplication: (id: string) =>
    requestJson(`/api/v1/applications/${encodeURIComponent(id)}/withdraw`, { method: 'POST' }),
  transitionApplication: (id: string, state: string, expectedVersion?: number) =>
    requestJson(`/internal/v1/applications/${encodeURIComponent(id)}/transition`, {
      method: 'POST',
      body: JSON.stringify({ state, expectedVersion }),
    }),
  commitOffer: (payload: { application_id: string; expectedVersion?: number; lease_id?: string }) =>
    requestJson('/internal/v1/offers/commit', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  compensateOffer: (payload: { application_id: string; lease_id?: string; reason?: string }) =>
    requestJson('/internal/v1/offers/compensate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  previewRanking: (payload: Record<string, unknown>) =>
    requestJson<RankingResult & { components_by_student?: Record<string, unknown> }>(
      '/api/v1/ui/rankings/preview',
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  computeRanking: (driveId: string, opts: Record<string, unknown> = {}) =>
    requestJson<RankingResult & { components_by_student?: Record<string, unknown> }>(
      '/api/v1/rankings/compute',
      {
        method: 'POST',
        body: JSON.stringify({ drive_id: driveId, algorithm: 'WEIGHTED_SCORE', ...opts }),
      },
    ),
  getDriveQueue: (driveId: string) =>
    requestJson<{ drive_id: string; policy: string; queue_depth: number; items: Array<Record<string, unknown>> }>(
      `/api/v1/drives/${encodeURIComponent(driveId)}/queue`,
    ),
  getReports: () => requestJson<Record<string, unknown>>('/api/v1/ui/reports/placement-performance'),
  getLocks: () =>
    requestJson<{ active_leases: Array<Record<string, unknown>>; detected_deadlocks: Array<Record<string, unknown>> }>(
      '/api/v1/locks',
    ),
  releaseLock: (leaseId: string) =>
    requestJson(`/internal/v1/locks/${encodeURIComponent(leaseId)}`, { method: 'DELETE' }),
  getEligibilityMetrics: () => requestJson<Record<string, unknown>>('/api/v1/eligibility/metrics'),
  switchQueuePolicy: (policy: string) =>
    requestJson<Record<string, unknown>>('/internal/v1/queue/policy', {
      method: 'POST',
      body: JSON.stringify({ policy }),
    }),
  evaluateRules: (driveId?: string) =>
    requestJson<Record<string, unknown>>('/internal/v1/rules/evaluate', {
      method: 'POST',
      body: JSON.stringify({ drive_id: driveId, compare_all: true }),
    }),
  analyseDeadlocks: () =>
    requestJson<Record<string, unknown>>('/internal/v1/deadlocks/analyse', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  getProfiles: () => requestJson<Record<string, unknown>>('/api/v1/profiles'),
  getRankingMetrics: () => requestJson<Record<string, unknown>>('/api/v1/metrics/ranking'),
  lookupShortlist: (key: string, driveId?: string) =>
    requestJson<Record<string, unknown>>(
      `/internal/v1/shortlist-index/${encodeURIComponent(key)}${driveId ? `?drive_id=${encodeURIComponent(driveId)}` : ''}`,
    ),
  invalidateShortlistCache: () =>
    requestJson<Record<string, unknown>>('/internal/v1/shortlist-cache/invalidate', { method: 'POST' }),
  analyseCohort: (payload: Record<string, unknown>) =>
    requestJson<Record<string, unknown>>('/api/v1/analytics/analyse', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  runIndexBenchmark: () =>
    requestJson<Record<string, unknown>>('/internal/v1/benchmarks/index-compare', { method: 'POST' }),
  verifyRecovery: () =>
    requestJson<Record<string, unknown>>('/internal/v1/recovery/verify', { method: 'POST' }),
  getActivity: () => requestJson<{ entries: Array<Record<string, unknown>> }>('/api/v1/audit'),
  getNotifications: () =>
    requestJson<{
      notifications: Array<{
        id: string;
        application_id: string;
        drive_id: string;
        company: string;
        role: string;
        state: string;
        lease_id: string | null;
        timestamp: string;
      }>;
    }>('/api/v1/ui/notifications'),
  getUsers: () => requestJson<{ users: UserAccount[] }>('/api/v1/users'),
  setUserStatus: (id: string, status: 'ACTIVE' | 'DISABLED') =>
    requestJson<{ user: UserAccount }>(`/api/v1/users/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
};

// Team D (UI): Browser HTTP helper that maps backend errors and statuses to plain-language messages.
import type {
  Application,
  Drive,
  ErrorCode,
  RankingResult,
  StudentProfile,
  UserAccount,
  UserRole,
} from '../../shared/src/commonEnvelope';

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
  UPSTREAM_UNAVAILABLE: 'The service is temporarily unavailable. Please try again shortly.',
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

  const res = await fetch(url, { ...init, headers });
  const json = (await res.json()) as {
    data?: T;
    error?: { code: ErrorCode; message: string };
  };
  if (!res.ok || json.error) {
    const code = json.error?.code || 'INTERNAL_ERROR';
    const msg = json.error?.message || 'Request failed';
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
  getApplications: () => requestJson<{ applications: Application[] }>('/api/v1/applications'),
  submitApplication: (payload: {
    student_id: string;
    drive_id: string;
    resume_version: string;
    consent: boolean;
  }) =>
    requestJson<{ application_id: string; state: string }>('/api/v1/applications', {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify(payload),
    }),
  withdrawApplication: (id: string) =>
    requestJson(`/api/v1/applications/${encodeURIComponent(id)}/withdraw`, { method: 'POST' }),
  transitionApplication: (id: string, state: string, expectedVersion?: number) =>
    requestJson(`/internal/v1/applications/${encodeURIComponent(id)}/transition`, {
      method: 'POST',
      body: JSON.stringify({ state, expectedVersion }),
    }),
  computeRanking: (driveId: string) =>
    requestJson<RankingResult>('/api/v1/rankings/compute', {
      method: 'POST',
      body: JSON.stringify({ drive_id: driveId, algorithm: 'WEIGHTED_SCORE' }),
    }),
  getActivity: () => requestJson<{ entries: Array<Record<string, unknown>> }>('/api/v1/audit'),
  getUsers: () => requestJson<{ users: UserAccount[] }>('/api/v1/users'),
  setUserStatus: (id: string, status: 'ACTIVE' | 'DISABLED') =>
    requestJson<{ user: UserAccount }>(`/api/v1/users/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
};

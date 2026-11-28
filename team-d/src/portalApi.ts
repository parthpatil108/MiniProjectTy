// Team D (UI): Fetch wrapper for BFF endpoints that maps every backend error code to a user action.
import type {
  Application,
  ApplicationState,
  Drive,
  ErrorCode,
  RankingResult,
  StudentProfile,
  UserRole,
} from '../../shared/src/commonEnvelope';

export const PORTAL_ROLES = {
  STUDENT: 'Student',
  FACULTY_TPO: 'Faculty_TPO',
  PLACEMENT_ADMIN: 'Placement_Admin',
} as const;

export const PORTAL_ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  IDEMPOTENCY_CONFLICT: 'IDEMPOTENCY_CONFLICT',
  RULE_CONFLICT: 'RULE_CONFLICT',
  STATE_CONFLICT: 'STATE_CONFLICT',
  VERSION_MISMATCH: 'VERSION_MISMATCH',
  SLOT_UNAVAILABLE: 'SLOT_UNAVAILABLE',
  LOCK_TIMEOUT: 'LOCK_TIMEOUT',
  RATE_LIMITED: 'RATE_LIMITED',
  UPSTREAM_UNAVAILABLE: 'UPSTREAM_UNAVAILABLE',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export const PORTAL_TRANSITIONS: Record<ApplicationState, readonly ApplicationState[]> = {
  APPLIED: ['SCREENING', 'WITHDRAWN'],
  SCREENING: ['RULE_EVALUATED', 'WITHDRAWN', 'EXPIRED'],
  RULE_EVALUATED: ['SHORTLISTED', 'NOT_ELIGIBLE', 'WAITLISTED', 'WITHDRAWN'],
  SHORTLISTED: ['INTERVIEW_SCHEDULED', 'WAITLISTED', 'WITHDRAWN', 'COMPENSATION_REQUIRED'],
  INTERVIEW_SCHEDULED: ['SELECTED', 'WAITLISTED', 'WITHDRAWN', 'COMPENSATION_REQUIRED'],
  SELECTED: ['OFFER_ISSUED', 'COMPENSATION_REQUIRED'],
  OFFER_ISSUED: [],
  NOT_ELIGIBLE: [],
  WAITLISTED: ['SHORTLISTED', 'EXPIRED', 'WITHDRAWN'],
  WITHDRAWN: [],
  EXPIRED: [],
  COMPENSATION_REQUIRED: ['SHORTLISTED', 'INTERVIEW_SCHEDULED', 'SELECTED'],
};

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

/** Map every doc 01 §1.2 error code to a distinct, testable UI action/message. */
export function mapErrorCodeToAction(code: ErrorCode, fallbackMsg: string): string {
  switch (code) {
    case PORTAL_ERROR_CODES.VALIDATION_ERROR:
      return `Check your input fields: ${fallbackMsg}`;
    case PORTAL_ERROR_CODES.UNAUTHORIZED:
      return 'Your session has expired. Please sign in again.';
    case PORTAL_ERROR_CODES.FORBIDDEN:
      return 'Your role does not have permission for this action.';
    case PORTAL_ERROR_CODES.NOT_FOUND:
      return 'The requested record could not be found.';
    case PORTAL_ERROR_CODES.IDEMPOTENCY_CONFLICT:
      return 'This submission key was already used with different details. Refresh and retry.';
    case PORTAL_ERROR_CODES.RULE_CONFLICT:
      return `Eligibility rules rejected this request: ${fallbackMsg}`;
    case PORTAL_ERROR_CODES.STATE_CONFLICT:
      return 'This action is not valid from the current application state.';
    case PORTAL_ERROR_CODES.VERSION_MISMATCH:
      return 'The record was updated by another user. Reload to get the latest version.';
    case PORTAL_ERROR_CODES.SLOT_UNAVAILABLE:
      return 'No remaining seats or interview slots are available for this drive.';
    case PORTAL_ERROR_CODES.LOCK_TIMEOUT:
      return 'Resource is busy due to concurrent updates. Please retry in a moment.';
    case PORTAL_ERROR_CODES.RATE_LIMITED:
      return 'Too many requests. Please wait briefly before retrying.';
    case PORTAL_ERROR_CODES.UPSTREAM_UNAVAILABLE:
      return 'A downstream placement service is temporarily unavailable.';
    default:
      return fallbackMsg || 'An unexpected system error occurred.';
  }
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

async function requestJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-API-Version': 'v1',
    ...(init.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(url, { ...init, headers });
  const json = (await res.json()) as {
    data?: T;
    error?: { code: ErrorCode; message: string };
  };
  if (!res.ok || json.error) {
    const code = json.error?.code || PORTAL_ERROR_CODES.INTERNAL_ERROR;
    const msg = json.error?.message || `HTTP ${res.status}`;
    if (code === PORTAL_ERROR_CODES.UNAUTHORIZED) clearSession();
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
  logout: async () => {
    await requestJson('/api/v1/ui/session', { method: 'DELETE' }).catch(() => {});
    clearSession();
  },
  getDashboard: () =>
    requestJson<{
      user: SessionUser;
      drives: Drive[];
      applications: Application[];
      cohort: {
        total_students: number;
        by_branch: Record<string, { count: number; avgCgpa: number }>;
        top_skills: Array<{ skill: string; count: number }>;
      } | null;
      eligibility_metrics: Record<string, unknown> | null;
      freshness: string;
      alerts: string[];
      permissions: string[];
    }>('/api/v1/ui/dashboard'),
  getDrives: () => requestJson<{ drives: Drive[] }>('/api/v1/drives'),
  getStudents: () => requestJson<{ students: StudentProfile[] }>('/api/v1/students'),
  getStudent: (id: string) => requestJson<{ student: StudentProfile }>(`/api/v1/students/${id}`),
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
    requestJson(`/api/v1/applications/${id}/withdraw`, { method: 'POST' }),
  transitionApplication: (id: string, state: string, expectedVersion?: number) =>
    requestJson(`/internal/v1/applications/${id}/transition`, {
      method: 'POST',
      body: JSON.stringify({ state, expectedVersion }),
    }),
  computeRanking: (driveId: string, algorithm = 'WEIGHTED_SCORE') =>
    requestJson<RankingResult>('/api/v1/rankings/compute', {
      method: 'POST',
      body: JSON.stringify({ drive_id: driveId, algorithm }),
    }),
  getAudit: () => requestJson<{ entries: Array<Record<string, unknown>> }>('/api/v1/audit'),
  getPerformanceReport: () => requestJson<Record<string, unknown>>('/api/v1/reports/placement-performance'),
  verifyRecovery: () => requestJson<Record<string, unknown>>('/internal/v1/recovery/verify', { method: 'POST' }),
};

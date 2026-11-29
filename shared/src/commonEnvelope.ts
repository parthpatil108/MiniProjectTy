// Shared domain types, role/state constants, JWT helpers, and plain console logger used by all four teams.
import crypto from 'node:crypto';
import { v4 as uuidv4, validate as uuidValidate } from 'uuid';

export const API_VERSION = 'v1';

export const STUDENT_ID_REGEX = /^[0-9]{7}$/;
export const STUDENT_EMAIL_REGEX = /^[0-9]{7}@ritindia\.edu$/;
export const ALLOWED_BRANCHES = ['CSE', 'IT', 'ENTC', 'MECH', 'ELECTRICAL'] as const;

export const ROLES = {
  STUDENT: 'Student',
  FACULTY_TPO: 'Faculty_TPO',
  PLACEMENT_ADMIN: 'Placement_Admin',
} as const;

export type UserRole = (typeof ROLES)[keyof typeof ROLES];

export const APPLICATION_STATES = {
  APPLIED: 'APPLIED',
  SCREENING: 'SCREENING',
  RULE_EVALUATED: 'RULE_EVALUATED',
  SHORTLISTED: 'SHORTLISTED',
  INTERVIEW_SCHEDULED: 'INTERVIEW_SCHEDULED',
  SELECTED: 'SELECTED',
  OFFER_ISSUED: 'OFFER_ISSUED',
  NOT_ELIGIBLE: 'NOT_ELIGIBLE',
  WAITLISTED: 'WAITLISTED',
  WITHDRAWN: 'WITHDRAWN',
  EXPIRED: 'EXPIRED',
  COMPENSATION_REQUIRED: 'COMPENSATION_REQUIRED',
} as const;

export type ApplicationState = (typeof APPLICATION_STATES)[keyof typeof APPLICATION_STATES];

/** Authoritative state transition table (doc 01 §1.4). */
export const VALID_TRANSITIONS: Record<ApplicationState, readonly ApplicationState[]> = {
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

export const DRIVE_STATES = {
  DRAFT: 'DRAFT',
  OPEN: 'OPEN',
  CLOSED: 'CLOSED',
  ARCHIVED: 'ARCHIVED',
} as const;

export type DriveState = (typeof DRIVE_STATES)[keyof typeof DRIVE_STATES];

export const ELIGIBILITY_RESULTS = {
  ELIGIBLE: 'ELIGIBLE',
  CONDITIONAL: 'CONDITIONAL',
  NOT_ELIGIBLE: 'NOT_ELIGIBLE',
} as const;

export type EligibilityResult = (typeof ELIGIBILITY_RESULTS)[keyof typeof ELIGIBILITY_RESULTS];

export type RuleChainingStrategy = 'DECISION_TREE' | 'SEQUENTIAL_AND' | 'WEIGHTED_PRIORITY';
export type QueuePolicy = 'FIFO' | 'CIRCULAR' | 'PRIORITY' | 'HEAP';
export type RankingAlgorithm = 'WEIGHTED_SCORE' | 'HEAP_TOPK' | 'MERGE_SORT';

export const ERROR_CODES = {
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
  ACCOUNT_DISABLED: 'ACCOUNT_DISABLED',
  DRIVE_CLOSED: 'DRIVE_CLOSED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export const ERROR_HTTP_STATUS: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  IDEMPOTENCY_CONFLICT: 409,
  RULE_CONFLICT: 409,
  STATE_CONFLICT: 409,
  VERSION_MISMATCH: 409,
  SLOT_UNAVAILABLE: 409,
  LOCK_TIMEOUT: 423,
  RATE_LIMITED: 429,
  UPSTREAM_UNAVAILABLE: 502,
  ACCOUNT_DISABLED: 403,
  DRIVE_CLOSED: 409,
  INTERNAL_ERROR: 500,
};

export interface ErrorDetail {
  field?: string;
  reason: string;
  message?: string;
}

export interface ResponseMeta {
  correlation_id: string;
  api_version: string;
  timestamp: string;
}

export interface ApiSuccessEnvelope<T = unknown> {
  data: T;
  meta: ResponseMeta;
}

export interface ApiErrorEnvelope {
  error: {
    code: ErrorCode;
    message: string;
    details: ErrorDetail[];
  };
  meta: ResponseMeta;
}

export interface StudentProfile {
  student_id: string;
  name: string;
  email: string;
  branch: string;
  cgpa: number;
  backlogs: number;
  attendance: number;
  attendance_percent?: number;
  project_score?: number;
  resume_version?: string;
  year?: number;
  skills: string[];
  academic_verified: boolean;
  phone?: string;
  about?: string;
  version?: number;
  created_at?: string;
  updated_at?: string;
}

export interface PreferredSkillWeight {
  skill: string;
  weightage: number;
}

export interface DriveCriteria {
  min_cgpa: number;
  max_backlogs: number;
  allowed_branches: string[];
  min_attendance: number;
  min_attendance_percent?: number;
  required_skill_tags: string[];
  required_skills?: string[];
  preferred_skills?: PreferredSkillWeight[];
}

export interface Drive {
  drive_id: string;
  company: string;
  title?: string;
  criteria: DriveCriteria;
  criteria_version?: number;
  seats: number;
  seats_total?: number;
  package: string;
  location?: string;
  deadline?: string;
  description?: string;
  state: DriveState;
  version: number;
  created_at?: string;
  updated_at?: string;
}

export interface UserAccount {
  user_id: string;
  email: string;
  role: UserRole;
  student_id: string | null;
  display_name: string;
  status: 'ACTIVE' | 'DISABLED';
  created_at: string;
}

export interface Application {
  application_id: string;
  student_id: string;
  drive_id: string;
  resume_version: string;
  consent: boolean;
  idempotency_key: string;
  state: ApplicationState;
  version: number;
  decision_id: string | null;
  ranking_id: string | null;
  lease_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface EligibilityRequest {
  request_id: string;
  application_id: string;
  student_id: string;
  drive_id: string;
  rule_set_version: string;
  priority: 'NORMAL' | 'HIGH';
  submitted_at: string;
}

export interface EligibilityDecision {
  decision_id: string;
  request_id: string;
  eligibility_result: EligibilityResult;
  failed_rules: string[];
  rule_set_version: string;
  lease_id: string | null;
  decision_metrics: {
    evaluation_time_ms: number;
    queue_wait_ms: number;
  };
}

export interface RankingRequest {
  ranking_id_request: string;
  drive_id: string;
  graph_version: string;
  algorithm: RankingAlgorithm;
  constraints: Record<string, unknown>;
}

export interface RankedCandidate {
  student_id: string;
  score: number;
  rank: number;
}

export interface RankingResult {
  ranking_id: string;
  ordered_candidates: RankedCandidate[];
  total_score: number;
  algorithm: string;
  graph_version: string;
  tie_break_rule: string;
  explored_candidate_count: number;
}

export interface DashboardAggregate {
  application: Partial<Application>;
  decision: EligibilityDecision | null;
  ranking: RankingResult | null;
  freshness: string;
  alerts: string[];
  permissions: string[];
}

export interface TokenPayload {
  sub: string;
  role: UserRole;
  name: string;
  email: string;
  student_id: string | null;
  iat: number;
  exp: number;
}

export function log(
  service: string,
  level: 'info' | 'warn' | 'error',
  message: string,
  correlationId?: string,
  extra?: unknown,
): void {
  if (process.env.NODE_ENV === 'test') return;
  const line = `[${new Date().toISOString()}] [${service}] [${level.toUpperCase()}]${correlationId ? ` [cid=${correlationId}]` : ''} ${message}`;
  if (extra !== undefined) console.log(line, extra);
  else console.log(line);
}

export function resolveCorrelationId(headerValue?: string | string[]): string {
  const candidate = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (candidate && uuidValidate(candidate)) return candidate;
  return uuidv4();
}

export function getJwtSecret(): string {
  return process.env.JWT_SIGNING_SECRET || 'changeme';
}

export function signJwt(
  payload: Omit<TokenPayload, 'iat' | 'exp'>,
  ttlSeconds = Number(process.env.SESSION_TTL_SECONDS || 28800),
  secret = getJwtSecret(),
): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: TokenPayload = { ...payload, iat: now, exp: now + ttlSeconds };
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

export function verifyJwt(token: string, secret = getJwtSecret()): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

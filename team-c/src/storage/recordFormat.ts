// Team C (L5 Storage): Helpers that attach _id, _version, _createdAt, and _updatedAt to every record.
// Bumps _version on every update for optimistic concurrency control.
import { v4 as uuidv4 } from 'uuid';

export interface DbRecord extends Record<string, unknown> {
  _id: string;
  _version: number;
  _createdAt: string;
  _updatedAt: string;
}

export function createRecord(data: Record<string, unknown>, id?: string): DbRecord {
  const now = new Date().toISOString();
  return {
    ...data,
    _id: id || (typeof data._id === 'string' ? data._id : uuidv4()),
    _version: typeof data._version === 'number' ? data._version : 1,
    _createdAt: typeof data._createdAt === 'string' ? data._createdAt : now,
    _updatedAt: now,
  };
}

export function applyPatch(existing: DbRecord, patch: Record<string, unknown>): DbRecord {
  const now = new Date().toISOString();
  return {
    ...existing,
    ...patch,
    _id: existing._id,
    _version: existing._version + 1,
    _createdAt: existing._createdAt,
    _updatedAt: now,
  };
}

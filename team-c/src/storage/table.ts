// Team C (L5 Storage): Manages one JSON-backed table and keeps its Hash and B+Tree indexes in sync.
// Checks expectedVersion on updates/deletes and writes JSON files only at checkpoint.
import fs from 'node:fs';
import path from 'node:path';
import { VersionMismatchError } from '../../../shared/src/errorEnvelope';
import { INDEX_CONFIG } from '../config/indexConfig';
import { BPlusTree, IndexKey } from './indexes/bplustree';
import { HashIndex } from './indexes/hashIndex';
import { DbRecord, applyPatch, createRecord } from './recordFormat';

export class Table {
  public readonly name: string;
  public readonly filePath: string;
  public readonly rows = new Map<string, DbRecord>();
  public readonly hashIndexes = new Map<string, HashIndex>();
  public readonly btreeIndexes = new Map<string, BPlusTree>();

  constructor(name: string, dataDir: string) {
    this.name = name;
    this.filePath = path.join(dataDir, `${name}.json`);
    const cfg = INDEX_CONFIG[name] || { hash: [], bplustree: [] };
    for (const field of cfg.hash) {
      this.hashIndexes.set(field, new HashIndex(`${name}.${field}`));
    }
    for (const field of cfg.bplustree) {
      this.btreeIndexes.set(field, new BPlusTree(`${name}.${field}`, 5));
    }
  }

  loadFromDisk(): void {
    this.rows.clear();
    this._clearIndexes();
    if (!fs.existsSync(this.filePath)) return;
    const raw = fs.readFileSync(this.filePath, 'utf8').trim();
    if (!raw) return;
    const parsed = JSON.parse(raw) as DbRecord[];
    for (const rec of parsed) {
      this.rows.set(rec._id, rec);
      this._indexInsert(rec);
    }
  }

  checkpointToDisk(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${this.filePath}.tmp`;
    const list = Array.from(this.rows.values());
    fs.writeFileSync(tmpPath, JSON.stringify(list, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  getById(id: string): DbRecord | null {
    const rec = this.rows.get(id);
    return rec ? { ...rec } : null;
  }

  getAll(): DbRecord[] {
    return Array.from(this.rows.values()).map((r) => ({ ...r }));
  }

  insert(data: Record<string, unknown>, id?: string): DbRecord {
    const rec = createRecord(data, id);
    if (this.rows.has(rec._id)) {
      throw new Error(`Duplicate _id '${rec._id}' in table '${this.name}'`);
    }
    this.rows.set(rec._id, rec);
    this._indexInsert(rec);
    return { ...rec };
  }

  update(id: string, patch: Record<string, unknown>, expectedVersion?: number): DbRecord {
    const existing = this.rows.get(id);
    if (!existing) throw new Error(`Record '${id}' not found in table '${this.name}'`);
    if (expectedVersion !== undefined && existing._version !== expectedVersion) {
      throw new VersionMismatchError(this.name, expectedVersion, existing._version);
    }
    this._indexDelete(existing);
    const updated = applyPatch(existing, patch);
    this.rows.set(id, updated);
    this._indexInsert(updated);
    return { ...updated };
  }

  delete(id: string, expectedVersion?: number): DbRecord {
    const existing = this.rows.get(id);
    if (!existing) throw new Error(`Record '${id}' not found in table '${this.name}'`);
    if (expectedVersion !== undefined && existing._version !== expectedVersion) {
      throw new VersionMismatchError(this.name, expectedVersion, existing._version);
    }
    this._indexDelete(existing);
    this.rows.delete(id);
    return { ...existing };
  }

  /** Direct replay helper used only during WAL recovery */
  applyRecoveredRecord(op: 'INSERT' | 'UPDATE' | 'DELETE', id: string, record: DbRecord | null): void {
    const existing = this.rows.get(id);
    if (existing) this._indexDelete(existing);
    if (op === 'DELETE' || !record) {
      this.rows.delete(id);
    } else {
      this.rows.set(id, { ...record });
      this._indexInsert(record);
    }
  }

  private _clearIndexes(): void {
    for (const field of this.hashIndexes.keys()) {
      this.hashIndexes.set(field, new HashIndex(`${this.name}.${field}`));
    }
    for (const field of this.btreeIndexes.keys()) {
      this.btreeIndexes.set(field, new BPlusTree(`${this.name}.${field}`, 5));
    }
  }

  private _indexInsert(rec: DbRecord): void {
    for (const [field, idx] of this.hashIndexes.entries()) {
      const val = rec[field];
      if (val !== undefined && val !== null) idx.put(String(val), rec._id);
    }
    for (const [field, idx] of this.btreeIndexes.entries()) {
      const val = rec[field];
      if (typeof val === 'number' || typeof val === 'string') {
        idx.insert(val as IndexKey, rec._id);
      }
    }
  }

  private _indexDelete(rec: DbRecord): void {
    for (const [field, idx] of this.hashIndexes.entries()) {
      const val = rec[field];
      if (val !== undefined && val !== null) idx.remove(String(val), rec._id);
    }
    for (const [field, idx] of this.btreeIndexes.entries()) {
      const val = rec[field];
      if (typeof val === 'number' || typeof val === 'string') {
        idx.delete(val as IndexKey, rec._id);
      }
    }
  }
}

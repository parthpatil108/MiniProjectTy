// Team C (L5 Storage): Executes filter, range, sort, and limit queries against tables.
// Uses Hash or B+Tree indexes when available, otherwise falls back to a full scan.
import { IndexKey } from './indexes/bplustree';
import { DbRecord } from './recordFormat';
import { StorageManager } from './storageManager';

export interface QueryOptions {
  filter?: Record<string, unknown>;
  range?: { field: string; gte?: IndexKey; lte?: IndexKey };
  sort?: { field: string; order: 'asc' | 'desc' };
  limit?: number;
}

export interface QueryResult {
  rows: DbRecord[];
  usedIndex: boolean;
  indexName: string | null;
}

export class QueryProcessor {
  constructor(private readonly storage: StorageManager) {}

  // Uses a Hash or B+Tree index when the filter/range matches an indexed field; otherwise scans all rows.
  find(tableName: string, options: QueryOptions = {}): QueryResult {
    const table = this.storage.getTable(tableName);
    const filter = options.filter || {};
    let candidateIds: Set<string> | null = null;
    let usedIndex = false;
    let indexName: string | null = null;

    // 1. Exact-match hash index lookup
    for (const [field, value] of Object.entries(filter)) {
      if (value === undefined) continue;
      const hashIdx = table.hashIndexes.get(field);
      if (hashIdx) {
        candidateIds = hashIdx.get(String(value));
        usedIndex = true;
        indexName = hashIdx.indexName;
        break;
      }
      const btreeIdx = table.btreeIndexes.get(field);
      if (btreeIdx && (typeof value === 'string' || typeof value === 'number')) {
        candidateIds = btreeIdx.search(value);
        usedIndex = true;
        indexName = btreeIdx.indexName;
        break;
      }
    }

    // 2. B+Tree range scan if no hash match narrowed the set yet
    if (!candidateIds && options.range) {
      const btreeIdx = table.btreeIndexes.get(options.range.field);
      if (btreeIdx) {
        candidateIds = btreeIdx.rangeQuery(options.range.gte ?? null, options.range.lte ?? null);
        usedIndex = true;
        indexName = btreeIdx.indexName;
      }
    }

    let rows: DbRecord[];
    if (candidateIds) {
      rows = [];
      for (const id of candidateIds) {
        const rec = table.getById(id);
        if (rec) rows.push(rec);
      }
    } else {
      rows = table.getAll();
    }

    // Apply remaining filters and range checks
    rows = rows.filter((row) => {
      for (const [k, v] of Object.entries(filter)) {
        if (v !== undefined && row[k] !== v) return false;
      }
      if (options.range) {
        const val = row[options.range.field];
        if (options.range.gte !== undefined && (val as IndexKey) < options.range.gte) return false;
        if (options.range.lte !== undefined && (val as IndexKey) > options.range.lte) return false;
      }
      return true;
    });

    if (options.sort) {
      const { field, order } = options.sort;
      const dir = order === 'desc' ? -1 : 1;
      rows.sort((a, b) => {
        const va = a[field] as string | number;
        const vb = b[field] as string | number;
        if (va < vb) return -1 * dir;
        if (va > vb) return 1 * dir;
        return 0;
      });
    }

    if (options.limit && options.limit > 0) {
      rows = rows.slice(0, options.limit);
    }

    return { rows, usedIndex, indexName };
  }
}

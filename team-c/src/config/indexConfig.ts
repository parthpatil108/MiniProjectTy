// Team C (Config): Single place declaring all Hash and B+Tree indexes for each table.
// StorageManager reads this config when loading and maintaining table indexes.
export interface TableIndexDeclaration {
  hash: string[];
  bplustree: string[];
}

export const INDEX_CONFIG: Record<string, TableIndexDeclaration> = {
  users: {
    hash: ['email', 'user_id', 'student_id'],
    bplustree: [],
  },
  applications: {
    hash: ['application_id', 'idempotency_key'],
    bplustree: ['drive_id', 'created_at'],
  },
  students: {
    hash: ['student_id'],
    bplustree: ['cgpa'],
  },
  drives: {
    hash: ['drive_id'],
    bplustree: [],
  },
};

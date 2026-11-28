export interface TableIndexDeclaration {
  hash: string[];
  bplustree: string[];
}

export const INDEX_CONFIG: Record<string, TableIndexDeclaration> = {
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

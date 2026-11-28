// Team C (L3 Transaction): Defines the Serializable isolation policy enforced via Strict 2PL.
// Transactions hold all acquired locks until commit or rollback.
export enum IsolationLevel {
  SERIALIZABLE = 'SERIALIZABLE',
}

export const STRICT_2PL_POLICY = {
  isolationLevel: IsolationLevel.SERIALIZABLE,
  acquireBeforeAccess: true,
  holdUntilEnd: true,
} as const;

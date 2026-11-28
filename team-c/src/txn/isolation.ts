export enum IsolationLevel {
  SERIALIZABLE = 'SERIALIZABLE',
}

export const STRICT_2PL_POLICY = {
  isolationLevel: IsolationLevel.SERIALIZABLE,
  acquireBeforeAccess: true,
  holdUntilEnd: true,
} as const;

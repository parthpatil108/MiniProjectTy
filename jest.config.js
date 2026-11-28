/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: [
    '**/team-a/test/**/*.test.ts',
    '**/team-b/test/**/*.test.ts',
    '**/team-c/test/**/*.test.ts',
    '**/team-d/test/bff.test.ts',
    '**/e2e/**/*.test.ts',
  ],
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: 'tsconfig.json' }],
  },
};

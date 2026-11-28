# Placement Platform

A rule-driven campus placement eligibility, candidate ranking, and performance analytics platform built as a TypeScript monorepo of four independently-developed services communicating over versioned HTTP/JSON OpenAPI contracts, with Team C's custom JSON-file DBMS serving as the sole system of record.

## Architecture & Teams

| Team | Package | Port | Responsibility |
| --- | --- | --- | --- |
| Team A | `@placement/team-a` | `3001` | Eligibility rule-chaining (`DECISION_TREE`, `SEQUENTIAL_AND`, `WEIGHTED_PRIORITY`), scheduling queues (`FIFO`, `CIRCULAR`, `PRIORITY`, `HEAP` + aging), and slot lease lock manager |
| Team B | `@placement/team-b` | `3002` | Versioned skill graph (adjacency list & matrix), Trie autocomplete, AVL + hash shortlist index, and ranking algorithms (`WEIGHTED_SCORE`, `HEAP_TOPK`, `MERGE_SORT`) |
| Team C | `@placement/team-c` | `3003` | System of record with hand-written JSON-file DBMS: B+Tree, chained FNV-1a HashIndex, WAL + recovery, Strict 2PL + wait-for-graph deadlock detection, audit & outbox SSE |
| Team D | `@placement/team-d` | `3000` / `5173` | Express BFF aggregator/proxy, JWT sessions, SSE bridge, and React 18 + Vite portal |

## Local Setup

```bash
pnpm install
pnpm seed
pnpm dev
```

- **Portal (Vite dev server):** `http://localhost:5173/` (proxies `/api`, `/internal`, `/healthz` to Team D BFF at `http://localhost:3000`)
- **Health endpoints:**
  - Team A: `http://localhost:3001/healthz`
  - Team B: `http://localhost:3002/healthz`
  - Team C: `http://localhost:3003/healthz`
  - Team D: `http://localhost:3000/healthz`

## Verified Status

- `pnpm build`: Passed across `@placement/shared`, `@placement/team-a`, `@placement/team-b`, `@placement/team-c`, `@placement/team-d` (including Vite production bundle).
- `pnpm typecheck`: Passed across all workspace packages (`tsc --noEmit`).
- `pnpm lint`: Passed with 0 errors across the monorepo.
- `pnpm test`: Passed — Team A (3/3), Team B (2/2), Team C (14/14 across 11 suites), Team D BFF (2/2).
- `e2e/integration.test.ts`: Passed — end-to-end correlation ID propagation, concurrent idempotency, and audit log verification across all 4 services.
- `pnpm seed` & `pnpm evidence`: Seeded 22 students, 6 drives, 0 applications; generated `evidence/team-c-kpis.json` and `evidence/team-c-kpis.csv`.

## Documentation Index

- [00 — Overview & Locked Decisions](docs/00-overview-and-decisions.md)
- [01 — Shared Contracts & Data Model](docs/01-shared-contracts-and-data-model.md)
- [02 — Team C Architecture](docs/02-team-c-architecture.md)
- [03 — Team C Database Engine Design](docs/03-team-c-database-engine-design.md)
- [04 — Team C Implementation Plan](docs/04-team-c-implementation-plan.md)
- [05 — Teams A, B, D Specifications](docs/05-teams-a-b-d-specifications.md)
- [06 — AI Coding Agent Rules](docs/06-ai-agent-rules.md)
- [07 — Testing, Integration & Workflow](docs/07-testing-integration-and-workflow.md)
- [08 — Requirements Traceability](docs/08-requirements-traceability.md)
- [09 — Technology Stack](docs/09-stack.md)
- [Official Project Description](docs/RIT_Placement_Eligibility_System_Design_APIs_Sequences_KPIs_by_GSW.md)

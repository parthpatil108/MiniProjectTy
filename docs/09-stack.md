# 09 — Technology Stack (Final, Locked)

This is the finalized stack for the entire project, across all four teams. It uses the same tagging convention as `00-overview-and-decisions.md`. Everything in this document is **[LOCKED]** unless explicitly marked otherwise — it does not change during the build, including by AI coding agents (see `06-ai-agent-rules.md` §6.1.1).

## 9.1 Language and runtime **[LOCKED]**

**Node.js + TypeScript, project-wide, for all four teams — including Teams A, B, and D, not just Team C.**

This resolves the open clarification in doc 00 §0.4 / doc 08 §8.5 about whether Teams A, B, D have a course-mandated stack per their academic theme (OS / Data Structures / Web). Confirmed decision: **no**, a uniform language is acceptable. Rationale:

- The Project Doc itself already scopes Team A's concurrency work as "mutex/semaphore **simulations**" and a wait-for graph, not real kernel-level primitives — it does not require a systems language.
- Team B's required structures (adjacency list/matrix, AVL/Red-Black tree, hashing, ranking algorithms) are algorithmic requirements, not language-bound ones.
- A single language lets all four teams share DTOs, contract-test tooling, root config, and reviewer familiarity — significant for a 1–2 month timeline.

If your course rubric is later found to require a systems language for Team A specifically, that reopens this decision — but until then, treat it as settled, not to be silently changed by an agent.

## 9.2 Backend framework **[LOCKED]**

`express` + TypeScript, one small service per team (Team A service, Team B service, Team C service, Team D BFF), all following the same project conventions (folder layout, middleware pattern, response envelope). Team C's internal layering is further constrained by `02-team-c-architecture.md` §2.1 — that constraint is unique to Team C and does not apply to A/B/D.

## 9.3 API contracts **[LOCKED]**

**OpenAPI 3 (YAML) is the single source of truth for every cross-team endpoint**, superseding the plain-JSON-Schema approach mentioned informally earlier. One OpenAPI file per team, plus one shared file for the common envelope/error shapes:

```
shared/contracts/openapi/
  common-envelope.yaml     # success/error envelope, error-code enum (doc 01 §1.1–1.2)
  team-a.openapi.yaml
  team-b.openapi.yaml
  team-c.openapi.yaml
  team-d.openapi.yaml
```

Rules:

- Every endpoint in every team's API exposure matrix (Project Doc §4.1–4.4) and every Team C endpoint in doc 04 §4.2 must have a corresponding OpenAPI operation before that endpoint is implemented — not written retroactively.
- `team-*.openapi.yaml` files `$ref` the shared object schemas from `common-envelope.yaml` and from doc 01 §1.3 (`ApplicationRequest`, `EligibilityDecision`, `Drive`, etc.) — object shapes are defined once, referenced everywhere, never redefined per team.
- Mock examples and consumer-driven contract-test fixtures align with these OpenAPI YAML files, which serve directly as readable API documentation.

## 9.4 Frontend (Team D) **[LOCKED]**

React + TypeScript. Vite for a pure SPA, or Next.js if Team D wants SSR/BFF colocated in one framework — this specific choice is **[AGENT CHOICE]** for Team D, but React + TypeScript itself is not. Team D's BFF layer follows the aggregator-only rule in doc 05 §5.3 regardless of which of the two is chosen.

## 9.5 Persistence **[LOCKED, restates doc 00 §0.2.5–0.2.7 for stack completeness]**

- **Team C:** custom JSON-file storage engine only — B+Tree, hash index, WAL, lock manager, per `03-team-c-database-engine-design.md`. No Postgres, SQLite, MongoDB, or any embedded/file DB library. This is non-negotiable and does not get revisited.
- **Teams A, B, D:** in-process memory, or simple JSON files/local caches for their own working state during dev. They are never a second system of record — Team C's HTTP API is the only source of authoritative data (doc 05 §5.1–5.2).

## 9.6 Inter-service communication **[LOCKED]**

HTTPS/JSON REST per doc 01, with `Idempotency-Key` and `X-Correlation-ID` on every cross-team call. No message broker (Kafka/RabbitMQ) — the outbox pattern (append-only JSONL, doc 03 §3.10) plus SSE/WebSocket tailing covers the live-update requirement without one.

## 9.7 Auth **[LOCKED, resolves doc 05 §5.3's open item]**

Simple JWT-signed sessions, role claims (`Student`, `Faculty_TPO`, `Placement_Admin`) per doc 01/doc 05. Signing secret distribution — resolving the clarification flagged in doc 05 §5.3 and doc 08 §8.5:

- A `.env.example` with a placeholder key (`JWT_SIGNING_SECRET=changeme`) is committed to the repo root, one copy referenced by every team's service.
- The real secret is generated once by the project lead and shared out-of-band (not committed) before any team needs cross-service auth to work — i.e., before Phase 3 pairwise integration (doc 07 §7.2).
- This clarification is now resolved; doc 08 §8.5 item 3 should be marked closed.

## 9.8 Testing **[LOCKED]**

- **Jest** — unit tests, all teams (B+Tree/hash index/lock manager for Team C; rule-chaining/queues for Team A; graph/tree/ranking for Team B).
- **Supertest** — contract and integration tests (HTTP-level), all teams.
- **Playwright** — Team D end-to-end/browser tests (per Project Doc D's "keyboard-only, responsive-layout, cross-browser critical-flow tests").
- Every KPI table in the Project Doc must produce a **file-based evidence artefact** (JSON/CSV/log output from the relevant test run), not a screenshot or a verbal claim — per doc 04 §4.4 and doc 07 §7.2's Phase 5 exit criterion.

## 9.9 Package management, typecheck, and local dev

- **Single root `package.json` with `npm`** (`npm install`, `npm run dev`, `npm test`, `npm run e2e`, `npm run seed`, `npm run evidence`) — no workspaces, no `eslint`/`prettier`, no git hooks, and no CI pipeline, keeping the setup simple and easy to explain.
- **`tsc --noEmit`** using the single root `tsconfig.json` for type-checking; backend services run directly via `tsx`.

## 9.10 Local dev and reproducibility

- Seed data: deterministic, per doc 04 §4.3, exported to `shared/fixtures/seed/seed.json` so all teams can run against identical IDs via `npm run seed` or `npm run dev`.

## 9.11 Dev tooling — trimmed

- OpenAPI `.yaml` files in `shared/contracts/openapi/` serve directly as readable API documentation (no Swagger UI server, no Postman/Newman collections, no Storybook).

## 9.12 Logging

Structured console logs via the lightweight `log()` helper in `shared/src/commonEnvelope.ts`, printing timestamp, service name, level, and `correlation_id` on cross-team flows.

## 9.13 Summary table

| Layer                        | Choice                                                  | Status |
| ---------------------------- | ------------------------------------------------------- | ------ |
| Language/runtime (all teams) | Node.js + TypeScript (`tsx` in dev)                     | Locked |
| Backend framework            | Express + TypeScript                                    | Locked |
| API contract format          | OpenAPI 3 (YAML), readable contract docs                | Locked |
| Frontend                     | React 18 + TypeScript + Vite                            | Locked |
| Team C persistence           | Custom JSON-file DBMS (B+Tree, hash, WAL, locks)        | Locked |
| Teams A/B/D persistence      | In-memory, Team C is sole system of record              | Locked |
| Communication                | HTTP/JSON REST + outbox/SSE, no broker                  | Locked |
| Auth                         | JWT, shared env secret, role claims                     | Locked |
| Unit/contract/E2E testing    | Jest / Supertest / Playwright                           | Locked |
| Package manager / typecheck  | npm (single `package.json`), `tsc --noEmit`             | Simplified |
| Logging                      | `log()` console helper in `shared/src/commonEnvelope.ts`| Simplified |

## 9.14 Instruction to coding agents

This document is binding alongside `06-ai-agent-rules.md`. An agent may not substitute a different language, framework, contract format, or testing tool for any row marked **Locked** above, even if it seems like a reasonable simplification for its own team's task. Rows marked **Optional** or where the table says "agent's choice" are the only places local judgment applies. Any perceived need to deviate from this table is a **[NEEDS CLARIFICATION]** event per doc 06 §6.1.3 — flag it, don't act on it.

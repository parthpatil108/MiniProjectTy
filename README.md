# Rule-Based Placement Eligibility and Performance Analytics

## 1. What this project is

Rule-Based Placement Eligibility and Performance Analytics is a campus placement portal and backend system built as a Third-Year B.Tech mini-project at Rajarambapu Institute of Technology. It lets students register accounts, browse recruitment drives, check academic and skill-based eligibility, update their profile, submit applications, and track live status updates. Faculty / TPOs and Placement Admins can manage drives, rank applicants, manage interview slots, view placement reports, inspect activity logs, and monitor engine metrics. Under the hood, four small TypeScript services work together over HTTP, backed by a custom JSON-file database engine.

## 2. The four parts

| Team | Folder | What it does | Port |
| --- | --- | --- | --- |
| Team A | `team-a/` | Eligibility rules, request queues, and interview slot locks | `3001` |
| Team B | `team-b/` | Candidate ranking, skill graph, and cohort analytics | `3002` |
| Team C | `team-c/` | Custom JSON-file database engine and system of record | `3003` |
| Team D | `team-d/` | Express BFF server (`3000`) and React + Vite portal (`5173`) | `3000` / `5173` |

## 3. How to run

```bash
npm install
npm run seed
npm run dev
```

Open `http://localhost:5173/` in your browser.

Demo logins (or create a new student account at `#/register` with a `<7-digit-id>@ritindia.edu` email):
- **Student**: `2403036@ritindia.edu` / `Student@123` (also `2403033@ritindia.edu` / `Student@123`)
- **Faculty TPO**: `tpo@ritindia.edu` / `Tpo@12345`
- **Placement Admin**: `admin@ritindia.edu` / `Admin@12345`

## 4. How a request flows

1. A student clicks **Apply** in the React portal (`team-d/`).
2. The Team D BFF forwards the request with a unique `Idempotency-Key` and `X-Correlation-ID` to Team C (`3003`).
3. Team C writes the application to its custom database (WAL + Strict 2PL + B+Tree/Hash indexes) and commits.
4. Team C asks Team A (`3001`) to evaluate eligibility rules and reserve a slot lease.
5. Team B (`3002`) computes candidate rankings using its skill graph and AVL shortlist index.
6. Team C updates the application, writes `audit.jsonl` and `outbox.jsonl`, and streams the live update back through Team D to the browser.

## 5. Folder guide

- `shared/` — shared TypeScript types, response/error envelopes, OpenAPI YAML contracts, and `seed.json`
- `team-a/` — eligibility rule engine, scheduling queues, and slot-lease lock manager
- `team-b/` — skill graph, Trie autocomplete, AVL shortlist index, and ranking algorithms
- `team-c/` — 5-layer custom JSON-file DBMS (B+Tree, HashIndex, WAL, recovery, 2PL, audit/outbox)
- `team-d/` — BFF Express server and React 18 + Vite frontend
- `e2e/` — full-stack integration test across all four services
- `scripts/` — `generate-kpi-evidence.ts` benchmark script
- `evidence/` — generated JSON/CSV KPI output from Team C
- `docs/` — project planning and architecture documents

## 6. Tools we use and why

- **Node.js + Express** — lightweight HTTP servers for each team's API
- **TypeScript** — adds type checking on top of JavaScript so API contracts stay consistent
- **React + Vite** — builds the interactive browser portal and proxies `/api` calls to the BFF
- **Jest** — runs unit, contract, and integration tests (`npm test`)
- **Playwright** — runs automated browser tests against the portal (`npm run e2e`)
- **JWT** — signs and verifies login session tokens across all services
- **JSON files + custom database engine** — stores Team C data on disk with our own B+Tree, HashIndex, WAL, and 2PL locking

## 7. Portal pages by role

- **Student**: Dashboard, Drives (skill match & eligibility check + apply), My Applications (progress tracker & withdraw), Notifications, Profile, Settings.
- **Faculty / TPO**: Dashboard (Live Operations), Drives (create/edit/close/reopen/delete), Applicants & Rankings (preview/compute/offer), Interview Schedule, Reports (CSV/print), Activity (drive & application events), Settings.
- **Placement Admin**: All Faculty / TPO pages plus Engine Insights (Eligibility engine, Ranking & lookup, Records & recovery, Portal quality) and Users (enable/disable accounts).

## 8. Test status

- `npx tsc --noEmit`: Passed with 0 type errors.
- `npm test`: Passed — 16 suites, 28 tests (Team A: 4, Team B: 2, Team C: 18, Team D BFF: 3, E2E integration: 1).
- `npm run e2e`: Passed — Playwright browser tests (3/3).
- `npm run seed`: Seeded 24 user accounts, 22 students, 6 drives, and 0 applications.
- `npm run evidence`: Generated `evidence/team-c-kpis.json` and `evidence/team-c-kpis.csv`.

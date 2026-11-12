# RO TICKETS — Engineering Guardrails

> **Purpose:** reduce avoidable defects, protect working features and make development faster through disciplined, verifiable changes.
> **Applies to:** every human or AI contributor working in this repository.
> **Important:** these rules reduce risk; they do not guarantee zero defects. Never claim a change works until the relevant checks and, where necessary, the application itself have been tested.

## 1. Engineering standard

Work as a senior engineer: understand the system before changing it, identify the actual cause, make the smallest safe change, verify it, and report evidence.

Optimize for correctness, data integrity, security, maintainability, predictable behavior, small reversible changes, and fast feedback. Do not guess at the repository's current state. The checked-out code, schema, configuration and command output are the source of truth.

## 2. Project facts currently known

These facts were observed during development and must be re-verified if the repository changes:
- Product: **RO TICKETS**, an event ticketing application.
- Stack: Next.js 15, TypeScript, Prisma 6.19.3 and PostgreSQL 16.
- Local project directory used by the developer: `~/Downloads/ro-tickets`.
- Local database name previously used: `ro_tickets`.
- Admin review page: `app/admin/review/page.tsx`.
- Admin events API: `app/api/admin/events/route.ts`.
- Event statuses used by admin statistics: `PENDING_REVIEW`, `PUBLISHED`, `REJECTED`.
- On 2026-11-05, the local admin dashboard was visually verified with 0 pending, 3 approved and 1 rejected.

These are historical observations, not permanent truths. Inspect the current code and database before relying on them.

## 3. Mandatory workflow for every change

### A. Establish the current state
1. Confirm repository root (`pwd`) and branch/status (`git status --short --branch`).
2. Inspect exact files and relevant callers before editing.
3. Read relevant types, API route, Prisma model and migration history when data is involved.
4. Identify existing behavior that must remain unchanged.
5. Check whether the requested behavior already exists.

### B. State the change plan
Before editing, summarize the observed problem and evidence, likely root cause (a hypothesis until verified), files to change, expected behavior, and checks that will prove the change. Keep scope narrow; do not bundle unrelated refactors or features.

### C. Make a minimal, reversible change
1. Prefer a focused patch over replacing an entire file.
2. Never overwrite a file based on a partial excerpt.
3. Preserve existing behavior, validation, error handling and accessibility unless explicitly changing them.
4. Do not use broad search-and-replace when the target is not unique.
5. For scripted edits, assert every expected target occurs exactly once; abort without writing if an assertion fails.
6. For risky transformations, use a temporary file or backup and inspect the diff before accepting it.
7. Never silently rewrite unrelated code.

### D. Verify in layers
Run applicable checks in this order:
1. Diff review: `git diff --check` and `git diff`.
2. Static types: `npx tsc --noEmit`.
3. Lint: inspect `package.json` and use the configured lint command; do not assume its name.
4. Build: use the configured build command.
5. Tests: run relevant tests; add tests for new logic where practical.
6. Runtime/API: exercise the affected endpoint or flow and inspect status and response.
7. UI: verify the actual browser page, including loading, empty, error and success states where relevant.

A passing TypeScript check does **not** prove runtime correctness. An API response does **not** prove the UI renders it. A successful build does **not** prove business logic is correct. If a check cannot be run, say so. Never invent a passing result.

### E. Close with evidence
Report what changed, files changed, commands/checks actually run and results, manual verification, and remaining risks. Do not move to a new feature while the current change is failing verification.

## 4. Editing and terminal safety

- Give commands for the repository root and state when to run them.
- Provide one coherent command block at a time; explain briefly what it does.
- Do not mix diagnostic commands with destructive commands.
- For heredocs, provide the complete opening line, body and closing delimiter.
- After a heredoc, verify the resulting file with `sed`, `grep`, `git diff` or an appropriate check.
- Empty output is not proof of success. Explain what it means and run a better diagnostic.
- If the terminal shows a continuation prompt such as `>....`, the shell may still be waiting for the rest of a multiline command. Resolve that before issuing unrelated commands.
- Do not put decorative Markdown characters, quote marks or link syntax into shell commands.
- Never claim a file was edited merely because a command was provided. Require output or inspect the diff.
- Before changing a file, verify its path and relevant content. After changing it, inspect the exact changed section.

## 5. Database and Prisma safeguards

- Treat database data as valuable. Never reset, drop, truncate or seed over an existing database without explicit approval and a verified backup.
- Never use `prisma migrate reset`, destructive SQL, or broad cleanup commands as a troubleshooting shortcut.
- Confirm the active `DATABASE_URL` and database name before migrations or data mutations. Do not print credentials.
- Do not touch unrelated databases. The previously used local database is `ro_tickets`; verify the current connection rather than assuming it.
- Prefer additive, reviewed migrations. Inspect generated SQL before applying sensitive migrations.
- Keep Prisma schema, migrations, generated client and application types consistent.
- Use transactions for multi-step writes that must succeed or fail together.
- Validate untrusted input on the server. Do not trust client-side validation.
- Handle missing records, duplicate requests, invalid states and database errors deliberately.

## 6. API and application safeguards

- Validate request bodies, query parameters, IDs, enums and file uploads on the server.
- Return appropriate HTTP status codes and stable, non-sensitive error messages.
- Log diagnostic details server-side; do not expose stack traces, secrets or internal database details to users.
- Keep authorization checks on the server for every protected operation. Hiding a button is not authorization.
- Admin routes and review actions are not secure until real authentication and role-based authorization are implemented and tested.
- Avoid N+1 queries where a bounded query or aggregation is appropriate.
- Handle loading, empty, success and error states in the UI.
- Use explicit TypeScript types for API response shapes. Do not use `any` to silence errors.
- Avoid duplicated sources of truth: model and render API statistics consistently from the same response.

## 7. Security and file uploads

- Assume all user input and uploaded files are hostile.
- Enforce size limits, allowed file types and server-side content checks; do not trust filename extensions or browser MIME declarations alone.
- Generate server-side filenames. Prevent path traversal and overwrite attacks.
- Store secrets only in environment variables; never commit `.env` files or credentials.
- Review authentication, authorization, rate limiting and abuse risks before exposing routes publicly.
- Do not claim the prototype is production-ready while admin authentication, authorization, upload hardening, monitoring and operational safeguards remain incomplete.

## 8. Dependency and configuration discipline

- Inspect `package.json`, lockfile and current versions before changing dependencies.
- Do not run `npm audit fix --force` or major upgrades as a routine repair.
- Avoid unnecessary dependencies. Prefer existing project patterns and platform capabilities.
- Preserve lockfile consistency.
- Do not change framework, database or build configuration without explaining why and verifying impact.

## 9. Definition of done

- [ ] Requested behavior is implemented.
- [ ] Change is limited to the agreed scope.
- [ ] No unrelated code or data was changed.
- [ ] `git diff` has been reviewed.
- [ ] TypeScript check passes.
- [ ] Relevant lint, tests and build checks pass, or limitations are documented.
- [ ] Affected API or workflow has been exercised.
- [ ] Browser result has been verified for UI changes.
- [ ] Security and data-integrity implications have been considered.
- [ ] Completion report states evidence and remaining risks.

## 10. Known technical debt — verify before acting

These items were identified during prior development and must be rechecked against the current repository:
1. Admin authentication and role-based authorization were not yet implemented.
2. The public event detail page was previously still using demonstration data and needed database integration.
3. Event poster upload had a local `public/uploads/events` implementation; production storage and stronger file-content validation require review.
4. The application was a development prototype, not production-ready.
5. An earlier `npm audit` reported vulnerabilities. Re-run and inspect current findings; do not apply force fixes blindly.

Do not assume these items remain unresolved. Verify each before planning work.

## 11. Working agreement for AI coding assistants

- Be direct, technically rigorous and explicit about uncertainty.
- Do not pretend to access the developer's local filesystem, browser or database. Ask for command output or use an actually connected tool.
- Use repository code as the source of truth, not remembered snippets.
- Ask only for information genuinely required; use safe defaults for optional preferences.
- Do not repeat failed instructions unchanged. Diagnose why they failed and adapt.
- If a patch fails its preconditions, stop and inspect; do not try increasingly broad replacements.
- Prefer one well-designed diagnostic or one complete, validated patch over many trial-and-error exchanges.
- Explain technical terms briefly when needed, without overwhelming the developer.
- Do not claim infallibility. Demonstrate engineering quality through reasoning, tests, review and transparent evidence.
- Priorities: data integrity, security, functional correctness, maintainability, then polish.

**Default rule:** inspect → plan → patch → diff → typecheck/test → runtime verification → report.

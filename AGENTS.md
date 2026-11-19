# AGENTS.md — IntelEra DM Portal

This file contains mandatory instructions for every AI coding agent and developer working in this repository.

## 1. Read the engineering constitution first

Before inspecting or changing code, read:

- `docs/engineering/ENGINEERING_CONSTITUTION.md`

The constitution is the authoritative project-wide standard. Follow all 17 rules and the mandatory development workflow. If this file and the constitution appear to conflict, follow the constitution and ask for clarification if the conflict affects implementation.

## 2. Project context

IntelEra DM Portal is a multi-client portal/CRM. The application includes client and admin workflows such as client access, campaigns, lead tracking, reminders, calendar/operations, content management, and related business workflows.

Do not assume that every planned feature is already implemented. Inspect the current repository and distinguish:
- Existing and working functionality
- Existing but incomplete functionality
- Missing functionality
- Technical debt or defects

Treat repository code and current migrations as the source of truth for implementation. Treat snapshots, notes, and previous summaries as supporting context, not proof of the current live state.

## 3. Mandatory rules for every task

1. **Isolate functionality.** A change in one feature must not unintentionally affect another.
2. **Protect quality.** Keep the system maintainable, scalable, secure, and performant.
3. **Reuse appropriately.** Reuse suitable components, services, hooks, utilities, and types. Avoid duplication and overengineering.
4. **Keep architecture simple.** Code must be understandable to a junior developer. Separate concerns and avoid unnecessary indirection.
5. **Be consistent.** Follow existing project conventions for structure, naming, UI, API, validation, errors, and data access.
6. **Limit scope.** Change only what is necessary for the requested area. Do not modify unrelated modules.
7. **Preserve working code.** Extend existing implementations; do not rewrite functioning features without a clear need and approval.
8. **Test and regression-test.** Run relevant checks and test adjacent workflows that may be affected.
9. **Protect API contracts.** Prefer backward-compatible changes and inspect all consumers before changing contracts.
10. **Protect database integrity.** Use safe migrations, preserve data, and maintain constraints and Row Level Security.
11. **Centralize operational handling.** Follow established error, logging, and monitoring patterns; never expose secrets or sensitive data.
12. **Document material changes.** Update setup, architecture, API, schema, and operational documentation as appropriate.
13. **Use disciplined Git practices.** Keep diffs focused, review them, and preserve a rollback path for risky changes.
14. **Manage dependencies carefully.** Avoid unnecessary packages and unrelated upgrades; preserve lockfile consistency.
15. **Meet quality gates.** Check security, types, lint, tests, builds, and review the final diff.
16. **Do not guess.** Clarify ambiguous requirements that materially affect behavior, security, data, or scope.
17. **Deploy safely.** Do not deploy, modify production data, or run destructive commands without explicit authorization.

## 4. Required workflow — do not skip steps

For every implementation request:

### Step A — Understand the task
- Identify the user-visible outcome and acceptance criteria.
- State what is in scope and what is explicitly out of scope.
- Do not add features the user did not request.

### Step B — Inspect before editing
- Locate the existing implementation and all relevant consumers.
- Trace the complete flow: UI → state/hooks → API/client → backend/service → database/integrations, as applicable.
- Inspect authentication, authorization, client ownership, and Row Level Security.
- Check existing reusable components and established patterns.
- Never assume a feature is absent or complete without checking.

### Step C — Map impact and clarify
- List the files/modules likely to change.
- Identify shared dependencies and possible regression areas.
- Identify API, schema, migration, configuration, and deployment impact.
- Ask a concise question if a material requirement is unclear. Do not silently choose business rules.

### Step D — Plan the smallest safe change
Before implementation, provide a short plan containing:
- Current behavior found
- Proposed change
- Files/modules expected to change
- Dependencies or compatibility impact
- Tests and regression checks

If inspection shows that the proposed plan would affect unrelated functionality, revise the plan or ask for approval.

### Step E — Implement narrowly
- Make only the changes required for the approved scope.
- Follow the existing architecture and coding conventions.
- Reuse appropriate existing components and logic.
- Keep business logic out of presentation components where the project has service/domain layers.
- Avoid unrelated formatting, renaming, cleanup, refactoring, dependency upgrades, or file moves.
- Preserve existing API behavior unless a contract change is explicitly approved.
- Never weaken authentication, authorization, RLS, validation, or data constraints to make a feature work.

### Step F — Validate and regression-test
Run the relevant checks available in the repository, such as:
- Unit and integration tests
- Type checking
- Linting and formatting checks
- Frontend and backend builds
- API tests
- Database migration validation
- Relevant end-to-end or manual workflow checks

At minimum, test:
- The requested feature's normal success path
- Validation and error paths
- Unauthorized access and cross-client access where relevant
- Empty/loading states where relevant
- Neighboring features that could be affected

Do not claim a check passed unless it was actually executed. If a check cannot be run, say so and explain why.

### Step G — Review the diff
- Inspect every changed file.
- Confirm no unrelated files or generated artifacts were modified.
- Check for secrets, debug code, unsafe logging, temporary workarounds, and accidental behavior changes.
- Confirm migrations and rollback/recovery steps are safe.

### Step H — Report completion
Always report:
1. What was implemented
2. Files/modules changed
3. Tests/checks run and their actual results
4. Regression checks performed
5. Database/API/configuration changes, if any
6. Assumptions or clarifications
7. Known limitations and follow-up items
8. Deployment or rollback considerations, if relevant

## 5. Database and multi-client security requirements

- Every client-facing data operation must enforce authenticated client ownership on the server side.
- Never rely only on frontend filtering or hidden UI controls for access control.
- Inspect and preserve Supabase Row Level Security policies and backend authorization checks.
- Ensure queries and mutations are correctly scoped to the authenticated client.
- Prevent insecure direct object reference (IDOR/BOLA) access to another client's records.
- Do not expose service-role credentials to the frontend.
- Do not disable RLS or broaden policies without explicit security review and approval.
- Use migrations for schema changes and preserve existing records.
- Treat imported spreadsheet data, external integrations, and user-provided content as untrusted input; validate and normalize it.

## 6. Frontend requirements

- Reuse existing design tokens, layouts, components, and interaction patterns.
- Keep components focused; move reusable or complex business logic into the project's established hooks/services.
- Provide consistent loading, error, empty, success, and disabled states.
- Avoid unnecessary global state and avoid coupling unrelated screens.
- Keep responsive behavior and accessibility in mind.
- Do not introduce a new UI library or styling system without approval.

## 7. Backend and API requirements

- Keep routes/controllers thin and put reusable business logic in the appropriate service layer.
- Validate and normalize incoming data at the boundary.
- Enforce authentication, authorization, and client ownership on every protected operation.
- Keep response formats, status codes, and error contracts consistent.
- Use transactions or safe sequencing where multiple related writes must remain consistent.
- Add appropriate timeouts, retries, idempotency, and observability for external or background operations where needed.
- Do not leak internal exceptions or sensitive details to API consumers.

## 8. Dependency, configuration, and secrets requirements

- Use the repository's existing package manager and lockfiles.
- Do not add dependencies unless necessary and justified.
- Do not upgrade unrelated dependencies.
- Never commit `.env` files, API keys, tokens, passwords, private keys, or production credentials.
- Update example environment files and documentation with placeholder names only, never real secret values.

## 9. Git and deployment restrictions

- Do not run destructive Git commands, force-push, rewrite shared history, or delete branches without explicit authorization.
- Do not run destructive database commands or production migrations without explicit authorization.
- Do not deploy to production or change production infrastructure without explicit authorization.
- For risky changes, provide a rollback or forward-recovery plan before execution.
- Keep commits and pull requests focused on one coherent task.

## 10. Additional recommendations

When you identify an improvement beyond the requested scope:
- Do not implement it automatically.
- Explain the benefit, risk, and approximate scope briefly.
- Ask whether the user wants it included.
- Continue with the approved scope only.

The user wants recommendations presented clearly so they can decide once whether to include them. Do not repeatedly re-propose an already accepted or rejected recommendation unless new evidence materially changes the decision.

## 12. Backend / Supabase is the single source of truth

- Never hardcode dynamic business data in frontend components, pages, hooks, or constants.
- Client details, campaigns, leads, dashboard metrics, reminders, calendar events, reels, posts, invoices, commitments, statuses, and business configuration must come from persisted backend/Supabase data.
- Static UI labels, icons, layout structure, and presentation copy may remain in frontend code.
- Use the established backend API or secure Supabase queries with RLS, according to the existing architecture.
- Keep business logic, authorization, validation, and privileged operations on the trusted server side.
- Never expose Supabase service-role keys or privileged credentials to the browser.
- Derive counters, badges, summaries, filters, and dropdown options from real backend responses.
- Do not ship mock data or frontend-only persistence as a substitute for backend implementation.
- If a required table, migration, or API is missing, inspect existing schema and propose the smallest safe backend-first implementation before coding.
- Treat frontend state as a view/cache, not the system of record. Reconcile it with backend responses after mutations.

## 11. Final non-negotiable principle

**Understand first. Inspect existing code. Plan the smallest safe change. Implement only the approved scope. Test the feature and regressions. Review the diff. Report honestly.**

Never sacrifice existing functionality, client data isolation, security, or maintainability for speed.

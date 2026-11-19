# IntelEra DM Portal — Engineering Constitution

**Status:** Approved project-wide engineering standard  
**Applies to:** All frontend, backend, database, API, infrastructure, testing, and deployment work in IntelEra DM Portal  
**Audience:** AI coding agents, developers, reviewers, and maintainers

## Purpose

This constitution defines the engineering rules that every contributor must follow when changing IntelEra DM Portal. It exists to protect existing functionality, keep the codebase understandable, and make the application secure, maintainable, scalable, and production-ready.

These rules apply to new features, bug fixes, refactoring, integrations, migrations, and deployment changes. They are not optional preferences.

## The 17 permanent engineering rules

### 1. Functionality isolation

- Every feature or module must have a clear responsibility and a defined boundary.
- A change to one functionality must not unintentionally affect another functionality.
- Avoid hidden side effects, unnecessary shared mutable state, and tightly coupled modules.
- Keep business rules within the appropriate service or domain layer rather than scattering them across UI components or routes.
- When shared code must change, identify every consumer and assess the impact before editing it.

### 2. Maintainability, scalability, security, and performance

- Design for the current requirement while keeping reasonable future growth in mind.
- Follow secure-by-default practices: validate inputs, authorize every protected operation, protect secrets, and enforce tenant/client data isolation.
- Use efficient database queries, pagination for potentially large datasets, and appropriate indexes where justified.
- Avoid premature optimization and unnecessary architectural complexity.
- Never trade security or data integrity for convenience.

### 3. Reuse without overengineering

- Reuse existing components, hooks, services, utilities, types, and patterns when they are suitable.
- Do not duplicate business logic or create near-identical components without a clear reason.
- Extract shared code when it genuinely has multiple consumers or a clear reusable responsibility.
- Avoid building generic frameworks or abstractions for one-off use cases.
- Prefer the simplest design that solves the requirement cleanly.

### 4. Simple, understandable architecture

- Keep the architecture straightforward enough that a junior developer can understand the purpose and flow of each file.
- Use clear separation of concerns between presentation, state management, business logic, data access, and infrastructure.
- Use descriptive names and small, focused functions and components.
- Avoid circular dependencies, deeply nested logic, oversized files, and unnecessary indirection.
- Add comments for non-obvious decisions, not to narrate self-explanatory code.

### 5. Project-wide consistency

- Follow existing conventions for naming, folder structure, TypeScript/Python types, API responses, validation, database access, styling, and component composition.
- Keep loading, error, success, empty, and disabled states consistent across comparable screens.
- Reuse established design tokens and UI patterns rather than introducing competing styles.
- Follow the same authentication, authorization, logging, and error-handling patterns throughout the application.
- Before introducing a new pattern, check whether the project already has an accepted pattern.

### 6. Strict change isolation

- Make the smallest safe change that fully satisfies the requirement.
- Modify only the files and modules necessary for the requested functionality.
- Do not reformat, rename, reorganize, or refactor unrelated code as part of a feature or bug fix.
- Preserve existing behavior and public interfaces unless a change is explicitly required and approved.
- Identify affected modules and likely regression areas before implementation.
- Report any unavoidable cross-module impact and explain why it is necessary.

### 7. Preserve working code; avoid unnecessary rewrites

- Inspect the existing implementation before proposing or making changes.
- Extend or repair working code instead of replacing it.
- Do not rebuild an existing feature merely because a different approach is preferred.
- Refactor only when it is required to deliver the task safely or when the user explicitly approves it.
- Preserve existing data, routes, permissions, integrations, and user workflows.

### 8. Mandatory testing and regression testing

- Add or update tests for changed behavior wherever the project’s test setup supports it.
- Test the target functionality and the adjacent functionality most likely to be affected.
- Run relevant unit, integration, type, lint, build, and end-to-end checks available in the repository.
- Test success, validation failure, authorization failure, empty data, and relevant edge cases.
- Do not claim that tests passed unless they were actually run; list checks that could not be run and why.
- Fix regressions introduced by the change before considering the task complete.

### 9. API contracts and backward compatibility

- Treat API request/response shapes, status codes, validation rules, and authentication requirements as contracts.
- Inspect all known consumers before changing an endpoint, schema, or response shape.
- Prefer additive, backward-compatible changes.
- If a breaking change is unavoidable, explain the reason, identify all affected consumers, and obtain approval before implementation.
- Keep frontend and backend types/contracts aligned; use shared or generated contracts where the project supports them.
- Do not silently change field meanings, nullability, defaults, or error formats.

### 10. Safe database migrations and data integrity

- Inspect the current schema, migrations, constraints, indexes, triggers, and Row Level Security policies before changing the database.
- Use version-controlled, ordered migrations; never rely on undocumented manual production edits.
- Make migrations safe, repeatable where practical, and compatible with deployed application versions during rollout.
- Preserve existing records. Do not drop, truncate, overwrite, or transform user data without explicit approval and a verified recovery plan.
- Add appropriate constraints, foreign keys, indexes, and tenant-scoped access controls.
- Validate migration behavior on a safe environment and document rollback or forward-recovery steps.
- Never disable RLS or weaken authorization as a shortcut.

### 11. Centralized error handling, logging, and monitoring

- Follow the project’s established centralized error-handling approach.
- Return safe, consistent errors to users and clients; do not expose stack traces, secrets, tokens, or sensitive personal data.
- Log actionable diagnostic context with appropriate severity and correlation/request identifiers where available.
- Avoid duplicate, noisy, or excessively verbose logs.
- Do not log passwords, access tokens, API keys, private credentials, or unnecessary personal data.
- Add or update monitoring for important background jobs, integrations, sync processes, and failure-prone workflows where appropriate.

### 12. Documentation and developer onboarding

- Update documentation when a change affects setup, architecture, environment variables, APIs, database schema, workflows, or deployment.
- Keep setup and development instructions accurate and reproducible.
- Document non-obvious business rules, important trade-offs, migration steps, and operational procedures.
- Maintain useful examples without including real credentials or production secrets.
- Write documentation so a new developer can understand how to run, test, and safely change the relevant area.

### 13. Git branching, commits, and rollback discipline

- Follow the repository’s established branching and pull-request workflow.
- Keep changes focused; avoid mixing unrelated features, refactors, and formatting changes in one change set.
- Use clear commit messages that describe the intent and scope.
- Review the diff before committing; do not include generated files, local configuration, secrets, or unrelated changes.
- Do not force-push, rewrite shared history, or perform destructive Git operations without explicit authorization.
- Ensure there is a practical rollback or recovery path for risky changes and deployments.

### 14. Dependency and package management

- Check whether existing dependencies already solve the problem before adding a package.
- Add a dependency only when its value justifies its maintenance, security, size, and compatibility costs.
- Use supported, compatible versions and follow the project’s package manager and lockfile.
- Do not casually upgrade unrelated packages or regenerate lockfiles unnecessarily.
- Review licenses, known vulnerabilities, maintenance status, and bundle/runtime impact where relevant.
- Never install packages from untrusted sources or commit secrets in package configuration.

### 15. Code review and quality gates

- Review changes for correctness, security, maintainability, performance, consistency, and scope.
- Keep functions, components, and modules focused and reasonably sized.
- Resolve relevant lint, formatting, type-check, test, and build failures; do not suppress checks merely to make a pipeline pass.
- Review authorization paths, tenant boundaries, validation, and data exposure in every protected feature.
- Provide a clear summary of the change, tests performed, risks, and follow-up items.
- Do not mark work complete while known critical issues remain unexplained.

### 16. No assumptions; clarify ambiguous requirements

- Do not invent business rules, permissions, UI behavior, data mappings, or acceptance criteria.
- Inspect the codebase and available project documentation first.
- If a missing detail materially affects correctness, security, data integrity, user experience, or scope, ask a concise clarification question before implementing.
- If the detail is low-risk and can be handled safely, state the assumption explicitly and keep the implementation easy to adjust.
- Distinguish confirmed requirements from recommendations and assumptions.
- Do not silently expand scope.

### 17. Production readiness and deployment safety

- Consider environment configuration, secrets, migrations, access control, observability, performance, and rollback before release.
- Never hardcode credentials or commit `.env` files, private keys, service-role keys, or production secrets.
- Keep development, staging, and production configuration appropriately separated.
- Verify build artifacts, health checks, critical integrations, and deployment configuration before release.
- Use staged or reversible rollout strategies for high-risk changes where practical.
- Do not deploy, alter production data, or run destructive production commands without explicit authorization.
- Report deployment prerequisites, risks, verification results, and rollback steps.

### 18. Backend and Supabase are the single source of truth

- All dynamic business data must be persisted in and retrieved from the backend/database; Supabase PostgreSQL is the system of record for application data.
- The frontend must not hardcode client records, campaign names, lead records, dashboard metrics, workflow statuses, reminders, calendar events, content records, invoices, commitments, or other business configuration.
- The frontend may contain static presentation content such as labels, icons, layout structure, and non-business UI copy.
- Fetch dynamic data through the established backend API or through appropriately secured Supabase client queries where the existing architecture permits direct access.
- Keep authorization, business rules, validation, and sensitive operations on trusted backend/server-side layers. Never expose the Supabase service-role key or other privileged credentials in the frontend.
- Enforce authentication, client/tenant ownership, and Row Level Security for every client-scoped data operation. Frontend filtering is not an authorization boundary.
- Dashboard totals, badges, summaries, dropdown options, and status counts must be derived from persisted backend data, not duplicated constants.
- Use typed response contracts, loading/error/empty states, and safe handling for missing data. Do not use mock or seed data in production paths.
- When a required data model or API is missing, inspect the schema and propose a safe migration/API design before implementing. Do not simulate persistence in frontend state.
- Treat the database/backend as the source of truth; frontend state is a presentation cache and must be refreshed or reconciled after successful mutations.

## Mandatory development workflow

Every task must follow this sequence:

1. **Understand** — Restate the requested outcome and acceptance criteria. Identify what is in scope and out of scope.
2. **Inspect** — Read the relevant files and trace the current UI, API, service, database, permission, and integration flow.
3. **Map impact** — Identify direct dependencies, shared components, API consumers, data changes, and regression risks.
4. **Clarify** — Ask about material ambiguities. Do not guess at business rules or security behavior.
5. **Plan** — Propose the smallest implementation, files likely to change, tests, and any migration or rollout steps.
6. **Implement** — Follow existing conventions and reuse appropriate code. Keep changes focused and isolated.
7. **Validate** — Run relevant tests and quality checks; manually verify important workflows where possible.
8. **Regression-check** — Verify neighboring functionality and existing workflows that could be affected.
9. **Document** — Update relevant documentation, API/schema notes, and operational instructions.
10. **Report** — Summarize what changed, files touched, tests run and results, assumptions/limitations, risks, and any follow-up work.

## Definition of done

A task is complete only when:

- The requested behavior is implemented and acceptance criteria are met.
- Existing unrelated functionality remains intact.
- Authorization and client/tenant data isolation are verified where relevant.
- API and database changes are compatible and safe.
- Relevant tests and quality checks have been run, with results reported honestly.
- Relevant documentation is updated.
- No secrets or sensitive data are exposed.
- Known limitations, risks, and follow-up actions are clearly reported.

## Priority when rules appear to conflict

1. User-approved requirements and applicable security/data-protection obligations take priority.
2. Preserve existing production behavior and data unless a change is explicitly required and approved.
3. Prefer the smallest safe, backward-compatible implementation.
4. If a conflict cannot be resolved without a material assumption or risk, stop and ask for clarification.

---

**Enforcement:** All AI coding agents and human contributors working on IntelEra DM Portal must read and follow this constitution before making changes.

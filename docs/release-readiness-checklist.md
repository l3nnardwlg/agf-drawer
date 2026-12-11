# Release readiness checklist

Before publishing a release, verify the following in a disposable test environment.

- [ ] Install dependencies from the lockfile and run typecheck, lint, tests and build.
- [ ] Verify database migrations and connector catalog seeding on a fresh database.
- [ ] Test workspace isolation and role-based permissions with two independent workspaces.
- [ ] Verify symmetrical cable search and physical unit assignment/return workflows.
- [ ] Test storage hierarchy cycle prevention and movement history.
- [ ] Verify session expiry, CSRF protection and secret redaction.
- [ ] Build the production container and verify the health endpoint.
- [ ] Restore a database backup into a disposable database and verify inventory integrity.
- [ ] Review dependency and container vulnerability findings before release.

Record the tested commit, environment, results and unresolved findings before approving a release. This checklist is a proposed verification plan, not evidence that checks have passed.

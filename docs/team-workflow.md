# Ray Atelier team workflow

This file assigns future development responsibilities. It does not change the author of existing commits.

| Contributor | Frontend responsibility | Backend responsibility |
| --- | --- | --- |
| skzx1 | App integration, shared Tailwind styles, order progress and release checks | Order transactions, reservation consistency, packing/delivery integration and deployment |
| ChinnaphatUwU | Account forms, customer cart/confirmation UI and accessibility | Authentication routes, sessions, request validation and authorization checks |
| anqrr | Catalog, fish details, inventory dashboard and delivery schedule UI | Schema, database adapter, inventory data and local demo fixtures |

## Starting branches

- Frontend: work/chinnaphat-account-ui and work/anqrr-catalog-inventory.
- Backend: work/chinnaphat-auth-api, work/anqrr-database-inventory and work/team-integration.
- main remains the deployed baseline. Each member should first accept the pending repository invitation.

## Tasks to review and implement

### Account and authentication work

1. Review the login and registration forms against their actual validation contracts; fix only confirmed gaps.
2. Review customer cart and confirmation keyboard/focus behavior and implement necessary accessibility fixes.
3. Add or improve tests only for uncovered authentication and authorization boundaries.
4. Verify customer form errors are actionable and preserve the entered safe fields after a rejected request.

### Catalog and database work

1. Review the catalog and stock screens against the current schema and fix confirmed mismatches.
2. Check inventory and schedule validation at their numeric/date boundaries.
3. Review local setup instructions and fixtures for a fresh clone without production credentials.
4. Review migration constraints and add targeted checks only where existing tests do not cover a material invariant.

### Integration work

1. Review changes as small pull requests grouped by behavior.
2. Recheck checkout, payment evidence, packing, delivery and customer receipt after integration.
3. Verify deployment origins, API proxy and session behavior using a separate test database.
4. Keep the report's implementation mapping aligned with changes to the API and schema.

## Commit and validation rules

- Each contributor commits their actual reviewed changes through their own account.
- One commit should describe one meaningful behavior or documentation change. Do not use empty commits to reach a quota.
- Run the checks relevant to the change. Backend unit/integration tests use isolated PGlite by default; the Neon test is opt-in.
- Do not run migrations, seeds or transaction tests against production while preparing a change.
- Never commit .env.local, credentials, local databases, uploads, coursework, screenshots or generated test reports.
- Keep frontend and backend in their separate repositories.

# ARTIFEX Platform API foundation

This Worker is the shared API foundation for Main Site user publishing and the Official Store. The separate premium Owner Portal is intentionally deferred and will later consume the same API.

## Current phase scope

This first foundation slice provides:
- Worker entrypoint and health/readiness endpoints.
- Strict origin allowlist and no-store/security response headers.
- D1 metadata schema for identity/session records, Owner access, user projects/revisions/publications, publishing jobs, official products/versions/assets, orders, entitlements, subscriptions, GitHub artifact mapping, settings and audit events.
- A Node built-in test suite.

It deliberately does **not** yet implement sign-in, sessions, GitHub publishing, Store APIs, checkout or payments. Those must not be represented as available features until their security and provider flows are implemented and tested.

## Storage rules

- Cloudflare R2 is not used.
- D1 stores metadata only; it must not hold full HTML/CSS/JS bundles.
- GitHub repositories hold versioned source bundles and published static output.
- The Worker will later use a restricted GitHub App installation token. No GitHub token/private key may be exposed to browser code.

## Local tests

```bash
node --test tests/platform-api.test.mjs
```

## Local Worker development

Install Wrangler as a project-local development dependency in the next infrastructure setup step, or use `npx wrangler`:

```bash
npx wrangler dev workers/artifex-platform-api/worker.mjs
```

The Worker can start without D1 for liveness checks; readiness correctly returns 503 until a D1 binding is configured.

## D1 migration

After the production/staging D1 databases are created and their IDs are known:

```bash
npx wrangler d1 execute artifex-platform-staging --local --file=workers/artifex-platform-api/migrations/0001_initial.sql
npx wrangler d1 execute artifex-platform-staging --remote --file=workers/artifex-platform-api/migrations/0001_initial.sql
```

Do not run the remote command until the correct D1 database is provisioned and selected. Keep staging and production databases separate. Do not put database IDs, API tokens, GitHub App private keys or payment secrets in source control.

## Next implementation gates

1. Select and implement the account authentication provider and secure session lifecycle.
2. Provision staging D1 and bind it to the Worker.
3. Add authenticated project ownership APIs and audit logging.
4. Configure a restricted GitHub App and implement the publishing state machine.
5. Add Store catalogue and protected Owner product APIs.
6. Add buyer entitlements and verified payment integration only after a provider is selected.

## Staging environment provisioned

A dedicated Cloudflare staging database has been provisioned in APAC and the initial migration has been applied.

- D1 name: `artifex-platform-staging`
- D1 ID: `47d92f87-3961-4dee-b6b0-42be191c618c`
- Worker: `artifex-platform-api-staging`
- Base URL: `https://artifex-platform-api-staging.sbn50088.workers.dev`
- Liveness: `/health/live`
- Readiness: `/health/ready`
- Metadata: `/v1/meta`

The staging Worker is bound to the staging D1 database. No production Worker or production database has been created or modified. The public endpoint is a staging service only; write/auth/store/publishing capabilities remain disabled.

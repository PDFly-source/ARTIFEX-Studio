# Main Site delivery plan — first two priorities (Owner Portal later)

**Hard constraint: no Cloudflare R2.** This plan takes priority over the separate Owner Portal. Keep the current local-first editor and existing GitHub Pages + Cloudflare Pages Studio deployments intact.

## Existing product baseline to preserve
- Next.js static export frontend.
- Dexie/IndexedDB stores local artifacts and versions.
- Gifts, export, backup/restore, editor preview and local workflows must continue to work offline.
- Current Pages workflow only deploys the frontend; it does not provide user identity, a backend API or dynamic project publishing.
- Local data must never upload automatically.

## Priority 1 — User HTML5 projects with live URLs
Main Site UI:
- Add Publish / Update / Unpublish actions to project details and a Published Projects section in My Projects.
- Require sign-in for cloud publishing; local editing stays available without an account.
- Explicit consent before uploading a project; explain that published content is public.
- Let user set a public slug/title; show deployment state, live URL, Copy URL, Open Live, update history and retry.
- Update creates an immutable revision. Unpublish disables the public route but preserves local IndexedDB content.
- Users can publish and share their own work, but cannot sell, list, transfer or monetize it in ARTIFEX Store.

No-R2 infrastructure:
- Cloudflare Worker API for auth, ownership checks, validation, quotas, publish jobs and deployment orchestration.
- Cloudflare D1 for accounts, project metadata, publication state, immutable revisions, job state, quotas and audit events.
- Restricted GitHub App credentials held only as Worker secrets; Worker commits validated bundles into a dedicated publication repository. No browser-to-GitHub writes, PATs or private keys in frontend.
- Dedicated Cloudflare Pages site for published project folders, on a separate origin from Studio/API to isolate untrusted user HTML/JS.
- Mark Published only after the exact Pages deployment completes and an HTTP smoke check confirms the expected route.
- Validate archive paths, MIME types, file count and byte limits. Add quotas, rate limits, retry/backoff, conflict handling and abuse/takedown controls.
- GitHub API and Pages limits must be measured. If quotas are inadequate, pause and request a new architecture decision; do not add R2.

## Priority 2 — Official ARTIFEX Store and buyer copies
Main Site UI:
- Store landing page, categories, search, filters, product details, responsive preview, screenshots, changelog, version, license and price.
- My Purchases / Buyer Library and Add to My Projects.
- Official owner products support free, one-time purchase and subscription.
- Buyers get independent editable copies in their workspace and can publish those copies under their own live URL.
- Buyer copies retain product/version/license provenance. Buyers cannot edit the original listing or re-list/resell through ARTIFEX.
- User-created projects have no seller dashboard, seller role or product listing API.

Owner product controls before the full Owner Portal:
- Build only a minimal protected Owner product-management route/API as a temporary management surface.
- Owner can create/edit/archive official listings, upload product packages, publish immutable versions, choose access model/pricing and manage featured placement.
- Owner role is provisioned server-side/out-of-band. Every management endpoint checks role server-side; never trust frontend flags.
- The full premium separate Owner Portal is deferred until Priority 1 and Priority 2 are working end-to-end.

Payments:
- Provider-neutral adapter only initially.
- Free claims may grant entitlement server-side.
- Paid checkout remains disabled until a provider is explicitly selected, configured and tested with signed webhook verification.
- Never grant access from a redirect, query parameter or client callback. Verify provider status/signature, event freshness and idempotency server-side.
- Handle refunds, chargebacks, subscription renewal, cancellation and expiry before enabling paid plans.

## Suggested D1 records
users, sessions, owner_access, audit_events, projects, project_revisions, publications, publish_jobs, store_products, store_product_versions, product_assets, orders, entitlements, subscriptions, webhook_events, github_repositories, github_artifacts, platform_settings. Store metadata, repository paths, commit/deployment IDs and checksums only; not full source bundles.

## Delivery order
1. Worker/D1 identity, session, role middleware, API contract, migrations and audit foundation.
2. GitHub App integration and publish job/deployment state machine.
3. Main Site Publish/Update/Unpublish UI, Published Projects and live URL smoke tests.
4. Main Site Store catalogue and product detail/preview.
5. Protected minimal Owner product-management APIs and package/version publishing.
6. Buyer library, entitlement checks and independent copies.
7. Payment integration only after provider selection and webhook verification.
8. Separate premium Owner Portal later, consuming the same API and D1 records.

## Acceptance gates
- No R2 buckets, bindings, SDKs, APIs or hidden R2 dependency.
- Two users cannot access or mutate each other's private project records.
- Failed deployments never produce a false live URL.
- Unpublish disables public route without deleting local source.
- Only Owner can manage official Store listings.
- Buyer without entitlement cannot retrieve paid package.
- Verified payment grants one entitlement even on webhook replay.
- Buyer copy is independent and cannot be resold.
- Existing offline editor, Gifts, backups and restore remain compatible.
- Staging tests and explicit production approval required before rollout.
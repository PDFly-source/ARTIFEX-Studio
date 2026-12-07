# ARTIFEX Studio — Live Publishing & Owner Marketplace Roadmap

**Status:** Product architecture proposal / Phase 0  
**Product direction:** Local-first HTML5 creation workspace + optional cloud publishing + owner-operated digital marketplace.

## 1. Product vision

ARTIFEX Studio has two distinct product surfaces that share one editor, preview engine, project format, and publishing pipeline:

1. **My Projects** — users create or import HTML5 projects, save them privately, publish a live version, update it later, and share a stable URL.
2. **Marketplace** — the Studio Owner publishes original templates and complete HTML5 projects for free, one-time purchase, or subscription access. Buyers can preview, acquire a licence, add a copy to My Projects, edit it, and publish their own live version.

The current local-first workspace remains useful without an account. Cloud features are opt-in and must not silently upload private files.

## 2. Non-negotiable product rules

- Preserve current IndexedDB-first artifact storage, backup/restore, version history, offline PWA, and GitHub Pages + Cloudflare Pages app deployments.
- Never silently upload a user's source, assets, or project data. Show exactly what will be published and request an explicit publish action.
- A user's private draft is not public. Only a successful explicit publish creates a public URL.
- Publishing creates an immutable release snapshot. Later edits do not change the currently live version until the user publishes again.
- Every project has an owner, visibility, status, version, publish history, and stable project identifier.
- Marketplace purchases grant a licence to use a copy; they do not transfer ownership or copyright of the original template.
- A buyer's copy is independent: editing or deleting it must not modify the owner's marketplace listing or another buyer's copy.
- Keep user-created projects, owner catalogue projects, and buyer-owned copies in separate logical namespaces.
- Never expose Cloudflare secrets, payment credentials, or admin credentials in browser code, static exports, or GitHub source.
- Do not promise one-view or expiry guarantees that a static public URL cannot enforce. Server-enforced access requires the publishing service to check the rule on every request.

## 3. User journeys

### A. User-created project

1. Create from blank, import HTML/ZIP, or start from a marketplace template.
2. Save locally in My Projects (existing IndexedDB storage).
3. Click **Publish** and review the project title, URL slug, included files/assets, public visibility, and safety checks.
4. Sign in / create a cloud publishing identity only when first enabling cloud features.
5. Upload a release snapshot; receive a stable URL such as `https://<live-host>/p/<public-slug>`.
6. Copy/share the URL or QR code.
7. Edit locally and choose **Publish update** to replace the live release with a new immutable version.
8. Pause/unpublish or delete the hosted release from the project's publishing settings.

### B. Owner marketplace project

1. Owner creates the source project in the ARTIFEX Studio repository, under `marketplace/catalog/<project-slug>/`, with HTML, assets, metadata, screenshots, preview, version, licence, and pricing configuration.
2. A catalogue validation workflow checks required files, metadata, security, preview, and package integrity.
3. Owner publishes the listing to the Marketplace catalogue.
4. Visitor sees a preview and clear price/licence information.
5. Buyer completes checkout; the server verifies the payment with the configured provider before granting entitlement. Never unlock based only on a browser success redirect.
6. Buyer chooses **Add to My Projects**. The platform creates an independent copy in their workspace.
7. Buyer edits and publishes their copy through the normal publishing pipeline.
8. Owner can release updates; buyers can see update notes and choose whether to update their copy. Never overwrite buyer customisations automatically.

## 4. Product navigation and screens

### Main navigation
- Dashboard
- Editor
- My Projects
- Live Sites
- Marketplace
- My Purchases
- Templates (owner catalogue and personal saved templates)
- Version History
- Backup & Restore
- Account & Publishing Settings

### My Projects
- Grid/list, search, tags, collections, status (Draft / Published / Unpublished / Error).
- Project detail with editor, preview, versions, publish history, live URL, visibility and actions.
- Local-only projects must remain clearly distinguishable from cloud-published projects.

### Publishing flow
- Preflight: index.html, asset references, missing files, external dependencies, unsafe scripts, file size/count limits.
- Visibility: Public URL initially; private/password-protected access can be a later server-enforced feature.
- Slug availability and rename/redirect policy.
- Publish progress, retry-safe upload, release ID, rollback to a prior release, unpublish.
- A public page must be served with restrictive security headers and correct content types. HTML projects are untrusted content and must not execute in the ARTIFEX Studio origin.

### Marketplace
- Categories, search, filters, free/paid, one-time/subscription, product detail, screenshots, live demo, changelog, reviews (later).
- Owner console: create listing, upload package, set price, set licence, publish/unpublish, view sales/entitlements, issue refunds where supported.
- Buyer library: purchases, active subscriptions, download package, add a fresh copy, see updates.

## 5. Technical architecture

### Keep the existing static app
- Next.js static export remains the ARTIFEX Studio application shell.
- GitHub Pages and Cloudflare Pages continue to host the app UI independently.
- Existing local-first IndexedDB remains the default private workspace.
- Add a typed API client and cloud-feature capability detection; do not make the editor depend on the cloud API.

### Cloud control plane (proposed)
- **Cloudflare Worker API:** authentication/session, project metadata, publishing orchestration, marketplace catalogue, entitlements, signed upload/download grants, owner administration.
- **D1:** accounts, projects, releases, domains/slugs, marketplace listings, orders, entitlements, subscriptions, audit events, webhook idempotency.
- **R2:** immutable project release bundles and marketplace package assets. Use private buckets and short-lived signed access through the Worker; never expose bucket credentials.
- **Cloudflare Pages:** continue serving the ARTIFEX Studio frontend.
- **Live delivery:** a separate Worker-backed host serves `/p/<slug>` from the currently published R2 release. Prefer a dedicated hostname/subdomain so user HTML is isolated from the app origin. A `workers.dev` URL can be used for development; production custom hostname setup is a launch prerequisite for branded stable URLs.
- **GitHub repository:** owner-authored catalogue source and reviewable project development. GitHub is the source-of-truth for owner-maintained project source, not the storage location for every user's private projects.

### Project URL model
- App: `https://artifex-studio.pages.dev`
- User live project (proposed): `https://<live-host>/p/<slug>`
- Owner marketplace demo (proposed): `https://<live-host>/demo/<catalogue-slug>`
- These are target patterns, not live URLs until the Worker, storage, domain and routing are implemented.

### Suggested data model (initial)
- `users`: id, email, display_name, role, created_at, status
- `projects`: id, owner_user_id, source (user | owner_catalogue | buyer_copy), title, slug, visibility, local/cloud status, created_at, updated_at
- `project_releases`: id, project_id, version, r2_object_key, checksum, size_bytes, published_at, status, created_by
- `project_domains`: id, project_id, hostname, path, verified_at, status
- `marketplace_listings`: id, catalogue_project_id, title, description, price_type, price_amount, currency, licence, status, current_version
- `orders`: id, buyer_user_id, listing_id, provider, provider_order_id, provider_payment_id, amount, currency, status, created_at
- `entitlements`: id, buyer_user_id, listing_id, order_id, entitlement_type, starts_at, expires_at, status
- `subscriptions`: id, buyer_user_id, listing_id, provider_subscription_id, status, current_period_end
- `webhook_events`: provider, event_id, received_at, processed_at, status (unique provider + event_id)
- `audit_events`: actor, action, target_type, target_id, metadata, created_at

All payment amounts use integer minor units. Provider verification and webhook signature validation happen server-side. Subscription access is checked against server-side entitlement state.

## 6. Pricing and licence model

Support three catalogue modes:
- **Free:** buyer can add a copy without payment.
- **One-time purchase:** one verified payment grants a perpetual licence to the specified major version or licence terms.
- **Subscription:** access is valid only while the subscription entitlement is active. Define what happens to previously published buyer sites after cancellation before launch; recommended default is a grace period followed by a clear warning and then unpublish/limited access, never a silent surprise.

Keep payment provider integration pluggable. Do not select or promise a payment gateway until merchant eligibility, fees, refund support, webhook verification, recurring billing, and legal requirements are confirmed. Do not store card/UPI credentials.

## 7. Security, privacy, and abuse prevention

- Separate the app origin from user-published HTML origin.
- Treat all uploaded ZIP/HTML/JS/CSS/assets as untrusted. Enforce archive traversal checks, MIME validation, file count/size limits, malware scanning where available, and decompression limits.
- Apply CSP and sandbox/isolation headers to public project delivery; do not let user code read ARTIFEX cookies, IndexedDB, or API session tokens.
- Use HttpOnly, Secure, SameSite cookies for sessions; CSRF protection for state-changing actions; rate limits and audit logs.
- Owner/admin actions require server-verified role checks, not hidden UI controls.
- Verify payment webhooks, use idempotency keys, and reconcile provider status before granting access.
- Provide report-abuse, takedown, owner contact, refund policy, privacy notice, terms, and copyright/licence process before public marketplace launch.
- Add quotas and retention policy so free hosting cannot become unlimited or create unexpected costs.

## 8. Phased implementation plan

### Phase 0 — Product architecture and repo audit
- Document product boundaries, user journeys, URL model, data model, security rules, pricing modes, and deployment constraints.
- Audit existing IndexedDB artifact schema, editor save/import/export, static hosting, and existing Cloudflare setup.
- Deliver architecture decision record and implementation backlog.
- **Exit:** architecture reviewed; no production behaviour changed.

### Phase 1 — Local project management foundation
- Add a first-class My Projects layer over existing artifact storage without duplicating or corrupting current artifacts.
- Add project metadata, project detail, local status, and migration-safe tests.
- Add explicit distinction between personal projects, owner catalogue source, and buyer copies.
- **Exit:** existing user data and backups remain compatible; create/edit/duplicate/archive/restore tests pass.

### Phase 2 — Publishing UX and release packaging (local simulation only)
- Build Publish preflight, manifest, release snapshot, URL preview, publishing history UI and unpublish states.
- Add deterministic ZIP package generation and checksum.
- Keep publishing disabled behind a feature flag until the backend is ready; do not show fake live URLs.
- **Exit:** all client-side validation and package tests pass.

### Phase 3 — Cloud publishing service
- Provision Worker API, D1 migrations, private R2 bucket, auth/session, upload grants, release records, live delivery Worker and isolated hostname.
- Add upload, publish, update, rollback, unpublish and delete APIs.
- Add quotas, abuse controls, security headers, audit events and operational monitoring.
- **Exit:** end-to-end test publishes a project, reads the public URL, updates it, rolls back and unpublishes it; no cross-project access.

### Phase 4 — Owner catalogue and marketplace (free listings first)
- Add owner-only catalogue management and repository-backed catalogue project workflow.
- Build public marketplace catalogue, product detail, demo hosting, licence metadata and buyer library.
- Add free acquisition and independent buyer-copy creation first.
- **Exit:** owner can publish a free template and a test buyer can acquire a copy without affecting the source listing.

### Phase 5 — Verified one-time payments
- Select a supported payment provider after eligibility and cost review.
- Add checkout creation, verified webhooks, idempotent order processing, entitlement grant, receipts, cancellation/refund state and admin reconciliation.
- **Exit:** payment success/failure/pending/refund/replay tests pass; no browser-only entitlement grants.

### Phase 6 — Subscriptions and commercial operations
- Add recurring billing, renewal/cancellation, grace periods, failed-payment handling, entitlement expiry, invoices/receipts and owner sales analytics.
- **Exit:** subscription lifecycle and hosted-project access rules are tested end-to-end.

### Phase 7 — Production readiness
- Security review, accessibility, mobile QA, load/abuse tests, backup/restore, legal pages, pricing/quota disclosure, incident and takedown workflows.
- Canary rollout and rollback plan.
- **Exit:** release checklist signed off; existing local-first app and GitHub Pages deployment remain healthy.

## 9. Acceptance criteria for the full vision

- A user can create, save locally, publish, share, update, roll back and unpublish an HTML5 project.
- Each published project has a stable public URL and serves its assets correctly.
- Publishing never happens without explicit user confirmation.
- Owner can develop each catalogue project as a separately versioned source folder in the GitHub repository and publish it as a listing/demo.
- A buyer can purchase or subscribe, receive a verified entitlement, create an independent editable copy, and publish that copy.
- Owner catalogue updates never overwrite buyer modifications.
- Payment status is verified server-side and webhooks are idempotent.
- User HTML cannot access ARTIFEX app data, credentials, or another user's projects.
- Existing offline editing, local storage, backups, and current hosting continue to work if cloud services are unavailable.

## 10. Explicit decisions still required before paid launch

- Production live-host domain and DNS ownership.
- User sign-in method and account recovery policy.
- Hosting quota / free tier / paid limits and project retention.
- Payment provider availability for the owner's business profile and country.
- Subscription cancellation policy and what happens to already-published sites.
- Marketplace licence terms, refund policy, taxes, privacy/terms, and abuse/takedown contact.

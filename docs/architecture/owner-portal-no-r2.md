# ARTIFEX Studio — Owner Portal, Marketplace & Live Publishing (No R2)

**Status:** Architecture and implementation plan  
**Decision:** Cloudflare R2 is explicitly excluded.

## 1. Product structure

ARTIFEX will have three connected surfaces:

1. **Main Studio:** user editor, My Projects, personal publishing, official Store and buyer library.
2. **Owner Portal:** separately deployed, owner-only administration and publishing application with its own premium UI, navigation and URL.
3. **Shared platform:** one API, one identity/permission system, one D1 database, one publishing pipeline and one marketplace entitlement system.

The Owner Portal is a separate application surface, not a disconnected product. Both portals use the same canonical API and records. Changes made in Owner Portal must appear in the Main Studio Store and user experiences.

Suggested URLs:
- Main Studio: https://artifex-studio.pages.dev/
- Owner Portal: separate Cloudflare Pages project and owner hostname, configured during implementation.
- API: dedicated Cloudflare Worker hostname.
- Published projects: dedicated live-rendering hostname and stable project paths.

Do not assume cookies can be shared across unrelated pages.dev subdomains. Select a secure authentication flow for the final hostnames. Prefer a custom domain and shared parent-domain cookie when available; otherwise use short-lived access tokens and secure refresh handling. Never expose long-lived credentials to browser code.

## 2. Non-negotiable rules

- Users can create, import, edit, save, duplicate, version, export, publish, update, unpublish and delete personal HTML5 projects.
- A published project has a stable public live URL and share/copy-link action.
- Users cannot list, sell, submit or monetize personal projects through ARTIFEX Store. No user seller role, seller dashboard or user product-listing API exists.
- Only the server-authorized ARTIFEX Owner can create, edit, publish, price, archive and manage official Store products.
- Owner products support free, one-time purchase and subscription access.
- An entitled buyer receives an independent licensed copy in My Projects, can edit it and publish it using their own live URL.
- Buyers cannot change the original Owner listing, re-list it or resell it through ARTIFEX.
- Original Owner products and immutable versions remain Owner-controlled.
- Existing offline/local-first editing, IndexedDB projects, Gifts, versions, exports and backup/restore remain compatible.
- Local project data is never uploaded automatically. Publishing/sync is explicit and consent-based.

## 3. No-R2 storage and publishing architecture

R2 is excluded from infrastructure, bindings, deployment configuration, documentation and implementation.

- **Cloudflare D1:** users, session metadata, project metadata, publication metadata, Store catalogue, product versions, orders, entitlements, subscriptions, audit records, webhook idempotency and quotas. Do not store large HTML bundles in D1.
- **GitHub repository storage:** versioned HTML5 project bundles and official product source packages live in dedicated repositories controlled by the ARTIFEX Owner/organization. Organize artifacts by opaque project ID and immutable revision. Keep private source packages in private repositories. Only deliberately public static publication output belongs in a public publishing repository.
- **GitHub App/API:** Worker obtains short-lived installation tokens server-side and commits validated publication bundles. Never put a GitHub PAT, App private key or installation token in browser code, static config, logs or public source. Prefer a narrowly scoped GitHub App over a long-lived personal access token.
- **Cloudflare Worker API:** authentication, authorization, validation, upload coordination, GitHub commits/deployments, D1 metadata, entitlement checks and owner-only APIs.
- **Cloudflare Pages/GitHub Pages:** host Main Studio and the separately built Owner Portal. A dedicated static publishing site/repository serves published user project folders; GitHub commits trigger the Pages deployment workflow.
- **Optional Cloudflare KV:** not required initially. Do not introduce it as a hidden storage substitute without a separate capacity, consistency and cost review.

### GitHub-backed publishing trade-offs

GitHub becomes the artifact source of truth for published bundles and product packages. D1 remains the source of truth for ownership, status, permissions, entitlements and active revision metadata.

The implementation must handle GitHub API rate limits, repository/file-size limits, Pages deployment latency, commit conflicts, quotas and repository growth. Enforce per-user project/file/size quotas and publish throttling. Batch files into Git tree/commit operations where appropriate. Never claim a URL is live until the Pages deployment completes and an HTTP smoke check confirms the route.

If project size or usage exceeds agreed GitHub Pages/API quotas, pause and request an architecture decision. Do not silently migrate to R2.

## 4. Shared platform architecture

Main Studio and Owner Portal call the same API and use the same canonical records.

- Main Studio: editor, local project library, publish controls, Store catalogue, buyer library and account settings.
- Owner Portal: product studio, catalogue management, user/project oversight, publication control, orders/entitlements, subscriptions, storefront content, audit and platform health.
- Worker API: authentication, authorization, validation, payment verification, GitHub integration and audit.
- D1: canonical application metadata and transactional records.
- GitHub: versioned source bundles, product package files and static publication output.
- Pages: frontend hosting and public static project delivery.

No direct browser-to-GitHub write access. No frontend-only authorization. No duplicate database or shadow product catalogue in Owner Portal.

## 5. Owner Portal — premium administration experience

Design direction: attractive, professional, premium, minimalist, responsive and mobile-first. Use ARTIFEX logo, typography, color tokens and visual identity. Keep visual consistency with Main Studio while giving Owner Portal a distinct command-center layout. Include polished loading, empty, error, permission-denied, success and destructive-confirmation states. Ensure accessible contrast, keyboard navigation, responsive tables/cards and clear status indicators.

### Navigation and modules

1. **Overview**
   - Revenue and sales summaries, only when payment provider is configured and verified.
   - Published products, active subscriptions, buyers and recent activity.
   - Project publication status, failed deployments and pending actions.
   - Quick actions: Create Product, Publish Update, Manage Catalogue.

2. **Product Studio**
   - Create a product from an Owner project or package upload.
   - HTML5 preview and responsive device previews.
   - Metadata: title, slug, description, category, tags, thumbnail, gallery, changelog and version.
   - Access model: free, one-time or subscription.
   - Pricing/currency, sale state, release notes and license terms.
   - Draft, preview, publish, update, archive and rollback.
   - Immutable product versions and checksum display.

3. **Template & Product Catalogue**
   - Search, filter, sort, category management and featured placements.
   - Free/paid/subscription labels.
   - Draft, published, scheduled, archived and disabled states.
   - Duplicate Owner product into a new product draft.
   - Version history and publication health.

4. **Project & Publishing Manager**
   - View publication records and deployment history.
   - Publish, update, rollback and unpublish controls.
   - Live URL preview and copy.
   - Failed build diagnostics and retry.
   - Per-project file count, revision and checksum.
   - GitHub repository/commit/deployment references.
   - Never expose private repository credentials or private source packages to buyers.

5. **Buyer & User Management**
   - Search users and view account status.
   - View project metadata and publication status subject to privacy policy.
   - Suspend/reactivate accounts with reason and audit trail.
   - View purchases and entitlements.
   - No impersonation by default. Any future support impersonation must require explicit time-limited audited elevation and a visible banner.

6. **Orders & Payments**
   - Orders, payment status, provider references, refunds and chargebacks.
   - Reconciliation and webhook delivery status.
   - Idempotent event processing.
   - Provider configuration status and test mode.
   - Paid checkout stays disabled until a real provider is configured and server-side verification passes.

7. **Subscriptions & Access**
   - Plans, billing periods, active/cancelled/expired states.
   - Entitlement grants/revocations with reason.
   - Renewal, grace period and expiry policy.
   - Refund/chargeback effects on entitlements.

8. **Storefront & Content**
   - Store homepage sections, featured products, categories, banners and announcements.
   - Product preview and listing SEO metadata.
   - Publish/unpublish content changes.

9. **Analytics & Reports**
   - Product views, conversion funnel, purchases, refunds, active subscriptions and publication counts.
   - Date range and product filters.
   - CSV export with permission checks.
   - Distinguish verified figures from estimates.

10. **Platform Settings**
    - Owner profile and security settings.
    - API/provider status without revealing secret values.
    - GitHub App connection health and repository mapping.
    - Publishing quotas and limits.
    - Maintenance banner, feature flags and release information.

11. **Security & Audit**
    - Owner login/session history.
    - Audit log for product, pricing, user, entitlement and publication changes.
    - Failed authorization attempts and webhook verification errors.
    - Session revoke and emergency Store/publishing disable controls.

12. **System Health**
    - Worker API health, D1 migration version, GitHub API rate-limit state.
    - Pages deployment status and latest commit.
    - Failed publish queue and retry controls.
    - Payment webhook health.
    - Clear diagnostics without leaking secrets.

## 6. Permission model

Roles:
- **user:** personal projects and public Store browsing.
- **buyer:** user permissions plus product entitlements. Buyer is an entitlement state, not a privileged admin role.
- **owner:** full Owner Portal administration, verified server-side.

Owner identity is provisioned out-of-band. Public registration cannot choose the Owner role. Every Owner API endpoint checks the authenticated server-side role and logs sensitive mutations. Hiding Owner Portal links in Main Studio is not security. User project APIs enforce project ownership. No user seller or listing endpoints exist. Owner cannot bypass payment verification or provider settlement truth.

## 7. D1 data model

Suggested tables:
- users, sessions, owner_access, audit_events
- projects, project_revisions, publications, publish_jobs
- store_products, store_product_versions, product_assets
- orders, entitlements, subscriptions, webhook_events
- github_repositories, github_artifacts, platform_settings

Store file paths, repository IDs, commit SHAs, checksums and deployment IDs in D1. Do not store full HTML bundle bodies in D1. Add indexes, foreign keys, uniqueness constraints and migrations with rollback notes.

## 8. User live-publishing flow

1. User explicitly selects Publish in My Projects.
2. Client validates project structure and prepares a deterministic bundle manifest.
3. Worker authenticates user, enforces project ownership and quotas, and validates paths/files.
4. Worker stages a publish job and records an immutable revision.
5. Worker uses a short-lived GitHub App installation token to commit bundle files into the designated publication repository under an opaque project/revision path.
6. Publishing workflow builds/deploys the static publication site to Pages.
7. Worker checks workflow/deployment completion and performs an HTTP smoke check against the expected URL.
8. Only after success does D1 mark publication live and return its stable URL.
9. Update creates a new immutable revision and switches the active route only after successful deployment.
10. Unpublish removes or disables the public route through a controlled commit/deployment and marks the record unpublished. Local project data remains untouched.

## 9. Owner product publishing and purchase flow

1. Owner creates a product from an Owner-owned project/package.
2. Worker verifies Owner role and stores the product package in a private GitHub repository.
3. Owner previews product, chooses free/one-time/subscription access and publishes the listing.
4. Free claim creates an entitlement server-side.
5. Paid checkout is created by a configured provider. Browser redirects alone never grant access.
6. Worker verifies signed provider webhooks/server-side payment status and processes events idempotently.
7. Entitled buyer requests Add to My Projects.
8. Worker verifies current entitlement and copies the approved product version into the buyer's workspace/personal project workflow.
9. Buyer edits and publishes their copy independently.
10. Product source package and original listing remain Owner-controlled; no buyer re-list/resale path exists.

## 10. Security and privacy

- Use secure authentication compatible with final domains; prefer secure HttpOnly cookies where domain topology permits, otherwise short-lived access tokens with secure refresh handling.
- Hash session tokens at rest, expire sessions, support revocation and CSRF protection for cookie-authenticated mutations.
- GitHub App private key and payment secrets live only in Worker secrets.
- Never log secrets, access tokens, full payment payloads or private source contents.
- Validate HTML, CSS, JS, asset paths, archive expansion, MIME types, file count and total size.
- Published user HTML is untrusted. Serve it on a separate origin from authenticated Studio/API, with restrictive security headers and no access to Studio cookies/local storage.
- Verify GitHub and payment webhook signatures; reject replay and duplicate events.
- Use audit logs for Owner actions and rate limits for sensitive endpoints.
- Backups and exports preserve existing local-first data compatibility.

## 11. Phased implementation

### Phase 0 — Architecture gate (this document)
- Confirm no-R2 architecture, product rules, Owner Portal scope, shared service model and GitHub-backed publishing constraints.
- No application behavior changes in this phase.

### Phase 1 — Platform foundation
- Audit current code and existing Worker/Pages configuration.
- Define D1 schema and migrations.
- Implement auth/session, Owner provisioning, role middleware, audit log and API contracts.
- Create separate Owner Portal application shell and deployment pipeline.
- No public project publishing or paid checkout yet.

### Phase 2 — GitHub publishing engine
- GitHub App integration, repository mapping, deterministic bundle commits, publish job state machine and Pages deployment checks.
- Implement user publish/update/unpublish and stable URL.
- Add quotas, rollback, retry and isolation tests.

### Phase 3 — Owner Portal Product Studio
- Build premium responsive Owner Portal UI and owner-only catalogue/product/publishing controls.
- Connect it to the same API and D1 records as Main Studio.
- Add owner audit and permission tests.

### Phase 4 — Main Store and buyer library
- Build Store catalogue, product details, preview, claim/buy flow and buyer library.
- Add copy-to-My-Projects provenance and no-resale constraints.

### Phase 5 — Payments and subscriptions
- Select and configure a supported payment provider.
- Implement verified webhook processing, orders, refunds, chargebacks and subscription lifecycle.
- Keep paid checkout disabled until end-to-end verification passes.

### Phase 6 — Hardening and release
- Test account isolation, Owner authorization, GitHub token handling, publish retries, deployment failures, URL revocation, webhook replay, entitlement expiry and backup compatibility.
- Run lint, tests, typecheck, static build and browser regression suites.
- Deploy staging first; production rollout requires successful smoke tests and explicit release approval.

## 12. Definition of done

- No R2 bucket, binding, API or storage code is used.
- Main Studio and Owner Portal are separately presented but share one backend and canonical data.
- Owner Portal has full server-authorized administration for approved modules.
- Existing local-first projects, Gifts, versions and backup/restore continue to work.
- Users can publish stable live URLs and revoke them without losing local projects.
- Users cannot sell or list their projects.
- Only Owner can publish official Store products.
- Buyers receive independent copies and cannot modify/resell original products.
- Paid entitlements are granted only after verified provider confirmation.
- Publication is marked live only after Pages deployment and HTTP smoke check.
- All privileged actions are audited and all secrets remain server-side.

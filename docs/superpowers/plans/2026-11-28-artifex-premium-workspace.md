# ARTIFEX Studio Premium Workspace Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a cohesive premium, mobile-first ARTIFEX Studio interface without changing existing product behavior or the live deployment.

**Architecture:** Preserve the existing Next.js 15, React 19, Tailwind CSS v4 application and all current feature components. Evolve shared theme tokens and shell styling first, then refine the editor and feature-view presentation in small slices, with regression checks for existing workflows.

**Tech Stack:** Next.js, React, TypeScript, Tailwind CSS v4, existing project test scripts and Puppeteer E2E tests.

**Spec:** `docs/superpowers/specs/artifex-premium-workspace-redesign.md`

## Global Constraints
- All changes stay on `redesign/artifex-premium-workspace`; do not modify `main`.
- No paid services, new runtime dependencies, backend services, or account requirements.
- Preserve IndexedDB persistence, CodeMirror editing, sandboxed preview, exports, backup/restore, version history, collections, inspectors, device lab, command palette, privacy center, PWA/offline behavior, and Gift Studio.
- Preserve GitHub Pages base-path behavior and existing import/export formats.
- Maintain light/dark themes, accent selection, keyboard access, focus visibility, and reduced-motion support.
- Do not merge or deploy without explicit user approval.

## Review Focus
- Narrow Android viewport: every navigation destination and primary action remains reachable without horizontal page overflow.
- Theme variants: light/dark and all existing accent palettes retain readable contrast.
- Editor lifecycle: tabs, editor, preview, and toolbar remain functional and correctly sized.
- Offline mode: styling and navigation do not introduce runtime network dependencies.
- Gift receiver route: fragment-based gift links still render the receiver rather than the workspace.

---

### Task 1: Establish design tokens and visual foundation

**Files:**
- Modify: `app/globals.css`
- Test: existing CSS/theme and app test coverage; add a focused static contract test only if the repository already has a suitable pattern.

**Interfaces:**
- Consumes: existing CSS variables and `data-accent` theme selectors.
- Produces: consistent warm-coral primary palette, secondary violet, surface hierarchy, typography tokens, and accessible interaction states without removing theme variants.

- [ ] Inspect all existing theme selectors and shared component class usage before changing tokens.
- [ ] Add/adjust tokens and shared surface treatments while retaining every current selector contract.
- [ ] Verify no external font fetch or other network dependency is introduced.
- [ ] Run `npm run lint`, `npm run typecheck`, and `npm run build` in a Node 20.9+ environment.
- [ ] Run the existing automated test suite and compare the result with baseline.
- [ ] Commit the visual-foundation slice.

### Task 2: Refine global workspace shell and navigation

**Files:**
- Inspect/modify as needed: `components/layout/WorkspaceShell.tsx`, `components/layout/AppRoot.tsx`, `app/globals.css`
- Tests: existing E2E tests; add focused tests for any changed navigation behavior.

**Interfaces:**
- Consumes: existing route/view state, shell callbacks, navigation definitions, and theme settings.
- Produces: consistent desktop sidebar/topbar and mobile navigation with all current destinations and actions reachable.

- [ ] Map each navigation item and action to its existing handler before styling.
- [ ] Improve responsive layout and active/focus/pressed states without changing handler semantics.
- [ ] Verify mobile menu open/close and keyboard access.
- [ ] Run targeted E2E and full verification commands.
- [ ] Commit the shell slice.

### Task 3: Refine primary editor and preview workspace

**Files:**
- Inspect/modify as needed: `components/editor/CodeMirrorEditor.tsx`, `components/editor/CreationStudio.tsx`, `components/preview/SandboxedPreview.tsx`, `components/preview/MultiDevicePreviewLab.tsx`, `app/globals.css`
- Tests: existing editor/preview E2E tests and new regression tests for any changed behavior.

**Interfaces:**
- Consumes: current editor state, CodeMirror lifecycle, preview sandbox contract, device lab state.
- Produces: clearer editor/preview hierarchy, accessible toolbars, responsive pane behavior, unchanged editing and preview semantics.

- [ ] Trace editor/preview state and event handlers before modifying layout.
- [ ] Improve tabs, toolbar, pane headers, status, split layout, and narrow-screen behavior.
- [ ] Verify create/edit/preview, device switching, and persistence behavior.
- [ ] Run targeted E2E and full verification commands.
- [ ] Commit the editor slice.

### Task 4: Unify secondary views and utility surfaces

**Files:**
- Inspect/modify as needed: `components/dashboard/`, `components/artifacts/`, `components/collections/`, `components/backups/`, `components/versions/`, `components/inspectors/`, `components/settings/`, `components/shared/`, `components/gift/`, `app/globals.css`
- Tests: corresponding existing unit/E2E suites.

**Interfaces:**
- Consumes: existing data models, persistence functions, action callbacks, and modal contracts.
- Produces: consistent page headers, cards, lists, empty states, dialogs, and action hierarchy; no workflow changes.

- [ ] Inventory all screens and shared UI primitives before modifying them.
- [ ] Apply consistent tokens and spacing without changing data or action behavior.
- [ ] Verify backups/restore, versions/diff, collections, inspectors, settings/privacy, command palette, and Gift Studio.
- [ ] Run all corresponding tests and full verification.
- [ ] Commit the secondary-view slice.

### Task 5: Responsive, accessibility, and regression hardening

**Files:**
- Modify only affected files from Tasks 1–4.
- Tests: `tests/` existing suite and E2E scripts.

**Interfaces:**
- Consumes: completed visual slices and existing test harness.
- Produces: verified responsive and accessible experience with regression evidence.

- [ ] Test narrow mobile, tablet, and desktop breakpoints.
- [ ] Check keyboard focus, accessible names, reduced-motion behavior, and contrast in light/dark themes.
- [ ] Run `npm run test:ci`, `npm run lint`, `npm run typecheck`, and `npm run build`.
- [ ] Run available browser E2E scripts against a preview build.
- [ ] Review changed files and confirm no persistence, payload, or base-path contracts changed.
- [ ] Prepare a PR; do not merge or deploy until the user approves.


## Progress log — 2026-11-28
- Initial design foundation and editor/library styling committed.
- Verified GitHub Actions run #71: lint, unit/regression tests, and production build all completed successfully.
- Added explicit workspace main, mobile drawer/backdrop, mobile navigation, and dashboard styling hooks.
- Added safe-area-aware mobile navigation and drawer spacing; no handlers, storage contracts, or data models changed.
- The new shell/dashboard/CSS commit set is awaiting a fresh CI run. Tasks 2–5 remain in progress; do not treat the redesign as complete until component coverage and responsive/browser checks are finished.

# ARTIFEX Studio — Premium Workspace Redesign

## Status
Approved direction: implement on `redesign/artifex-premium-workspace`; keep `main` and the live GitHub Pages deployment unchanged until review and explicit merge/deploy approval.

## Product intent
Make ARTIFEX Studio feel like a focused, professional creative-development workspace on desktop and Android while retaining its offline-first ownership model and every existing workflow.

## Visual direction
- Deep ink workspace surfaces with restrained warm coral as the primary action color, soft violet as a secondary accent, and legible neutral text.
- Clear hierarchy: compact global navigation, contextual workspace header, purposeful content surfaces, and strong editor/preview separation.
- Space Grotesk-style display typography and highly readable sans-serif body typography, with monospace reserved for code and technical metadata.
- Subtle borders, layered surfaces, restrained shadows, and short purposeful transitions; no decorative clutter or fake analytics.
- Responsive behavior must preserve access to all navigation and actions on narrow Android screens; no hover-only controls.

## Functional invariants
- Preserve the existing Next.js/React/TypeScript architecture and GitHub Pages base-path behavior.
- Do not replace or bypass IndexedDB, CodeMirror, sandboxed preview, backup/restore, version history/diff, collections, inspectors, device lab, command palette, privacy controls, PWA/offline support, or Gift Studio.
- Do not add paid services, external runtime dependencies, accounts, or network requirements.
- Do not change persistence schemas, import/export formats, payment/security-sensitive behavior, or gift-link payload behavior as part of visual work.
- Keep existing light/dark and accent customization functional unless a separately tested migration is explicitly required.
- Respect reduced-motion, keyboard navigation, visible focus, and accessible labels.

## Delivery strategy
Work in small reviewable slices on this feature branch. Start with design tokens and shared shell, then refine primary workspace/editor, then secondary views and mobile behavior. Run existing unit, typecheck, lint, build, and available browser tests. Any visual change that alters a user interaction must receive a regression test. Open a PR for review; do not merge or publish automatically.

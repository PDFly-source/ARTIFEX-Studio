# Security and privacy notes

ARTIFEX Studio is a static, browser-only application. This file lists what the
architecture actually guarantees, and what it cannot.

## Threat model

The gift payload is untrusted input. It arrives in a URL fragment, a project
JSON file or a ZIP package, and is parsed in the recipient's browser.

- Payload parsing validates and truncates every field (`lib/gift/payload.ts`),
  rejects unknown shapes, enforces a size limit and refuses payloads that
  exceed it rather than silently dropping media.
- Template rendering escapes all creator text (`lib/gift/variables.ts`) and only
  accepts `data:image/*`, `data:audio/*` or `https://` media URLs. Anything else
  is dropped.
- Gift documents run inside an iframe with `sandbox="allow-scripts allow-popups"`
  — no `allow-same-origin`, so gift content has an opaque origin and cannot read
  the workspace IndexedDB, cookies or localStorage.
- `postMessage` from that frame is accepted only when
  `event.source === frame.contentWindow` and the channel string matches. The
  frame cannot address other windows.
- No `eval`, no remote script tags, no network requests in exported documents.

## Encryption

- AES-GCM with a PBKDF2-SHA256 key (210,000 iterations, random 16-byte salt,
  random 12-byte IV per message).
- The passphrase is never stored and never placed in the URL.
- Wrong passphrases and corrupted ciphertext fail closed with a clear message.
- Encryption protects the payload in transit through chat apps and link
  previews. It does not protect a recipient who shares the passphrase.

## Deliberate limitations

- **Expiry** is checked in the recipient's browser. A determined recipient can
  change the device clock or edit the page. No server means no trusted clock.
- **One-view** is a local courtesy. It is recorded in the recipient's browser and
  can be cleared.
- **Scratch cards** hide content visually. The hidden text is present in the
  document source; this is not cryptographic protection.
- **License codes** are verified locally with a public checksum. They prove
  nothing about payment, and clearing browser data removes them.
- **Vouchers** are promises written by the sender. ARTIFEX does not issue,
  verify, redeem or guarantee them, and no payment value is implied.
- **Media** stays in the browser. Nothing is uploaded, so nothing is backed up
  anywhere except files the user exports.

## Resource handling

- Object URLs are revoked after use (`lib/gift/media.ts`, export helpers).
- Microphone tracks are stopped on completion, cancel and unmount.
- Recording and image inputs enforce byte limits before decoding.
- Canvas and image data are released when a project step unmounts.

## Reporting

There is no server to report to. For a security issue in this repository, open
an issue on GitHub without including exploit details for other users' gifts.

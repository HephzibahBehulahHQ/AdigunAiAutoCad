# Private account and native workspace candidate

This increment adopts the 20 December account-and-saving standard as a local implementation. It does not import runtime code or assets from Global or hallo.

## Working candidate

- Separate registration verification, account-created confirmation, and fresh sign-in verification; password recovery, restoration and own-session sign-out.
- Stable verified user plus login nonce binds private requests and native canvas ownership. Logout, peer-tab logout and stale callbacks clear the native editor, private lists, profile and conversation. Returning to a verified account starts with the native empty canvas; its browser recovery is explicitly reopened.
- Named Save distinguishes **Save in this browser**, **Save on this device…** (native picker where supported; otherwise an explicitly labelled download), and account cloud. Cancellation does not rename the project or acknowledge a save. File acknowledgement follows successful write and close.
- Actual native `.adigun.json` version 1/2 parsing is retained. Legacy projects without a native project-model ID remain usable as files/browser drafts; cloud requires a real native ID.
- Private profile and bounded raster photo, project list/read/save/delete, optimistic revisions, and explicit guest transfer consent. Guest recovery is document-only; unknown legacy browser bytes are quarantined. No automatic guest adoption or cloud upload.
- Existing authentication email limits remain unchanged. Authenticated session, logout and each fixed allowlisted workspace operation use bounded, product-prefixed categories in the existing limiter binding. Authorization is still checked for every operation.

## Installed database receipts — do not replay

Root independently checked and installed these exact additive migrations in production and preview:

| Version | SHA-256 |
| --- | --- |
| `20261220135624_aiautocad_session_lifecycle.sql` | `a98e2e4755c7565bf798ef4796bc1b09dca6bc6cf24ed92955009c3cb99ee8a2` |
| `20261220135651_aiautocad_private_workspace.sql` | `4f8ff289fa0da69400c56049059f052c05d58229846bb5250a3543c2e4ea23fb` |

Provider-session membership, confirmed nonanonymous user, JWT/local/provider expiry and expected owner/session are required. Direct table CRUD is denied; bounded member RPCs implement private access. Existing account registries were preserved.

## Evidence and limits

Local actual PostgreSQL-role fixtures pass in both namespaces. The composed native Chromium fixture exercises the genuine editor, private UI, photo decode/re-encode, named file/browser/cloud saves, cancellation, stale responses, guest consent, same-browser account switching, peer-tab denial, quota-full logout and repeated fresh-login focus. Its account transport and file handles are synthetic; it sends no mail and does not certify hosted two-person privacy or actual operating-system file picker acceptance.

The counted Worker fixture verifies normal operations, excess-operation rejection, unchanged email limits, independent bounded logout and revoked-session denial. Full native and screenshot checks are wired into the existing read-only validation workflow; existing release protections remain in place. Real hosted two-account acceptance and independent release review remain pending. No production deployment is asserted by this document.

## Default activation fence

`PRIVATE_WORKSPACE_ENABLED` defaults closed and is explicitly `"false"` in both deployed environment configurations. The Worker rejects all new workspace/profile operations while disabled, even with an otherwise valid login. The UI obtains the server capability before mounting private profiles, cloud storage, guest transfer or the new destination chooser. Existing authentication, trial and original native CAD/file tools continue. Synthetic preview fixtures explicitly enable the capability; this is not hosted acceptance. Only an independently reviewed configuration change after hosted acceptance may enable these additions.

Guest download and the loss warning remain available independently of this activation flag, including after guest expiry or unknown capability. Guest-only restoration preserves that current document until explicit account change; account import remains gated. The actual browser regression downloads and reads back the preserved native JSON bytes under disabled capability.

Imported SVG remains a read-only isolated image: native image decoding validates it without converting imported text into a DOM document. Actual browser checks cover a working preview, malformed rejection, inert embedded script and stale-owner cancellation.

## Worker cold-start correction

The first production attempt at `4702bc0` was rejected by Cloudflare error 10021 (startup CPU) because a top-level native-engine import initialized the full catalogue. The previous public release remained served. The follow-up retains the real native parser, initializes it lazily only for an authorized, explicitly enabled project write, and awaits its result before any SQL write. Cold account/BOT/asset paths do not initialize that catalogue. Required validation now dry-builds with pinned Wrangler and imports the actual bundle in an isolated process to check lazy initialization. These checks do not replace hosted private-account acceptance; activation flags remain false.

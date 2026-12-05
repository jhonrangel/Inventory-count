# Security Specification & Threat Model

## 1. Data Invariants
1. **Authentication & Verification Gate**: Every read and write on `/conciliaciones`, `/conciliaciones/{id}/chunks`, `/conciliaciones/{id}/actionEdits`, and `/conteos` requires an authenticated user with `request.auth.token.email_verified == true`.
2. **No PII Exposure**: Shared team documents only store `createdByUid` / `updatedByUid` and display names (`createdByName` / `updatedByName`). Emails, phone numbers, and private tokens are never persisted in shared Firestore documents.
3. **Strict Schema & Shadow Field Protection**: Every `create` validates exact required and allowed keys (`keys().hasAll(...) && keys().hasOnly(...)`) and enforces strict string `.size()` limits, list `.size()` limits, and `^[a-zA-Z0-9_\\-]+$` ID patterns.
4. **Master Gate Sync**: Subcollections (`chunks` and `actionEdits`) check `exists(/databases/$(database)/documents/conciliaciones/$(conciliacionId))` on create/update and validate `incoming().conciliacionId == conciliacionId`.
5. **Immutability & Server Timestamps**: `createdByUid` and `createdAt` (`request.time`) are immutable after creation; `updatedAt` must equal `request.time`.
6. **Terminal State Locking**: In `/conteos/{conteoId}`, once `estado == 'Cerrado'`, updates are blocked unless performed by an admin (`isAdmin()`).
7. **Secure List Queries**: Every `allow list` rule evaluates `resource.data.visibility == 'team'` (no client-delegated blanket `isSignedIn()` reads).

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read/write to `/conciliaciones`.
2. Unverified email token (`email_verified: false`) attempting `create` on `/conciliaciones`.
3. Identity spoofing: `createdByUid` set to another user's UID on `create`.
4. Shadow field injection: `isVerified: true` or `adminOverride: true` added to `/conteos/{id}` create/update.
5. ID poisoning: 500-character document ID or special characters (`../bad`) in `{conciliacionId}` or `{conteoId}`.
6. Oversized string DoW attack: 10KB `notas` field on `/conteos/{id}` (`notas.size() <= 500` violated).
7. Unbounded array attack: `resumenClases` with 50 elements (`<= 9` violated) or `items` in chunk with 500 elements (`<= 200` violated).
8. Timestamp forgery: client-supplied past timestamp on `createdAt` or `updatedAt != request.time`.
9. Immutable field tampering: changing `createdByUid` or `createdAt` during `/conteos/{id}` update.
10. Orphaned subcollection write: creating a chunk under a non-existent `conciliacionId`.
11. Terminal state bypass: non-admin updating a `/conteos/{id}` whose `existing().estado == 'Cerrado'`.
12. Cross-collection privilege escalation: non-admin writing to `/admins/{uid}` or `/test/{doc}`.

# ORBIT Firestore Security Specification (`orbit-a9652`)

- **Database:** `(default)` · **Edition:** Standard · **Region:** `nam5` (United States multi-region)
- **Authentication:** Email/Password only (Google Sign-In intentionally excluded)
- **File Analysis:** 100% local-only — zero collections, zero cloud sync, blocked by default-deny rules
- **Deletion Strategy:** Option B — one-way `active → deleting → deleted` lock retaining a zero-PII tombstone (`/users/{uid}`) so stale JWT sessions cannot recreate deleted accounts
- **Status:** Drafted and statically validated; **NOT deployed yet**

## 1. Data Invariants
1. Every document beneath `/users/{userId}` requires `request.auth != null && request.auth.uid == userId` and `ownerId == userId` (except `/users/{userId}` which checks `uid == userId`).
2. `allow list` never trusts client filters alone — every list rule validates `resource.data.ownerId == request.auth.uid` (and `threadId`/`briefId` on nested collections) plus a hard `request.query.limit` bound (`<= 100`, `<= 50` for briefs, `<= 25` for migrations).
3. All document ID path variables satisfy `^[a-zA-Z0-9_-]{1,128}$`.
4. All strings and arrays enforce explicit maximum sizes.
5. `ownerId`, `createdAt`, `originLocalId`, and `migrationKey` are immutable after creation.
6. Finalized `messages` are append-only — only `savedToNotes`, `deletedAt`, `updatedAt`, and `clientUpdatedAt` may change on update.
7. `/users/{userId}.deletionState` is strictly one-way (`active → deleting → deleted`). While `deleting` or `deleted`, all subcollection `create`/`update` operations are denied.
8. Migration receipts cannot be created directly as `completed_client_verified` and require all 6 collection keys (`conversations`, `messages`, `researchBriefs`, `researchSources`, `tasks`, `notes`) with matching counts before transitioning out of `in_progress`.

## 2. Adversarial "Dirty Dozen" Payloads (All Must Be Denied)
1. **Unauthenticated read/write** on `/users/userA/tasks/t1`.
2. **Cross-user read** (`userA` reading `/users/userB/notes/n1`).
3. **Cross-user write** (`userA` updating `/users/userB/tasks/t1`).
4. **Shadow/spoofed ownership** (`userA` creating `/users/userA/tasks/t1` with `ownerId: "userB"`).
5. **File Analysis cloud write** (`userA` creating `/users/userA/fileSummaries/f1`).
6. **Unbounded list scrape** (`userA` listing `/users/userA/tasks` without `limit` or with `limit(500)`).
7. **User enumeration** (`userA` listing `/users`).
8. **Deletion lock reversal** (`userA` updating `deletionState` from `deleting` back to `active`).
9. **Recreating deleted profile** (`userA` calling `delete` on `/users/userA` or `create` over a `deleted` tombstone).
10. **Writing during deletion** (`userA` creating a task while `/users/userA.deletionState == "deleting"`).
11. **Nested source poisoning** (`userA` creating `/users/userA/researchBriefs/b1/sources/s1` with mismatched `briefId: "b2"`).
12. **Migration receipt forgery** (`userA` creating a receipt with `status: "completed_client_verified"` or mismatched `verifiedCounts`).

## 3. Manual Verification Procedure (Required Before Enabling Cloud Sync)
Because this environment does not include a running Java/Firebase Emulator binary:
1. Open **Firebase Console → `orbit-a9652` → Firestore Database → Rules**.
2. Paste `firestore.rules` into the editor (do **not** publish until simulated checks pass).
3. Use the **Rules Playground** to simulate:
   - Unauthenticated `get` on `/users/testA` → **Denied**
   - Authenticated `testA` `get` on `/users/testB/tasks/t1` → **Denied**
   - Authenticated `testA` `create` on `/users/testA/fileSummaries/f1` → **Denied**
   - Authenticated `testA` `create` on `/users/testA` (`deletionState: "active"`, `schemaVersion: 1`, matching `uid`/`email`) → **Allowed**
   - Authenticated `testA` `update` on `/users/testA` (`deleting → active`) → **Denied**
   - Authenticated `testA` `create` on `/users/testA/researchBriefs/b1/sources/s1` (`briefId: "other"`) → **Denied**
4. Also run Firebase Emulator Suite locally (`firebase emulators:exec --only firestore ...`) when Java 17+ is installed.
5. Only after verification passes, publish `firestore.rules` and deploy `firestore.indexes.json` manually.

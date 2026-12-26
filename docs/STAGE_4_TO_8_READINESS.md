# ORBIT — Stage 4 to Stage 8 Production Readiness Guide

**Product:** ORBIT — Intelligent Workspace (*Think Smarter. Work Beyond.*)  
**Founder:** Founded & Developed by Yasser Lotfi  
**Firebase Target:** `orbit-a9652` · Database `(default)` · **Standard Edition** · Region **`nam5`** (US multi-region) · **Spark (No-Cost)** · **Email/Password only**

---

## 1. Environment Configuration Matrix

| Variable | Scope | Default | Notes |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Server secret | — | Required for live `/api/ai/*`. Never expose to client. |
| `CLOUD_SYNC_ENABLED` | Server runtime | `false` | Served by `GET /api/config/runtime` (`no-store`). Pause/resume UX without rebuild. |
| `AUTH_ENABLED` | Server runtime | `true` | Allows disabling Auth buttons cleanly without rebuild. |
| `CLOUD_SYNC_MESSAGE_EN` / `_AR` | Server runtime | `""` | Optional bilingual pause/maintenance notice (max 240 chars). |
| `RUNTIME_CONFIG_REVISION` | Server runtime | `"1"` | Bump when toggling runtime settings. |
| `VITE_FIREBASE_API_KEY` | Client build-time | *(missing)* | Public Firebase Web API key from Firebase Console. **Not set in repo.** |
| `VITE_FIREBASE_AUTH_DOMAIN` | Client build-time | `orbit-a9652.firebaseapp.com` | Public Firebase config. |
| `VITE_FIREBASE_PROJECT_ID` | Client build-time | `orbit-a9652` | Locked project ID. |
| `VITE_FIREBASE_APP_ID` | Client build-time | `1:454730526301:web:edbd0c5b1a44ab6eb1e7b4` | Registered ORBIT Web app. |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Client build-time | `454730526301` | Sender ID matching `appId`. |

---

## 2. Standard Edition Spark Quotas (Not Enterprise)

Because `orbit-a9652` `(default)` is **Firestore Standard Edition** on the **Spark (no-cost)** plan:

- **Reads:** 50,000 / day
- **Writes:** 20,000 / day
- **Deletes:** 20,000 / day
- **Storage:** 1 GiB
- **Network egress:** 10 GiB / month
- **Managed TTL deletes:** Not available on Spark without Blaze billing. Expired soft-delete tombstones (`TOMBSTONE_RETENTION_MS = 30 days`) are cleaned opportunistically in bounded client batches.
- **No Blaze upgrade:** Never enable billing or upgrade to Blaze without explicit authorization.

---

## 3. Manual Firebase Console Setup (Required Before Going Live)

1. Copy the Web App `apiKey` from Firebase Console → **Project Settings → General → Your apps → ORBIT Web** and set `VITE_FIREBASE_API_KEY` in AI Studio / local `.env` / Render.
2. In **Authentication → Sign-in method**, verify **Email/Password** is enabled and all other providers (Google, Anonymous, Phone) remain **disabled**.
3. In **Authentication → Settings → Authorized domains**, add `localhost`, your AI Studio preview hostname, and your production Render domain.
4. Review `/firestore.rules`, `/firestore.indexes.json`, and `/security_spec.md`. Test all Dirty Dozen scenarios in **Firestore → Rules Playground**.
5. Manually deploy `firestore.rules` and `firestore.indexes.json` from a machine with Firebase CLI authenticated to `orbit-a9652` (or paste into Console) — do **not** run automatic deploys from CI yet.

---

## 4. Security Limitations & Intentional Deferrals

- **Emulator Suite unavailable in current build container:** Firebase CLI is present, but Java is not installed. Security rules are verified via static audit tests (`/tests/firestoreRulesSpec.test.ts`), not live emulator execution.
- **Live `onSnapshot` bidirectional sync loop:** Intentionally **not activated** until `VITE_FIREBASE_API_KEY` is configured and `firestore.rules` are deployed and verified.
- **Server-side Firebase ID token middleware:** Intentionally deferred until Auth is live and verified; Stage 2 rate limits and validation remain active.
- **Client-side kill switch vs. Security Rules:** `CLOUD_SYNC_ENABLED=false` is an operational UX switch (cannot stop direct Firestore SDK calls from a tampered client or queued offline writes). Only deployed Firestore Security Rules enforce server-side authorization.
- **Migration receipt integrity:** Without Admin SDK / Cloud Functions, receipts use `completed_client_verified` status with deterministic `mig_*` IDs, 6-collection counts, and SHA-256 checksums.
- **File Analysis isolation:** Zero Firestore schema paths, zero migration entries, and zero export payload inclusion (`includesFileAnalysis: false`).

---

## 5. Rollback & Recovery Procedure

- **Pause Cloud Sync Immediately:** Set `CLOUD_SYNC_ENABLED=false` on the server host. Clients pick up the change within ~30 seconds (on focus/visibility) or next refresh, with all local data untouched.
- **Rollback a Migration:** Use `rollbackMigration()` which removes only cloud records tagged with the target `migrationKey` (including nested `messages` and `researchSources`). Local browser data is never deleted.
- **Export Verification:** `verifyWorkspaceExportPayload()` validates format, `schemaVersion: 1`, `includesFileAnalysis: false`, and SHA-256 digest before accepting imported backups.

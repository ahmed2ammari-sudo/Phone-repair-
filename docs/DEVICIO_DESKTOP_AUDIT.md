# DEVICIO Desktop — Technical Audit

Date: 2026-12-02  
Target branch: `devicio-desktop`  
Web baseline: `main`  
Architecture decision: **Dual Edition — Web Online + Windows Desktop Offline**

## 1. Executive assessment

DEVICIO will remain a dual-edition product. The Web Edition retains its existing Firebase-backed behavior. The Desktop Edition will be a separate, fully local Windows application using Tauri 2 and SQLite.

The `devicio-desktop` branch is isolated from `main`. GitHub comparison reports 41 commits ahead and 0 behind, with the current `main` commit as merge base. Do not merge desktop work into `main` unless the Web build and deployment are explicitly verified.

## 2. Confirmed repository findings

- Front end: React 19, Vite 6, TypeScript, React Router 7, Zustand 5.
- Web backend: Firebase JS SDK 12, Firebase Authentication, Cloud Firestore.
- Desktop foundation: Tauri 2, Rust, `rusqlite` with bundled SQLite.
- Tauri currently uses the shared `dist` output and invokes the generic `npm run build`.
- SQLite lives in Tauri's application-data directory as `devicio.sqlite3`.
- SQLite schema version 1 contains `app_metadata`, `cached_documents`, `sync_outbox`, `sync_conflicts`, and `sync_log`.
- `desktopCacheService.ts` bridges the frontend to Tauri cache commands.
- `inventoryStore.ts` hydrates local inventory cache on desktop but still subscribes to Firestore and persists server snapshots. This is hybrid behavior, not full offline operation.
- `App.tsx` always imports Firebase auth and Firestore-backed profile services, including in Tauri.
- `authStore.ts` depends on Firebase's `User` type.
- `Login.tsx` imports Firebase email/password auth, Google popup login, account creation, and password reset.
- `VerifyEmail.tsx` and `otpService.ts` depend on Firebase identity and an HTTP endpoint at `localhost:3001`.
- `otp-server.cjs` uses Firebase Admin and Resend email API; it is not an offline desktop component and must not be bundled with secrets.
- `userService.ts`, `productService.ts`, `referenceService.ts`, `purchaseService.ts`, `saleService.ts`, and `repairService.ts` still use Firestore.
- `pages/sales/Sales.tsx` directly queries Firestore instead of using a repository abstraction.
- Purchases, sales, cancellation, and repair-part usage currently depend on Firestore transactions.
- The same application entrypoint and Vite config are currently used for Web and Desktop.

## 3. Non-negotiable product boundary

### Web Edition

- Preserve Firebase Authentication and Firestore behavior.
- Preserve web routes, onboarding, email verification, and deployment behavior.
- Keep `npm run build` as the Web Edition build.
- Do not remove Firebase dependencies or web configuration while Web Edition uses them.
- Do not modify `main` as part of desktop implementation.

### Desktop Edition

- Use local authentication and SQLite repositories.
- Firebase modules must not be imported into or included in the Desktop runtime bundle.
- No remote APIs, OTP endpoints, cloud storage, CDN assets, or remote fonts at runtime.
- Store the database, attachments, and backups under Tauri's app-data directory.
- Edition A has no cloud synchronization, outbox replay, or cloud fallback.
- After installation, core application operation must not require internet access.

## 4. Required architecture and build separation

Select persistence and authentication at build time:

- Web adapter: existing Firebase services.
- Desktop adapter: local Rust/Tauri commands and SQLite repositories.
- Shared modules: UI components, domain types, formatting, validation, and backend-independent business rules.

Use separate entrypoints or build-time aliases/configurations. Runtime checks such as `isTauri()` around Firebase calls are insufficient because static imports can still bundle and initialize cloud SDK code.

Required command contract:

- `npm run build` → Web Edition.
- A separate explicit Desktop frontend build → Desktop Edition.
- Tauri's `beforeBuildCommand` must invoke the Desktop build, not the Web build.
- Web entrypoints must not import Tauri-only modules.
- Desktop entrypoints must not import Firebase modules.

Do not change the current build commands until both entrypoints and their adapter graphs exist; changing only the script names would create a false sense of separation.

## 5. High-priority migration risks

### A. Local business transactions

Sales, purchase confirmation/cancellation, repair-part consumption, and stock adjustments must become atomic SQLite transactions. Each transaction must update all related parent/detail records, stock ledger entries, variant balances, payment records, and audit logs consistently.

Validate user scope, quantities, prices, allowed state transitions, and stock availability inside the transaction. Prevent negative stock and duplicate submissions. Keep the current Web transaction services unchanged.

### B. Local authentication

Create first-run local Admin setup and local account/role management. Hash passwords with Argon2id or an equivalent password-hashing algorithm; never store plaintext. Enforce authorization in Rust commands, not only React route guards.

Do not assume an existing Firebase account can authenticate the offline Desktop Edition. If Web data is transferred to Desktop, use an explicit export/import workflow with validation and a backup.

### C. Attachments and generated files

Use app-owned local directories for Desktop attachments, images, receipts, and exports. Store metadata and references in SQLite. Backup and restore must include both the database and attachment directory.

### D. Routing and packaged assets

The application currently uses `BrowserRouter`. Test packaged navigation and direct route loads. Adopt a routing approach proven to work with Tauri's packaged asset protocol. Bundle all fonts, icons, and required assets locally.

### E. Data migration and safety

Version schema migrations and test upgrades from the current version 1 cache database. Do not delete cache tables or user data until a verified backup/export path exists. Since Edition A is offline-only, sync-specific structures should be removed only after confirming no remaining feature depends on them; retain local audit history.

## 6. Verification requirements

- Web: TypeScript validation, production build, and deployment smoke test.
- Desktop: TypeScript validation, Rust tests, SQLite tests, and Windows Tauri build.
- Inspect Desktop output and prove Firebase/cloud modules are absent.
- Disable network and test first-run setup, login, customers, products, repairs, sales, purchases, reports, attachments, backup, restore, and restart persistence.
- Test transaction rollback, duplicate submissions, stock boundaries, user isolation, foreign keys, and schema migration.
- Test installer and update/uninstall behavior without deleting user data.

## 7. CI status and verification limits

The source audit and branch comparison were performed through GitHub. The latest documentation commit reported a pending Vercel status; no GitHub Actions workflow runs were returned for that commit. This is not evidence of a successful build.

No local checkout, dependency installation, TypeScript build, Rust test, Windows packaging, or real offline Windows test was performed during this audit. CI workflow files exist, but their presence alone does not prove that the latest revision passed.

## 8. Immediate implementation sequence

1. Inventory every Firebase import reachable from the React app and classify each module as Web-only, shared, or Desktop replacement required.
2. Introduce separate Web/Desktop composition roots and build-time module resolution without changing the Web default.
3. Add local Desktop authentication and authorization.
4. Replace cache-only storage with complete SQLite repositories.
5. Migrate reference data, products, variants, customers, and suppliers.
6. Migrate repairs and repair-part usage.
7. Migrate purchases, sales, payments, expenses, stock movements, and reports using atomic SQLite transactions.
8. Add local attachments and backup/restore.
9. Verify the Desktop bundle has no cloud/network runtime dependencies.
10. Build and test the Windows installer.

## 9. Safety rule

Never remove, rename, or rewrite a Firebase-backed module until its Web Edition role is preserved and a tested Desktop replacement exists. A phase is complete only after its build and behavior tests pass.

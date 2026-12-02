# DEVICIO Desktop — Technical Audit

Date: 2026-12-02  
Target branch: `devicio-desktop`  
Web baseline: `main`  
Architecture decision: **Dual Edition — Web Online + Windows Desktop Offline**

## 1. Executive assessment

DEVICIO must remain a dual-edition product. The existing Web Edition must continue to work with its current Firebase-backed behavior. The Desktop Edition will become a separate, fully local Windows application using Tauri 2 and SQLite.

The `devicio-desktop` branch is isolated from `main`. At the time of this audit, GitHub comparison reports that `devicio-desktop` is 41 commits ahead of `main` and 0 commits behind; the merge base is the current `main` commit. Do not merge desktop work into `main` unless the web build and deployment are explicitly verified.

## 2. Confirmed repository findings

- Front end: React 19, Vite 6, TypeScript, React Router 7, Zustand 5.
- Web backend: Firebase JS SDK 12, Firebase Authentication, Cloud Firestore.
- Desktop foundation: Tauri 2, Rust, `rusqlite` with bundled SQLite.
- Tauri config: Windows NSIS bundle target; frontend output is currently `../dist`.
- Local database: application-data directory, database filename `devicio.sqlite3`.
- SQLite schema is currently version 1 and includes `app_metadata`, `cached_documents`, `sync_outbox`, `sync_conflicts`, and `sync_log`.
- The current SQLite layer is a hybrid cache foundation, not yet a complete offline business database.
- `src/services/desktopCacheService.ts` calls Tauri commands for cache reads/writes.
- `src/store/inventoryStore.ts` restores cached inventory on desktop but still creates Firestore listeners and writes server-confirmed snapshots into SQLite.
- `src/App.tsx` still initializes Firebase Authentication and Firestore-backed user profiles regardless of desktop runtime.
- `src/store/authStore.ts` uses the Firebase Auth `User` type.
- `src/services/userService.ts`, `productService.ts`, `purchaseService.ts`, and `repairService.ts` still use Firestore.
- Sales UI still contains direct Firestore access; inspect all sales components and service files before migrating.
- OTP client/server behavior is tied to Firebase identity and a local HTTP endpoint; it is not a self-contained offline desktop authentication solution.
- `package.json` contains both web and Tauri dependencies and currently uses the same Vite build command for the web and Tauri frontend.

## 3. Non-negotiable product boundary

### Web Edition

- Preserve the current Firebase Authentication and Firestore behavior.
- Preserve the current web routes, onboarding, verification, and deployment behavior.
- Keep the existing default `npm run build` as the Web Edition build unless deployment configuration explicitly requires otherwise.
- Do not remove Firebase dependencies or web configuration from the shared repository while the Web Edition uses them.

### Desktop Edition

- Use local authentication and SQLite repositories.
- Do not import Firebase modules into the Desktop runtime bundle.
- Do not call remote APIs, OTP endpoints, cloud storage, CDN assets, or remote fonts at runtime.
- Store database, attachments, and backups under Tauri's application-data directory, outside the installation directory.
- No online sync, outbox replay, or cloud fallback is part of Edition A.
- The application must remain usable with network access disabled after installation.

## 4. Architectural requirement

The UI and domain types may be shared, but persistence and authentication must be selected at build time:

- `web` adapter: existing Firebase services.
- `desktop` adapter: local Rust/Tauri commands and SQLite repositories.
- shared modules: UI components, domain types, formatting, validation, and business rules that do not depend on a backend.

Use explicit build targets/configurations (for example, separate Vite configs or build-time aliases) so the Desktop bundle cannot accidentally include Firebase-backed service modules. Do not rely only on runtime checks such as `isTauri()` around Firebase calls: static imports still bundle and initialize cloud SDK code.

The web default build must remain unchanged until the adapter boundary is implemented and verified.

## 5. High-priority risks

### A. Local business transactions

Sales, purchase confirmation/cancellation, repair-part consumption, and stock adjustments currently rely on Firestore transactions. Reimplement them as SQLite transactions that atomically update the parent record, detail rows, stock ledger, variant balances, payment records, and audit log.

Every operation must validate ownership/user scope, quantities, allowed state transitions, and available stock inside the same SQLite transaction. Prevent negative stock and duplicate operation submissions.

### B. Authentication

Create a local first-run Admin setup and local account management for Desktop. Store password hashes using Argon2id or an equivalent password-hashing algorithm; never store plaintext passwords. Enforce role/permission checks in Rust commands, not only in React route guards.

Do not assume a Firebase account or cloud profile can be used offline. If existing web data needs to move to Desktop, use an explicit export/import process with validation and a backup.

### C. Attachments and generated files

Move Desktop attachments, images, receipts, and exports to app-owned local directories. Keep metadata and references in SQLite. Ensure backup/restore covers both the database and attachments.

### D. Routing and packaged assets

The app currently uses `BrowserRouter`. Verify navigation and direct route loading in the packaged Tauri app. Use a tested routing strategy compatible with packaged assets. Bundle fonts, icons, and all required static assets locally.

### E. Data migration and safety

Version every schema change. Use transactional migrations and test upgrades from the existing version 1 cache database. Do not delete existing cache or user data until a verified export/backup path exists.

## 6. Verification requirements

- Web: TypeScript validation, production build, and deployment smoke test.
- Desktop: TypeScript validation, Rust tests, SQLite tests, and Tauri Windows build.
- Bundle inspection: confirm Firebase SDK and cloud service modules are absent from the Desktop runtime bundle.
- Offline test: disable network access and test first-run setup, login, customers, products, repairs, sales, purchases, reports, attachments, backup, restore, and restart persistence.
- Data integrity: test transaction rollback, duplicate submissions, stock boundaries, foreign keys, and migration from schema version 1.
- Windows packaging: test installer and uninstall/update behavior without deleting user data.

## 7. Verification limits

This is a source-level audit based on GitHub file contents and branch comparison. No local checkout, dependency installation, TypeScript build, Rust test run, Windows packaging, or real Windows offline test was performed during this audit. Do not interpret the existence of CI workflows as proof that the latest branch revision passed them.

## 8. Immediate next step

Create the build-time Web/Desktop adapter boundary while keeping `npm run build` mapped to Web. Then implement the Desktop local authentication and SQLite repositories incrementally. Do not remove Firebase from the repository; remove it only from the Desktop runtime dependency graph.

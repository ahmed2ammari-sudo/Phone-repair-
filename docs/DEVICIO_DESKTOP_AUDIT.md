# DEVICIO Desktop — Technical Audit

Date: 2026-12-02
Target branch: `devicio-desktop`
Baseline: `main` (branch created from main; no application source files changed in this audit)

## 1. Executive assessment

The existing application is a React 19 + Vite + TypeScript phone-repair shop management system using Firebase Authentication, Cloud Firestore, and Zustand. It is a viable starting point for a Tauri 2 desktop application. A rewrite is not recommended.

The repository currently has no `src-tauri/` directory, no Tauri dependencies, and no SQLite layer. It must therefore be treated as a web application that still needs a desktop runtime and a deliberate local-data architecture.

## 2. Confirmed repository findings

- Front end: React 19, Vite 6, TypeScript, React Router 7, Zustand 5.
- Backend/data: Firebase JS SDK 12, Firebase Authentication, Cloud Firestore.
- Main domains: inventory/products/variants, stock movements, purchases, sales, repairs, reports, suppliers, user profile/onboarding.
- Existing Firebase configuration is in `src/lib/firebase.ts`; it calls `getFirestore` and does not configure a SQLite adapter.
- Inventory data is subscribed through Firestore `onSnapshot` listeners in `src/store/inventoryStore.ts`.
- Sales, purchases, and repair-part consumption use Firestore `runTransaction`.
- `src/App.tsx` uses `BrowserRouter` and loads the user profile from Firestore during auth-state initialization.
- OTP client points to `http://localhost:3001/api/otp`; the root `otp-server.cjs` is an Express server.
- No Tauri or SQLite implementation is present in the inspected project files.

## 3. High-priority risks before desktop release

### A. Offline data and financial operations

The current sale, purchase, cancellation, and repair-part flows rely on Firestore transactions. Those transactions require a server connection and cannot be treated as a dependable offline transaction queue.

Do not simply enable Firestore cache and label the app fully offline. That would not provide safe offline execution of the current stock and profit calculations.

**Required design:** persist local read models and pending commands in SQLite. Give every command a stable unique operation ID. Keep offline-created sales/purchases/repair usages visibly marked as pending. When online, submit each command through a Firestore transaction that checks current server state and records an idempotency receipt. A retry must not apply the same stock movement twice. If server stock or business state has changed, mark the command as conflicted for explicit resolution; never silently overwrite the server balance.

### B. Authentication and user profile startup

In `src/App.tsx`, profile loading errors fall back to a synthetic profile with `onboardingCompleted: true`. This can make a network/profile-read failure look like a completed onboarding state. Desktop offline startup needs a deliberate distinction between a verified cached session, a cached profile, and a genuinely missing profile.

First-time login and account creation still require connectivity unless a separately designed local account mode is introduced. Do not promise offline sign-in for a user who has never authenticated on that installation.

### C. OTP server

The current OTP implementation is not suitable to ship unchanged:
- It requires an external Resend API key and email delivery service.
- It defaults `FIREBASE_AUTH_EMULATOR_HOST` to `127.0.0.1:9099` when the variable is absent.
- OTP and cooldown state are held only in in-memory Maps and disappear when the process restarts.
- The OTP is generated with `Math.random()`, which is not a cryptographically secure generator.
- The API uses wildcard CORS and a fixed localhost port.
- `firebase-admin` initialization and emulator/production behavior need an explicit deployment design.

Do not embed Resend secrets or Firebase Admin credentials in a desktop client. Decide whether OTP remains a cloud-hosted feature, is replaced by Firebase-supported email verification, or is removed only after confirming the product's account-security requirements.

### D. Desktop routing and runtime

The app uses `BrowserRouter`. Packaged desktop navigation and direct route reloads must be tested under Tauri's asset protocol. Prefer a routing strategy compatible with the packaged app (for example, HashRouter) unless a tested custom protocol/deep-link setup justifies BrowserRouter.

Tauri capabilities, filesystem access, SQL access, and deep links must be restricted to the minimum required permissions. Do not expose arbitrary filesystem or shell access to the web front end.

### E. Firestore rules and transaction semantics

The current rules enforce user ownership in many collections and make stock movement records immutable, which is a useful foundation. However, the rules and transaction services must be reviewed together before adding synchronization:
- Confirm that every stock-affecting operation creates a matching movement and updates the variant in the same transaction.
- Confirm that sale/purchase cancellation can only transition from valid states and cannot be replayed.
- Verify that referenced variants and parent documents belong to the authenticated user.
- Add server-side idempotency checks for synchronization commands.
- Validate positive quantities, monetary values, ownership, and allowed state transitions in rules or trusted server code.

Do not relax Firestore rules to make offline sync easier.

## 4. Recommended target architecture

- **Desktop shell:** Tauri 2 + Rust.
- **Existing UI:** retain React 19 + Vite + TypeScript + Zustand.
- **Local database:** SQLite, accessed through a narrowly scoped Tauri SQL capability or Rust commands.
- **Cloud backend:** keep Firebase Authentication and Firestore as the shared cloud service.
- **Local persistence:** SQLite tables for cached entities, local metadata, sync queue/outbox, operation status, and sync errors.
- **Synchronization:** deterministic operation IDs, idempotent remote application, retry with backoff, conflict states, and an auditable sync log.

Suggested flow:
1. Online startup: authenticate, fetch/refresh cloud data, and update SQLite.
2. Offline startup: restore the previously authenticated local session where Firebase SDK behavior permits, then load permitted cached data from SQLite.
3. Offline mutation: validate locally, save a pending operation and update a clearly marked local projection in one SQLite transaction.
4. Reconnect: process outbox operations in order where dependencies require it; apply each remotely with an idempotency receipt.
5. Success: update local records as synced.
6. Conflict/rejection: preserve the local operation and show a resolution state; never discard it silently.

For inventory, keep a movement ledger and derive or reconcile stock from validated movements. The cloud transaction remains authoritative for final stock. Offline quantities are provisional until accepted by the cloud.

## 5. Free-only constraint

Tauri, Rust, SQLite, React, and the local development toolchain can be used without license fees. Firebase Spark has service-specific quotas and restrictions; this audit does not establish that the current Firebase project or every required operation will remain within free limits. Any service that requires a paid tier, billing account, or paid credential must be excluded unless the owner explicitly changes the zero-cost requirement.

A Windows installer can be built with free tooling. Unsigned installers may still trigger Windows SmartScreen warnings.

## 6. Implementation sequence

1. Establish a reproducible baseline build and type-check; record existing errors before desktop changes.
2. Add Tauri 2 scaffolding only, preserving the existing web build.
3. Prove packaged routing, asset loading, app identity, and Windows build.
4. Add SQLite schema and migrations, initially for cached reads only.
5. Add a local repository/data-access layer without changing business behavior.
6. Implement the outbox and sync state model.
7. Migrate one low-risk domain first, then inventory and financial transactions with idempotency and conflict handling.
8. Resolve OTP/authentication deployment and offline-session behavior.
9. Test online/offline transitions, restart recovery, duplicate retries, conflicting stock, and data migration.
10. Produce a signed or unsigned installer only after functional acceptance tests.

## 7. Verification limits

This audit was performed by reading repository files through GitHub. No local checkout, dependency installation, TypeScript build, automated test suite, Windows packaging, or live Firebase project test was run. Therefore this document is a source-level audit, not a claim that the application currently builds or that offline synchronization has been implemented.

## 8. Files reviewed

- `package.json`
- `src/App.tsx`
- `src/main.tsx`
- `src/lib/firebase.ts`
- `src/store/authStore.ts`
- `src/store/inventoryStore.ts`
- `src/services/saleService.ts`
- `src/services/purchaseService.ts`
- `src/services/repairService.ts`
- `src/services/productService.ts`
- `src/services/userService.ts`
- `src/services/otpService.ts`
- `otp-server.cjs`
- `firestore.rules`
- `vite.config.ts`
- `tsconfig.json`
- `firebase.json`
- `.env.example`

# DEVICIO offline integration plan (verified against current source)

## Verified application structure

- React entry: `src/main.tsx`
- Routing and Firebase auth listener: `src/App.tsx` (`BrowserRouter`)
- Firebase initialization: `src/lib/firebase.ts`
- Auth state: `src/store/authStore.ts`
- Inventory subscriptions: `src/store/inventoryStore.ts`
- Business services: `src/services/productService.ts`, `saleService.ts`, `purchaseService.ts`, `repairService.ts`
- OTP client: `src/services/otpService.ts`; current URL is `http://localhost:3001/api/otp`
- OTP server: root `otp-server.cjs`

## Important findings before enabling offline mode

### 1. Inventory store currently uses Firestore listeners only

`inventoryStore.initialize()` subscribes to products, productVariants, categories, brands, qualityGrades, technologies and active suppliers using `onSnapshot`. It does not persist these snapshots into the new SQLite database. A desktop cache adapter must be added explicitly; SQLite is currently only initialized and counted.

### 2. Stock-changing transactions must remain online-authoritative initially

- `confirmSale`: reads variant stock and average cost, creates sale/items/movements/audit logs and decrements stock in a Firestore transaction.
- `cancelSale`: reads sale items and restores stock in a Firestore transaction.
- `confirmPurchase`: calculates weighted average cost and increments stock in a Firestore transaction.
- `cancelPurchase`: reverses stock and weighted average cost in a Firestore transaction.
- `consumeRepairPart`: updates repair parts cost/profit, decrements stock and writes movement/audit records in a Firestore transaction.

Do not replay these current functions from a client-side queue as-is. They generate new document IDs within transaction callbacks and have no caller-supplied idempotency key. A retry could otherwise create duplicate business records. The initial offline milestone should be read-only cached inventory and history; stock-affecting actions should clearly require a live connection until a trusted idempotent server transaction/receipt flow exists.

### 3. Security rules are owner-scoped and default-deny

`firestore.rules` denies all unmatched paths. Most business documents require `userId == request.auth.uid`. Product variant stock changes also require a corresponding stock movement through `lastMovementId` and `existsAfter/getAfter`. Any future server-side sync must preserve these invariants and test every collection/subcollection.

### 4. Authentication/profile handling needs a separate hardening task

`getUserProfile` catches Firestore errors and returns `null`, making a network failure indistinguishable from a genuinely missing profile. `src/App.tsx` then attempts profile creation and has a catch fallback that sets `onboardingCompleted: true`. Do not use that fallback as proof that onboarding is complete or as a basis for granting offline access. A later change should distinguish `not-found`, `offline/unavailable`, and authorization errors, and only use a previously verified local profile snapshot for an existing signed-in user.

### 5. OTP is not packaged for desktop

The OTP client points to localhost port 3001. The root server defaults `FIREBASE_AUTH_EMULATOR_HOST` to `127.0.0.1:9099`, requires `RESEND_API_KEY`, stores codes/cooldowns in process memory, and is not launched by the Tauri configuration. It is not production-ready as a bundled desktop service. Keep OTP-dependent registration/verification unavailable until a properly secured backend or a deliberately designed alternative is selected. Never embed the Resend secret in the desktop bundle.

## Safe implementation sequence

1. Pass Windows Tauri compilation and SQLite tests.
2. Add the official Tauri JS API dependency and a narrowly scoped cache interface.
3. Add typed SQLite commands for replacing/reading a user's cached collection, validating JSON and collection allowlists, and wrapping writes in transactions.
4. Wire inventory snapshot listeners to update SQLite; on startup, hydrate only the currently authenticated user's cache.
5. Track cache freshness and show an explicit offline/stale indicator. Do not claim that cached stock is current.
6. Add tests for account switching, sign-out cache isolation, empty collections, stale cache, malformed payloads, and snapshot deletion.
7. Only later design server-authoritative idempotent mutation commands and conflict receipts for sales, purchases, repair part usage and reversals.

## Current capability statement

The branch has a Tauri 2 shell, startup SQLite initialization, versioned schema, outbox/conflict/log tables and unit tests. It does not yet have SQLite repositories, snapshot persistence, offline reads, an operational outbox, cloud synchronization, offline sales/purchases/repair actions, or a verified Windows installer.

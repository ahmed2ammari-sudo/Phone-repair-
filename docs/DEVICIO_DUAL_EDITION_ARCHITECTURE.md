# DEVICIO Dual Edition Architecture

## Product decision

DEVICIO has two supported editions built from one repository:

1. **Web Edition (Online):** the existing application, retaining Firebase Authentication and Cloud Firestore.
2. **Desktop Edition (Offline):** a Windows Tauri 2 application using local authentication, Rust commands, and SQLite. It must operate without an internet connection after installation.

The Web Edition is a first-class product and must not be deleted, replaced, or made dependent on the Desktop Edition.

## Branch policy

- `main` remains the protected Web baseline.
- Desktop implementation continues on `devicio-desktop`.
- Never force-push or reset `main`.
- Do not merge `devicio-desktop` into `main` until Web and Desktop builds have both been verified and the owner explicitly wants the merge.
- Keep changes reviewable and commit in small, reversible steps.

## Shared vs. edition-specific code

### Shared

- React UI components and layout.
- Domain types and validation schemas.
- Formatting, calculations, and pure business rules.
- Translation resources and local static assets.

### Web-only

- Firebase initialization and configuration.
- Firebase Authentication.
- Firestore repositories and listeners.
- Cloud-only email verification/OTP behavior.
- Web hosting and deployment configuration.

### Desktop-only

- Tauri/Rust runtime.
- Local authentication and local roles/permissions.
- SQLite schema, migrations, and repositories.
- Local attachment and document storage.
- Local backup/restore.
- Desktop-specific routing and filesystem-safe behavior.

## Required build separation

Use explicit build targets selected at build time, not only runtime checks.

- `npm run build` must continue to build Web.
- A separate Desktop build command must select Desktop adapters and the Tauri frontend.
- Desktop's dependency graph and generated assets must not contain Firebase initialization or cloud-backed service modules.
- Tauri must invoke the Desktop build command, not the default Web build.
- Web build must not import Tauri-only modules.

A target-specific alias or separate application composition root can provide the adapter boundary. Avoid importing both implementations into one entrypoint and choosing at runtime, because both may be included in the bundle.

## Data isolation

- Web data remains in Firebase.
- Desktop data remains in the local SQLite database and local attachment directory.
- There is no cloud synchronization in Edition A.
- Any transfer from Web to Desktop is an explicit one-time export/import initiated by the user, with validation and backup.
- The two editions do not share a live database.

## Acceptance criteria

### Web

- Existing login, onboarding, email verification, inventory, sales, purchases, repairs, and reports remain functional.
- Existing production build and hosting flow remain available.

### Desktop

- First-run local Admin creation and local login.
- All business data and attachments stored locally.
- All stock/financial mutations use SQLite transactions.
- Backup and restore work without internet.
- No Firebase, remote API, CDN, telemetry, or cloud dependency at runtime.
- Windows installer launches and remains functional with network disabled.

## Implementation order

1. Keep `main` untouched and verify the desktop branch ancestry.
2. Establish separate build entrypoints/adapters while preserving the Web default build.
3. Migrate authentication and user profiles to local Desktop services.
4. Migrate reference data, products, variants, customers, and suppliers.
5. Migrate repairs and repair-part usage.
6. Migrate purchases, sales, payments, expenses, stock movements, and reports using atomic SQLite transactions.
7. Add local attachments and robust backup/restore.
8. Remove hybrid cache/sync scaffolding that is no longer needed for Edition A.
9. Verify no cloud/network runtime dependencies in the Desktop bundle.
10. Build and test the Windows installer.

## Safety rule

Do not remove, rename, or rewrite a Firebase-backed module until its Web Edition role is separated and a tested Desktop replacement exists. Do not claim a phase complete based only on code presence; require build and behavior tests.

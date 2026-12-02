# DEVICIO local data foundation

## Scope

This is the first SQLite foundation only. It initializes an application-owned SQLite database in the operating system's per-application data directory and creates versioned tables for cached cloud documents, pending synchronization operations, conflicts, and sync history.

It does not yet replace Firestore reads or writes, does not queue sales/purchases/repair operations, and does not claim offline business functionality.

## Safety properties

- SQLite is stored in Tauri's app data directory, not in the installation folder.
- Foreign-key checks, WAL mode, FULL synchronous mode, and a busy timeout are enabled.
- Schema changes are versioned with SQLite `user_version`.
- JSON payloads are checked with SQLite's `json_valid`.
- Outbox operation IDs are unique, so a future sync implementation can enforce idempotency.
- Conflicts retain both local and remote payload snapshots for explicit resolution.
- Only a read-only status command is exposed to the front end at this stage.
- No filesystem or shell capability has been granted to the web UI.

## Next engineering step

Define typed repositories and per-domain mapping from existing Firestore models into SQLite. Then implement read-through caching and test user isolation. Do not enqueue stock-affecting operations until each domain operation has an idempotency key and a trusted cloud-side receipt/transaction design.

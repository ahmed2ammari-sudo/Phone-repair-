use rusqlite::Connection;
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

const SCHEMA_VERSION: i64 = 1;

fn database_path(app: &AppHandle) -> Result<PathBuf, String> {
    let mut dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    dir.push("devicio.sqlite3");
    Ok(dir)
}

fn open_database(path: &PathBuf) -> Result<Connection, String> {
    let connection = Connection::open(path).map_err(|e| e.to_string())?;
    connection
        .execute_batch(
            "PRAGMA foreign_keys = ON;
             PRAGMA journal_mode = WAL;
             PRAGMA synchronous = FULL;
             PRAGMA busy_timeout = 5000;",
        )
        .map_err(|e| e.to_string())?;
    migrate(&connection)?;
    Ok(connection)
}

fn migrate(connection: &Connection) -> Result<(), String> {
    let current_version: i64 = connection
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .map_err(|e| e.to_string())?;

    if current_version > SCHEMA_VERSION {
        return Err(format!(
            "Database schema version {} is newer than this application supports ({})",
            current_version, SCHEMA_VERSION
        ));
    }

    if current_version < 1 {
        let tx = connection.unchecked_transaction().map_err(|e| e.to_string())?;
        tx.execute_batch(
            "CREATE TABLE IF NOT EXISTS app_metadata (
                key TEXT PRIMARY KEY NOT NULL,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS cached_documents (
                user_id TEXT NOT NULL,
                collection_name TEXT NOT NULL,
                document_id TEXT NOT NULL,
                payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
                server_updated_at_ms INTEGER,
                local_updated_at_ms INTEGER NOT NULL,
                sync_state TEXT NOT NULL DEFAULT 'clean'
                    CHECK (sync_state IN ('clean', 'pending', 'conflict')),
                PRIMARY KEY (user_id, collection_name, document_id)
            );

            CREATE INDEX IF NOT EXISTS idx_cached_documents_collection
                ON cached_documents(user_id, collection_name);

            CREATE TABLE IF NOT EXISTS sync_outbox (
                operation_id TEXT PRIMARY KEY NOT NULL,
                user_id TEXT NOT NULL,
                aggregate_type TEXT NOT NULL,
                aggregate_id TEXT NOT NULL,
                operation_type TEXT NOT NULL,
                payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
                status TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'in_flight', 'blocked', 'failed', 'synced')),
                attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
                created_at_ms INTEGER NOT NULL,
                next_attempt_at_ms INTEGER,
                last_error TEXT,
                synced_at_ms INTEGER
            );

            CREATE INDEX IF NOT EXISTS idx_sync_outbox_pending
                ON sync_outbox(user_id, status, created_at_ms);

            CREATE TABLE IF NOT EXISTS sync_conflicts (
                conflict_id TEXT PRIMARY KEY NOT NULL,
                operation_id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                reason TEXT NOT NULL,
                local_payload_json TEXT NOT NULL CHECK (json_valid(local_payload_json)),
                remote_payload_json TEXT CHECK (
                    remote_payload_json IS NULL OR json_valid(remote_payload_json)
                ),
                created_at_ms INTEGER NOT NULL,
                resolved_at_ms INTEGER,
                resolution TEXT,
                FOREIGN KEY(operation_id) REFERENCES sync_outbox(operation_id)
            );

            CREATE TABLE IF NOT EXISTS sync_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                operation_id TEXT,
                user_id TEXT NOT NULL,
                direction TEXT NOT NULL CHECK (direction IN ('download', 'upload', 'local')),
                outcome TEXT NOT NULL,
                message TEXT,
                occurred_at_ms INTEGER NOT NULL
            );

            PRAGMA user_version = 1;"
        ).map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
    }

    Ok(())
}

#[derive(serde::Serialize)]
pub struct DatabaseStatus {
    schema_version: i64,
    cached_documents: i64,
    pending_operations: i64,
    unresolved_conflicts: i64,
}

pub fn initialize(app: &AppHandle) -> Result<(), String> {
    let path = database_path(app)?;
    let _connection = open_database(&path)?;
    Ok(())
}

#[tauri::command]
pub fn database_status(app: AppHandle) -> Result<DatabaseStatus, String> {
    let path = database_path(&app)?;
    let connection = open_database(&path)?;

    let schema_version = connection
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .map_err(|e| e.to_string())?;

    let cached_documents = connection
        .query_row("SELECT COUNT(*) FROM cached_documents", [], |row| row.get(0))
        .map_err(|e| e.to_string())?;

    let pending_operations = connection
        .query_row(
            "SELECT COUNT(*) FROM sync_outbox WHERE status IN ('pending', 'in_flight', 'blocked', 'failed')",
            [],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;

    let unresolved_conflicts = connection
        .query_row(
            "SELECT COUNT(*) FROM sync_conflicts WHERE resolved_at_ms IS NULL",
            [],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;

    Ok(DatabaseStatus {
        schema_version,
        cached_documents,
        pending_operations,
        unresolved_conflicts,
    })
}


#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migration_creates_version_one_schema() {
        let connection = Connection::open_in_memory().expect("open in-memory database");
        migrate(&connection).expect("apply initial migration");

        let version: i64 = connection
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .expect("read schema version");
        assert_eq!(version, 1);

        for table in [
            "app_metadata",
            "cached_documents",
            "sync_outbox",
            "sync_conflicts",
            "sync_log",
        ] {
            let exists: i64 = connection
                .query_row(
                    "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?1",
                    [table],
                    |row| row.get(0),
                )
                .expect("query sqlite schema");
            assert_eq!(exists, 1, "missing table: {table}");
        }
    }

    #[test]
    fn migration_is_idempotent() {
        let connection = Connection::open_in_memory().expect("open in-memory database");
        migrate(&connection).expect("first migration");
        migrate(&connection).expect("second migration");

        let version: i64 = connection
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .expect("read schema version");
        assert_eq!(version, 1);
    }

    #[test]
    fn future_schema_version_is_rejected() {
        let connection = Connection::open_in_memory().expect("open in-memory database");
        connection
            .pragma_update(None, "user_version", SCHEMA_VERSION + 1)
            .expect("set future schema version");

        let error = migrate(&connection).expect_err("future schema must be rejected");
        assert!(error.contains("newer than this application supports"));
    }

    #[test]
    fn cache_is_partitioned_by_user_and_document_key() {
        let connection = Connection::open_in_memory().expect("open in-memory database");
        migrate(&connection).expect("apply migration");

        let insert = "INSERT INTO cached_documents (
            user_id, collection_name, document_id, payload_json, local_updated_at_ms
        ) VALUES (?1, 'productVariants', 'variant-1', '{}', 1)";
        connection.execute(insert, ["user-a"]).expect("insert user a cache");
        connection.execute(insert, ["user-b"]).expect("insert user b cache");

        let count: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM cached_documents WHERE document_id = 'variant-1'",
                [],
                |row| row.get(0),
            )
            .expect("count cached docs");
        assert_eq!(count, 2, "same document id must be isolated per user");
    }

    #[test]
    fn cache_rejects_invalid_json_payload() {
        let connection = Connection::open_in_memory().expect("open in-memory database");
        migrate(&connection).expect("apply migration");

        let result = connection.execute(
            "INSERT INTO cached_documents (
                user_id, collection_name, document_id, payload_json, local_updated_at_ms
            ) VALUES ('user-a', 'products', 'product-1', '{invalid-json', 1)",
            [],
        );
        assert!(result.is_err(), "invalid JSON must be rejected");
    }

    #[test]
    fn outbox_rejects_unknown_status() {
        let connection = Connection::open_in_memory().expect("open in-memory database");
        migrate(&connection).expect("apply migration");

        let result = connection.execute(
            "INSERT INTO sync_outbox (
                operation_id, user_id, aggregate_type, aggregate_id,
                operation_type, payload_json, status, created_at_ms
            ) VALUES ('operation-1', 'user-a', 'variant', 'variant-a', 'test', '{}', 'unknown', 1)",
            [],
        );
        assert!(result.is_err(), "unknown outbox states must be rejected");
    }

    #[test]
    fn outbox_rejects_duplicate_operation_ids() {
        let connection = Connection::open_in_memory().expect("open in-memory database");
        migrate(&connection).expect("apply migration");

        let insert = "INSERT INTO sync_outbox (
            operation_id, user_id, aggregate_type, aggregate_id,
            operation_type, payload_json, created_at_ms
        ) VALUES (?1, 'user-a', 'variant', 'variant-a', 'test', '{}', 1)";

        connection.execute(insert, ["operation-1"]).expect("first insert");
        let duplicate = connection.execute(insert, ["operation-1"]);
        assert!(duplicate.is_err(), "duplicate operation ID must fail");
    }
}

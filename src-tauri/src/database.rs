use rusqlite::Connection;
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

const SCHEMA_VERSION: i64 = 5;

pub(crate) fn database_path(app: &AppHandle) -> Result<PathBuf, String> {
    let mut dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    dir.push("devicio.sqlite3");
    Ok(dir)
}

pub(crate) fn open_database(path: &PathBuf) -> Result<Connection, String> {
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

    if current_version < 2 {
        let tx = connection.unchecked_transaction().map_err(|e| e.to_string())?;
        tx.execute_batch(
            "CREATE TABLE IF NOT EXISTS local_users (
                id TEXT PRIMARY KEY NOT NULL,
                username TEXT NOT NULL COLLATE NOCASE UNIQUE,
                display_name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL CHECK (role IN ('admin', 'technician')),
                is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_local_users_active
                ON local_users(is_active, username);
            CREATE UNIQUE INDEX IF NOT EXISTS idx_local_single_admin
                ON local_users(role) WHERE role = 'admin';
            PRAGMA user_version = 2;"
        ).map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
    }


    if current_version < 3 {
        let tx = connection.unchecked_transaction().map_err(|e| e.to_string())?;
        tx.execute_batch(
            "CREATE TABLE IF NOT EXISTS workspaces (
                id TEXT PRIMARY KEY NOT NULL,
                name TEXT NOT NULL,
                created_at_ms INTEGER NOT NULL
            );
            ALTER TABLE local_users ADD COLUMN workspace_id TEXT REFERENCES workspaces(id);
            INSERT OR IGNORE INTO workspaces (id, name, created_at_ms)
                SELECT id, display_name, created_at_ms FROM local_users;
            UPDATE local_users SET workspace_id = id WHERE workspace_id IS NULL;
            CREATE INDEX IF NOT EXISTS idx_local_users_workspace
                ON local_users(workspace_id, is_active);
            PRAGMA user_version = 3;"
        ).map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
    }


    if current_version < 4 {
        let tx = connection.unchecked_transaction().map_err(|e| e.to_string())?;
        tx.execute_batch(
            "CREATE TABLE IF NOT EXISTS local_references (
                id TEXT PRIMARY KEY NOT NULL,
                workspace_id TEXT NOT NULL,
                reference_type TEXT NOT NULL CHECK (reference_type IN ('category', 'brand', 'quality', 'technology')),
                name TEXT NOT NULL COLLATE NOCASE,
                active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                UNIQUE (workspace_id, reference_type, name),
                UNIQUE (id, workspace_id),
                FOREIGN KEY (workspace_id) REFERENCES workspaces(id)
            );

            CREATE TABLE IF NOT EXISTS local_products (
                id TEXT PRIMARY KEY NOT NULL,
                workspace_id TEXT NOT NULL,
                name TEXT NOT NULL,
                product_type TEXT NOT NULL CHECK (product_type IN ('SPARE_PART', 'ACCESSORY')),
                category_id TEXT,
                brand_id TEXT,
                description TEXT NOT NULL DEFAULT '',
                image_path TEXT NOT NULL DEFAULT '',
                active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                UNIQUE (id, workspace_id),
                FOREIGN KEY (workspace_id) REFERENCES workspaces(id),
                FOREIGN KEY (category_id, workspace_id) REFERENCES local_references(id, workspace_id),
                FOREIGN KEY (brand_id, workspace_id) REFERENCES local_references(id, workspace_id)
            );

            CREATE INDEX IF NOT EXISTS idx_local_products_workspace
                ON local_products(workspace_id, active, name);

            CREATE TABLE IF NOT EXISTS local_product_variants (
                id TEXT PRIMARY KEY NOT NULL,
                workspace_id TEXT NOT NULL,
                product_id TEXT NOT NULL,
                sku TEXT NOT NULL COLLATE NOCASE,
                quality_id TEXT,
                technology_id TEXT,
                purchase_price REAL NOT NULL DEFAULT 0 CHECK (purchase_price >= 0),
                selling_price REAL NOT NULL DEFAULT 0 CHECK (selling_price >= 0),
                average_cost REAL NOT NULL DEFAULT 0 CHECK (average_cost >= 0),
                current_stock REAL NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
                minimum_stock REAL NOT NULL DEFAULT 0 CHECK (minimum_stock >= 0),
                active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                UNIQUE (workspace_id, sku),
                UNIQUE (id, workspace_id),
                FOREIGN KEY (product_id, workspace_id) REFERENCES local_products(id, workspace_id),
                FOREIGN KEY (quality_id, workspace_id) REFERENCES local_references(id, workspace_id),
                FOREIGN KEY (technology_id, workspace_id) REFERENCES local_references(id, workspace_id)
            );

            CREATE INDEX IF NOT EXISTS idx_local_variants_product
                ON local_product_variants(workspace_id, product_id, active);

            CREATE TABLE IF NOT EXISTS local_suppliers (
                id TEXT PRIMARY KEY NOT NULL,
                workspace_id TEXT NOT NULL,
                name TEXT NOT NULL,
                phone TEXT NOT NULL DEFAULT '',
                email TEXT NOT NULL DEFAULT '',
                address TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                FOREIGN KEY (workspace_id) REFERENCES workspaces(id)
            );

            CREATE TABLE IF NOT EXISTS local_customers (
                id TEXT PRIMARY KEY NOT NULL,
                workspace_id TEXT NOT NULL,
                name TEXT NOT NULL,
                phone TEXT NOT NULL DEFAULT '',
                email TEXT NOT NULL DEFAULT '',
                address TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                FOREIGN KEY (workspace_id) REFERENCES workspaces(id)
            );

            CREATE TABLE IF NOT EXISTS local_stock_movements (
                id TEXT PRIMARY KEY NOT NULL,
                workspace_id TEXT NOT NULL,
                variant_id TEXT NOT NULL,
                movement_type TEXT NOT NULL CHECK (movement_type IN ('PURCHASE', 'SALE', 'REPAIR_USE', 'ADJUSTMENT', 'RETURN')),
                quantity_delta REAL NOT NULL CHECK (quantity_delta <> 0),
                unit_cost REAL NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
                reference_id TEXT,
                note TEXT NOT NULL DEFAULT '',
                created_by TEXT NOT NULL,
                created_at_ms INTEGER NOT NULL,
                FOREIGN KEY (variant_id, workspace_id) REFERENCES local_product_variants(id, workspace_id),
                FOREIGN KEY (workspace_id) REFERENCES workspaces(id)
            );

            CREATE INDEX IF NOT EXISTS idx_local_stock_movements_variant
                ON local_stock_movements(workspace_id, variant_id, created_at_ms);

            CREATE TABLE IF NOT EXISTS local_audit_logs (
                id TEXT PRIMARY KEY NOT NULL,
                workspace_id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                action TEXT NOT NULL,
                entity_type TEXT NOT NULL,
                entity_id TEXT NOT NULL,
                details TEXT NOT NULL DEFAULT '',
                created_at_ms INTEGER NOT NULL,
                FOREIGN KEY (workspace_id) REFERENCES workspaces(id),
                FOREIGN KEY (user_id) REFERENCES local_users(id)
            );
            CREATE INDEX IF NOT EXISTS idx_local_audit_logs_workspace
                ON local_audit_logs(workspace_id, created_at_ms);

            PRAGMA user_version = 4;"
        ).map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
    }


    if current_version < 5 {
        let tx = connection.unchecked_transaction().map_err(|e| e.to_string())?;
        tx.execute_batch(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_local_customers_workspace_id
                ON local_customers(id, workspace_id);
            CREATE UNIQUE INDEX IF NOT EXISTS idx_local_suppliers_workspace_id
                ON local_suppliers(id, workspace_id);

            CREATE TABLE IF NOT EXISTS local_sales (
                id TEXT PRIMARY KEY NOT NULL,
                workspace_id TEXT NOT NULL,
                sale_number TEXT NOT NULL,
                customer_id TEXT,
                status TEXT NOT NULL CHECK (status IN ('CONFIRMED', 'CANCELLED')),
                subtotal REAL NOT NULL CHECK (subtotal >= 0),
                total REAL NOT NULL CHECK (total >= 0),
                total_cost REAL NOT NULL DEFAULT 0 CHECK (total_cost >= 0),
                total_profit REAL NOT NULL DEFAULT 0,
                notes TEXT NOT NULL DEFAULT '',
                cancel_reason TEXT NOT NULL DEFAULT '',
                created_by TEXT NOT NULL,
                sale_date_ms INTEGER NOT NULL,
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                UNIQUE (workspace_id, sale_number),
                UNIQUE (id, workspace_id),
                FOREIGN KEY (workspace_id) REFERENCES workspaces(id),
                FOREIGN KEY (customer_id, workspace_id) REFERENCES local_customers(id, workspace_id),
                FOREIGN KEY (created_by) REFERENCES local_users(id)
            );

            CREATE TABLE IF NOT EXISTS local_sale_items (
                id TEXT PRIMARY KEY NOT NULL,
                workspace_id TEXT NOT NULL,
                sale_id TEXT NOT NULL,
                variant_id TEXT NOT NULL,
                quantity REAL NOT NULL CHECK (quantity > 0),
                unit_price REAL NOT NULL CHECK (unit_price >= 0),
                unit_cost REAL NOT NULL CHECK (unit_cost >= 0),
                total REAL NOT NULL CHECK (total >= 0),
                profit REAL NOT NULL,
                FOREIGN KEY (sale_id, workspace_id) REFERENCES local_sales(id, workspace_id),
                FOREIGN KEY (variant_id, workspace_id) REFERENCES local_product_variants(id, workspace_id)
            );

            CREATE INDEX IF NOT EXISTS idx_local_sales_workspace_date
                ON local_sales(workspace_id, sale_date_ms DESC);
            CREATE INDEX IF NOT EXISTS idx_local_sale_items_sale
                ON local_sale_items(workspace_id, sale_id);

            CREATE TABLE IF NOT EXISTS local_purchases (
                id TEXT PRIMARY KEY NOT NULL,
                workspace_id TEXT NOT NULL,
                purchase_number TEXT NOT NULL,
                supplier_id TEXT,
                reference_number TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL CHECK (status IN ('CONFIRMED', 'CANCELLED')),
                subtotal REAL NOT NULL CHECK (subtotal >= 0),
                total REAL NOT NULL CHECK (total >= 0),
                notes TEXT NOT NULL DEFAULT '',
                cancel_reason TEXT NOT NULL DEFAULT '',
                created_by TEXT NOT NULL,
                purchase_date_ms INTEGER NOT NULL,
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                UNIQUE (workspace_id, purchase_number),
                UNIQUE (id, workspace_id),
                FOREIGN KEY (workspace_id) REFERENCES workspaces(id),
                FOREIGN KEY (supplier_id, workspace_id) REFERENCES local_suppliers(id, workspace_id),
                FOREIGN KEY (created_by) REFERENCES local_users(id)
            );

            CREATE TABLE IF NOT EXISTS local_purchase_items (
                id TEXT PRIMARY KEY NOT NULL,
                workspace_id TEXT NOT NULL,
                purchase_id TEXT NOT NULL,
                variant_id TEXT NOT NULL,
                quantity REAL NOT NULL CHECK (quantity > 0),
                unit_cost REAL NOT NULL CHECK (unit_cost >= 0),
                total_cost REAL NOT NULL CHECK (total_cost >= 0),
                FOREIGN KEY (purchase_id, workspace_id) REFERENCES local_purchases(id, workspace_id),
                FOREIGN KEY (variant_id, workspace_id) REFERENCES local_product_variants(id, workspace_id)
            );

            CREATE INDEX IF NOT EXISTS idx_local_purchases_workspace_date
                ON local_purchases(workspace_id, purchase_date_ms DESC);
            CREATE INDEX IF NOT EXISTS idx_local_purchase_items_purchase
                ON local_purchase_items(workspace_id, purchase_id);

            CREATE TABLE IF NOT EXISTS local_repairs (
                id TEXT PRIMARY KEY NOT NULL,
                workspace_id TEXT NOT NULL,
                repair_number TEXT NOT NULL,
                customer_id TEXT,
                device_brand TEXT NOT NULL,
                device_model TEXT NOT NULL,
                imei TEXT NOT NULL DEFAULT '',
                serial_number TEXT NOT NULL DEFAULT '',
                device_condition TEXT NOT NULL DEFAULT '',
                accessories_received TEXT NOT NULL DEFAULT '',
                problem_reported TEXT NOT NULL,
                diagnosis TEXT NOT NULL DEFAULT '',
                work_performed TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                repair_price REAL NOT NULL CHECK (repair_price >= 0),
                parts_cost REAL NOT NULL DEFAULT 0 CHECK (parts_cost >= 0),
                profit REAL NOT NULL DEFAULT 0,
                status TEXT NOT NULL CHECK (status IN ('NEW', 'IN_PROGRESS', 'WAITING_PARTS', 'READY', 'COMPLETED', 'CANCELLED')),
                created_by TEXT NOT NULL,
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                UNIQUE (workspace_id, repair_number),
                UNIQUE (id, workspace_id),
                FOREIGN KEY (workspace_id) REFERENCES workspaces(id),
                FOREIGN KEY (customer_id, workspace_id) REFERENCES local_customers(id, workspace_id),
                FOREIGN KEY (created_by) REFERENCES local_users(id)
            );

            CREATE TABLE IF NOT EXISTS local_repair_parts (
                id TEXT PRIMARY KEY NOT NULL,
                workspace_id TEXT NOT NULL,
                repair_id TEXT NOT NULL,
                variant_id TEXT NOT NULL,
                quantity REAL NOT NULL CHECK (quantity > 0),
                unit_cost REAL NOT NULL CHECK (unit_cost >= 0),
                total_cost REAL NOT NULL CHECK (total_cost >= 0),
                created_at_ms INTEGER NOT NULL,
                FOREIGN KEY (repair_id, workspace_id) REFERENCES local_repairs(id, workspace_id),
                FOREIGN KEY (variant_id, workspace_id) REFERENCES local_product_variants(id, workspace_id)
            );

            CREATE INDEX IF NOT EXISTS idx_local_repairs_workspace_date
                ON local_repairs(workspace_id, created_at_ms DESC);
            CREATE INDEX IF NOT EXISTS idx_local_repair_parts_repair
                ON local_repair_parts(workspace_id, repair_id);

            CREATE TABLE IF NOT EXISTS local_payments (
                id TEXT PRIMARY KEY NOT NULL,
                workspace_id TEXT NOT NULL,
                entity_type TEXT NOT NULL CHECK (entity_type IN ('SALE', 'PURCHASE', 'REPAIR')),
                entity_id TEXT NOT NULL,
                amount REAL NOT NULL CHECK (amount > 0),
                payment_method TEXT NOT NULL,
                notes TEXT NOT NULL DEFAULT '',
                created_by TEXT NOT NULL,
                created_at_ms INTEGER NOT NULL,
                FOREIGN KEY (workspace_id) REFERENCES workspaces(id),
                FOREIGN KEY (created_by) REFERENCES local_users(id)
            );

            CREATE TABLE IF NOT EXISTS local_expenses (
                id TEXT PRIMARY KEY NOT NULL,
                workspace_id TEXT NOT NULL,
                category TEXT NOT NULL,
                description TEXT NOT NULL,
                amount REAL NOT NULL CHECK (amount > 0),
                expense_date_ms INTEGER NOT NULL,
                notes TEXT NOT NULL DEFAULT '',
                created_by TEXT NOT NULL,
                created_at_ms INTEGER NOT NULL,
                FOREIGN KEY (workspace_id) REFERENCES workspaces(id),
                FOREIGN KEY (created_by) REFERENCES local_users(id)
            );

            CREATE INDEX IF NOT EXISTS idx_local_payments_workspace_date
                ON local_payments(workspace_id, created_at_ms DESC);
            CREATE INDEX IF NOT EXISTS idx_local_expenses_workspace_date
                ON local_expenses(workspace_id, expense_date_ms DESC);

            PRAGMA user_version = 5;"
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
    fn migration_creates_version_five_schema() {
        let connection = Connection::open_in_memory().expect("open in-memory database");
        migrate(&connection).expect("apply initial migration");

        let version: i64 = connection
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .expect("read schema version");
        assert_eq!(version, 5);

        for table in [
            "app_metadata",
            "cached_documents",
            "sync_outbox",
            "sync_conflicts",
            "sync_log",
            "local_users",
            "workspaces",
            "local_references",
            "local_products",
            "local_product_variants",
            "local_suppliers",
            "local_customers",
            "local_stock_movements",
            "local_audit_logs",
            "local_sales",
            "local_sale_items",
            "local_purchases",
            "local_purchase_items",
            "local_repairs",
            "local_repair_parts",
            "local_payments",
            "local_expenses",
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
        assert_eq!(version, 5);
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
    #[test]
    fn cache_scope_accepts_only_known_collections() {
        assert!(super::validate_cache_scope("user-a", "products").is_ok());
        assert!(super::validate_cache_scope("user-a", "users").is_ok());
        assert!(super::validate_cache_scope("", "products").is_err());
        assert!(super::validate_cache_scope("user-a", "sales").is_err());
    }

    #[test]
    fn version_one_database_upgrades_without_losing_existing_cache() {
        let connection = Connection::open_in_memory().expect("open in-memory database");
        connection.execute_batch(
            "CREATE TABLE app_metadata (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
             CREATE TABLE cached_documents (
                user_id TEXT NOT NULL,
                collection_name TEXT NOT NULL,
                document_id TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                server_updated_at_ms INTEGER,
                local_updated_at_ms INTEGER NOT NULL,
                sync_state TEXT NOT NULL DEFAULT 'clean',
                PRIMARY KEY (user_id, collection_name, document_id)
             );
             CREATE TABLE sync_outbox (
                operation_id TEXT PRIMARY KEY NOT NULL, user_id TEXT NOT NULL,
                aggregate_type TEXT NOT NULL, aggregate_id TEXT NOT NULL,
                operation_type TEXT NOT NULL, payload_json TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
                created_at_ms INTEGER NOT NULL, next_attempt_at_ms INTEGER,
                last_error TEXT, synced_at_ms INTEGER
             );
             CREATE TABLE sync_conflicts (
                conflict_id TEXT PRIMARY KEY NOT NULL, operation_id TEXT NOT NULL,
                user_id TEXT NOT NULL, reason TEXT NOT NULL,
                local_payload_json TEXT NOT NULL, remote_payload_json TEXT,
                created_at_ms INTEGER NOT NULL, resolved_at_ms INTEGER,
                resolution TEXT
             );
             CREATE TABLE sync_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT, operation_id TEXT,
                user_id TEXT NOT NULL, direction TEXT NOT NULL, outcome TEXT NOT NULL,
                message TEXT, occurred_at_ms INTEGER NOT NULL
             );
             INSERT INTO cached_documents
                (user_id, collection_name, document_id, payload_json, local_updated_at_ms)
                VALUES ('owner-1', 'products', 'product-1', '{\"name\":\"Saved item\"}', 1);
             PRAGMA user_version = 1;"
        ).expect("create version one schema");

        migrate(&connection).expect("upgrade to latest schema");
        let version: i64 = connection.pragma_query_value(None, "user_version", |row| row.get(0)).expect("read version");
        assert_eq!(version, 5);

        let preserved: String = connection.query_row(
            "SELECT payload_json FROM cached_documents WHERE document_id = 'product-1'",
            [],
            |row| row.get(0),
        ).expect("read preserved cache");
        assert!(preserved.contains("Saved item"));

        let users_table: i64 = connection.query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'local_users'",
            [],
            |row| row.get(0),
        ).expect("check local users table");
        assert_eq!(users_table, 1);
    }

    #[test]
    fn only_one_admin_account_can_exist() {
        let connection = Connection::open_in_memory().expect("open in-memory database");
        migrate(&connection).expect("apply schema");

        let insert = "INSERT INTO local_users
            (id, username, display_name, password_hash, role, is_active, created_at_ms, updated_at_ms)
            VALUES (?1, ?2, ?2, 'argon-hash', 'admin', 1, 1, 1)";
        connection.execute(insert, ["admin-1", "admin"]).expect("insert first admin");
        let second = connection.execute(insert, ["admin-2", "another-admin"]);
        assert!(second.is_err(), "a second admin must be rejected by SQLite");
    }

    #[test]
    fn version_two_users_receive_a_workspace_during_upgrade() {
        let connection = Connection::open_in_memory().expect("open in-memory database");
        connection.execute_batch(
            "CREATE TABLE local_users (
                id TEXT PRIMARY KEY NOT NULL,
                username TEXT NOT NULL COLLATE NOCASE UNIQUE,
                display_name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL CHECK (role IN ('admin', 'technician')),
                is_active INTEGER NOT NULL DEFAULT 1,
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL
            );
            INSERT INTO local_users
                (id, username, display_name, password_hash, role, is_active, created_at_ms, updated_at_ms)
                VALUES ('admin-1', 'admin', 'Workshop Admin', 'hash', 'admin', 1, 10, 10);
            PRAGMA user_version = 2;"
        ).expect("create version two database");

        migrate(&connection).expect("upgrade version two database");
        let workspace: String = connection.query_row(
            "SELECT workspace_id FROM local_users WHERE id = 'admin-1'",
            [],
            |row| row.get(0),
        ).expect("read assigned workspace");
        assert_eq!(workspace, "admin-1");

        let workspace_name: String = connection.query_row(
            "SELECT name FROM workspaces WHERE id = ?1",
            [&workspace],
            |row| row.get(0),
        ).expect("read workspace name");
        assert_eq!(workspace_name, "Workshop Admin");
    }

}


const ALLOWED_CACHE_COLLECTIONS: &[&str] = &[
    "products",
    "productVariants",
    "categories",
    "brands",
    "qualityGrades",
    "technologies",
    "deviceModels",
    "suppliers",
    "users",
];

fn validate_cache_scope(user_id: &str, collection_name: &str) -> Result<(), String> {
    if user_id.trim().is_empty() {
        return Err("A non-empty user ID is required".to_string());
    }
    if !ALLOWED_CACHE_COLLECTIONS.contains(&collection_name) {
        return Err(format!("Collection '{}' is not allowed in the local cache", collection_name));
    }
    Ok(())
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CachedDocumentInput {
    pub document_id: String,
    pub payload: serde_json::Value,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CachedDocumentOutput {
    pub document_id: String,
    pub payload: serde_json::Value,
    pub server_updated_at_ms: Option<i64>,
    pub local_updated_at_ms: i64,
    pub sync_state: String,
}

#[tauri::command]
pub fn cache_replace_collection(
    app: AppHandle,
    state: tauri::State<'_, crate::auth::LocalAuthState>,
    token: String,
    user_id: String,
    collection_name: String,
    documents: Vec<CachedDocumentInput>,
    server_updated_at_ms: Option<i64>,
) -> Result<(), String> {
    crate::auth::require_user(&state, &token, &user_id)?;
    validate_cache_scope(&user_id, &collection_name)?;
    let path = database_path(&app)?;
    let mut connection = open_database(&path)?;
    let tx = connection.transaction().map_err(|e| e.to_string())?;
    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis() as i64;

    let mut incoming_ids = std::collections::HashSet::new();
    for document in documents {
        if document.document_id.trim().is_empty() {
            return Err("Cached document IDs must not be empty".to_string());
        }
        let payload_user_id = document.payload.get("userId").or_else(|| document.payload.get("uid")).and_then(|v| v.as_str());
        if payload_user_id != Some(user_id.as_str()) {
            return Err("Cached document userId does not match the cache owner".to_string());
        }
        if !incoming_ids.insert(document.document_id.clone()) {
            return Err(format!("Duplicate document ID '{}'", document.document_id));
        }
        let payload_json = serde_json::to_string(&document.payload).map_err(|e| e.to_string())?;
        tx.execute(
            "INSERT INTO cached_documents (
                user_id, collection_name, document_id, payload_json,
                server_updated_at_ms, local_updated_at_ms, sync_state
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'clean')
             ON CONFLICT(user_id, collection_name, document_id) DO UPDATE SET
                payload_json = excluded.payload_json,
                server_updated_at_ms = excluded.server_updated_at_ms,
                local_updated_at_ms = excluded.local_updated_at_ms,
                sync_state = 'clean'
             WHERE cached_documents.sync_state = 'clean'",
            rusqlite::params![
                user_id,
                collection_name,
                document.document_id,
                payload_json,
                server_updated_at_ms,
                now_ms
            ],
        ).map_err(|e| e.to_string())?;
    }

    let existing_ids: Vec<String> = {
        let mut statement = tx.prepare(
            "SELECT document_id FROM cached_documents
             WHERE user_id = ?1 AND collection_name = ?2 AND sync_state = 'clean'"
        ).map_err(|e| e.to_string())?;
        let rows = statement.query_map(
            rusqlite::params![user_id, collection_name],
            |row| row.get(0),
        ).map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<String>, _>>().map_err(|e| e.to_string())?
    };

    for existing_id in existing_ids {
        if !incoming_ids.contains(&existing_id) {
            tx.execute(
                "DELETE FROM cached_documents
                 WHERE user_id = ?1 AND collection_name = ?2
                   AND document_id = ?3 AND sync_state = 'clean'",
                rusqlite::params![user_id, collection_name, existing_id],
            ).map_err(|e| e.to_string())?;
        }
    }

    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn cache_read_collection(
    app: AppHandle,
    state: tauri::State<'_, crate::auth::LocalAuthState>,
    token: String,
    user_id: String,
    collection_name: String,
) -> Result<Vec<CachedDocumentOutput>, String> {
    crate::auth::require_user(&state, &token, &user_id)?;
    validate_cache_scope(&user_id, &collection_name)?;
    let path = database_path(&app)?;
    let connection = open_database(&path)?;
    let mut statement = connection.prepare(
        "SELECT document_id, payload_json, server_updated_at_ms,
                local_updated_at_ms, sync_state
         FROM cached_documents
         WHERE user_id = ?1 AND collection_name = ?2
         ORDER BY document_id"
    ).map_err(|e| e.to_string())?;

    let rows = statement.query_map(
        rusqlite::params![user_id, collection_name],
        |row| {
            let payload_json: String = row.get(1)?;
            let payload = serde_json::from_str(&payload_json).map_err(|e| {
                rusqlite::Error::FromSqlConversionFailure(
                    payload_json.len(),
                    rusqlite::types::Type::Text,
                    Box::new(e),
                )
            })?;
            Ok(CachedDocumentOutput {
                document_id: row.get(0)?,
                payload,
                server_updated_at_ms: row.get(2)?,
                local_updated_at_ms: row.get(3)?,
                sync_state: row.get(4)?,
            })
        },
    ).map_err(|e| e.to_string())?;

    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())


}


#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    pub file_name: String,
    pub path: String,
    pub created_at_ms: i64,
    pub size_bytes: u64,
}

fn backup_directory(app: &AppHandle) -> Result<PathBuf, String> {
    let mut directory = app.path().app_data_dir().map_err(|error| error.to_string())?;
    directory.push("backups");
    fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    Ok(directory)
}

fn timestamp_ms() -> Result<i64, String> {
    Ok(std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_millis() as i64)
}

fn backup_to_file(source_path: &PathBuf, destination_path: &PathBuf) -> Result<(), String> {
    use rusqlite::backup::Backup;
    use std::time::Duration;

    let source = Connection::open(source_path).map_err(|error| error.to_string())?;
    let mut destination = Connection::open(destination_path).map_err(|error| error.to_string())?;
    {
        let backup = Backup::new(&source, &mut destination).map_err(|error| error.to_string())?;
        backup.run_to_completion(64, Duration::from_millis(50), None)
            .map_err(|error| error.to_string())?;
    }
    let integrity: String = destination.query_row(
        "PRAGMA integrity_check",
        [],
        |row| row.get(0),
    ).map_err(|error| error.to_string())?;
    if integrity != "ok" {
        return Err(format!("SQLite backup integrity check failed: {}", integrity));
    }
    Ok(())
}

fn create_backup_file(app: &AppHandle, prefix: &str) -> Result<BackupInfo, String> {
    let source_path = database_path(app)?;
    let directory = backup_directory(app)?;
    let created_at_ms = timestamp_ms()?;
    let file_name = format!("{}-{}.sqlite3", prefix, created_at_ms);
    let destination_path = directory.join(&file_name);
    let temporary_path = directory.join(format!(".{}.tmp", file_name));

    if temporary_path.exists() {
        fs::remove_file(&temporary_path).map_err(|error| error.to_string())?;
    }
    backup_to_file(&source_path, &temporary_path)?;
    fs::rename(&temporary_path, &destination_path).map_err(|error| error.to_string())?;

    let metadata = fs::metadata(&destination_path).map_err(|error| error.to_string())?;
    Ok(BackupInfo {
        file_name,
        path: destination_path.to_string_lossy().into_owned(),
        created_at_ms,
        size_bytes: metadata.len(),
    })
}

#[tauri::command]
pub fn create_database_backup(
    app: AppHandle,
    state: tauri::State<'_, crate::auth::LocalAuthState>,
    token: String,
) -> Result<BackupInfo, String> {
    crate::auth::require_identity(&state, &token)?;
    create_backup_file(&app, "devicio-backup")
}

#[tauri::command]
pub fn list_database_backups(
    app: AppHandle,
    state: tauri::State<'_, crate::auth::LocalAuthState>,
    token: String,
) -> Result<Vec<BackupInfo>, String> {
    crate::auth::require_identity(&state, &token)?;
    let directory = backup_directory(&app)?;
    let mut backups = Vec::new();

    for entry in fs::read_dir(&directory).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let path = entry.path();
        let file_name = match path.file_name().and_then(|name| name.to_str()) {
            Some(name) if name.starts_with("devicio-backup-") && name.ends_with(".sqlite3") => name.to_string(),
            _ => continue,
        };
        let metadata = entry.metadata().map_err(|error| error.to_string())?;
        let created_at_ms = metadata.modified().ok()
            .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|duration| duration.as_millis() as i64)
            .unwrap_or(0);
        backups.push(BackupInfo {
            file_name,
            path: path.to_string_lossy().into_owned(),
            created_at_ms,
            size_bytes: metadata.len(),
        });
    }

    backups.sort_by(|left, right| right.created_at_ms.cmp(&left.created_at_ms));
    Ok(backups)
}

#[tauri::command]
pub fn restore_latest_database_backup(
    app: AppHandle,
    state: tauri::State<'_, crate::auth::LocalAuthState>,
    token: String,
) -> Result<BackupInfo, String> {
    use rusqlite::backup::Backup;
    use std::time::Duration;

    let (_, workspace_id) = crate::auth::require_identity(&state, &token)?;
    let backups = list_database_backups(app.clone(), state, token)?;
    let latest = backups.into_iter().next()
        .ok_or_else(|| "No DEVICIO backup is available to restore".to_string())?;
    let backup_path = PathBuf::from(&latest.path);
    let source = Connection::open(&backup_path).map_err(|error| error.to_string())?;

    let integrity: String = source.query_row("PRAGMA integrity_check", [], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    if integrity != "ok" {
        return Err(format!("Backup integrity check failed: {}", integrity));
    }
    let backup_schema: i64 = source.pragma_query_value(None, "user_version", |row| row.get(0))
        .map_err(|error| error.to_string())?;
    if backup_schema > SCHEMA_VERSION || backup_schema < 1 {
        return Err("The selected backup uses an unsupported database schema".to_string());
    }
    let backup_workspace: String = source.query_row(
        "SELECT workspace_id FROM local_users WHERE id = (
            SELECT id FROM local_users WHERE workspace_id = ?1 AND is_active = 1 ORDER BY created_at_ms LIMIT 1
         )",
        [&workspace_id],
        |row| row.get(0),
    ).map_err(|error| error.to_string())?;

    if backup_workspace != workspace_id {
        return Err("This backup belongs to a different workshop account".to_string());
    }

    let safety_copy = create_backup_file(&app, "devicio-pre-restore")?;
    let destination_path = database_path(&app)?;
    let mut destination = Connection::open(&destination_path).map_err(|error| error.to_string())?;
    {
        let backup = Backup::new(&source, &mut destination).map_err(|error| error.to_string())?;
        backup.run_to_completion(64, Duration::from_millis(50), None)
            .map_err(|error| error.to_string())?;
    }
    let restored_integrity: String = destination.query_row(
        "PRAGMA integrity_check", [], |row| row.get(0)
    ).map_err(|error| error.to_string())?;
    if restored_integrity != "ok" {
        return Err(format!("Restored database integrity check failed. Safety copy: {}", safety_copy.path));
    }
    Ok(latest)
}

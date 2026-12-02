use rand_core::{OsRng, RngCore};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};

use crate::{auth::{self, LocalAuthState}, database};

fn new_id() -> String {
    let mut bytes = [0_u8; 16];
    OsRng.fill_bytes(&mut bytes);
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn now_ms() -> Result<i64, String> {
    Ok(std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_millis() as i64)
}

fn normalize_name(raw: &str, label: &str) -> Result<String, String> {
    let value = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if value.is_empty() || value.chars().count() > 120 {
        return Err(format!("{label} must contain between 1 and 120 characters"));
    }
    Ok(value)
}

fn validate_reference_type(value: &str) -> Result<&'static str, String> {
    match value {
        "category" => Ok("category"),
        "brand" => Ok("brand"),
        "quality" => Ok("quality"),
        "technology" => Ok("technology"),
        _ => Err("Unsupported reference type".to_string()),
    }
}

fn ensure_reference(
    connection: &Connection,
    workspace_id: &str,
    reference_id: &Option<String>,
    expected_type: &str,
) -> Result<(), String> {
    let Some(reference_id) = reference_id.as_ref().filter(|value| !value.trim().is_empty()) else {
        return Ok(());
    };
    let exists: i64 = connection.query_row(
        "SELECT COUNT(*) FROM local_references
         WHERE id = ?1 AND workspace_id = ?2 AND reference_type = ?3 AND active = 1",
        params![reference_id, workspace_id, expected_type],
        |row| row.get(0),
    ).map_err(|error| error.to_string())?;
    if exists != 1 {
        return Err(format!("The selected {expected_type} does not exist or is inactive"));
    }
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReferenceItem {
    pub id: String,
    pub reference_type: String,
    pub name: String,
    pub active: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductItem {
    pub product_id: String,
    pub product_name: String,
    pub product_type: String,
    pub category_id: Option<String>,
    pub category_name: Option<String>,
    pub brand_id: Option<String>,
    pub brand_name: Option<String>,
    pub description: String,
    pub product_active: bool,
    pub variant_id: String,
    pub sku: String,
    pub quality_id: Option<String>,
    pub quality_name: Option<String>,
    pub technology_id: Option<String>,
    pub technology_name: Option<String>,
    pub purchase_price: f64,
    pub selling_price: f64,
    pub average_cost: f64,
    pub current_stock: f64,
    pub minimum_stock: f64,
    pub variant_active: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogSnapshot {
    pub references: Vec<ReferenceItem>,
    pub products: Vec<ProductItem>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateProductInput {
    pub name: String,
    pub product_type: String,
    pub category_id: Option<String>,
    pub brand_id: Option<String>,
    pub description: Option<String>,
    pub sku: String,
    pub quality_id: Option<String>,
    pub technology_id: Option<String>,
    pub purchase_price: f64,
    pub selling_price: f64,
    pub average_cost: f64,
    pub current_stock: f64,
    pub minimum_stock: f64,
}

#[tauri::command]
pub fn list_catalog(
    app: AppHandle,
    state: State<'_, LocalAuthState>,
    token: String,
) -> Result<CatalogSnapshot, String> {
    let (_, workspace_id) = auth::require_identity(&state, &token)?;
    let path = database::database_path(&app)?;
    let connection = database::open_database(&path)?;

    let references = {
        let mut statement = connection.prepare(
            "SELECT id, reference_type, name, active
             FROM local_references WHERE workspace_id = ?1
             ORDER BY reference_type, name COLLATE NOCASE"
        ).map_err(|error| error.to_string())?;
        let rows = statement.query_map([&workspace_id], |row| {
            Ok(ReferenceItem {
                id: row.get(0)?,
                reference_type: row.get(1)?,
                name: row.get(2)?,
                active: row.get::<_, i64>(3)? == 1,
            })
        }).map_err(|error| error.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())?
    };

    let products = {
        let mut statement = connection.prepare(
            "SELECT p.id, p.name, p.product_type, p.category_id, category.name,
                    p.brand_id, brand.name, p.description, p.active,
                    v.id, v.sku, v.quality_id, quality.name, v.technology_id,
                    technology.name, v.purchase_price, v.selling_price,
                    v.average_cost, v.current_stock, v.minimum_stock, v.active
             FROM local_products p
             INNER JOIN local_product_variants v
                ON v.product_id = p.id AND v.workspace_id = p.workspace_id
             LEFT JOIN local_references category
                ON category.id = p.category_id AND category.workspace_id = p.workspace_id
             LEFT JOIN local_references brand
                ON brand.id = p.brand_id AND brand.workspace_id = p.workspace_id
             LEFT JOIN local_references quality
                ON quality.id = v.quality_id AND quality.workspace_id = p.workspace_id
             LEFT JOIN local_references technology
                ON technology.id = v.technology_id AND technology.workspace_id = p.workspace_id
             WHERE p.workspace_id = ?1
             ORDER BY p.name COLLATE NOCASE, v.sku COLLATE NOCASE"
        ).map_err(|error| error.to_string())?;
        let rows = statement.query_map([&workspace_id], |row| {
            Ok(ProductItem {
                product_id: row.get(0)?,
                product_name: row.get(1)?,
                product_type: row.get(2)?,
                category_id: row.get(3)?,
                category_name: row.get(4)?,
                brand_id: row.get(5)?,
                brand_name: row.get(6)?,
                description: row.get(7)?,
                product_active: row.get::<_, i64>(8)? == 1,
                variant_id: row.get(9)?,
                sku: row.get(10)?,
                quality_id: row.get(11)?,
                quality_name: row.get(12)?,
                technology_id: row.get(13)?,
                technology_name: row.get(14)?,
                purchase_price: row.get(15)?,
                selling_price: row.get(16)?,
                average_cost: row.get(17)?,
                current_stock: row.get(18)?,
                minimum_stock: row.get(19)?,
                variant_active: row.get::<_, i64>(20)? == 1,
            })
        }).map_err(|error| error.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())?
    };

    Ok(CatalogSnapshot { references, products })
}

#[tauri::command]
pub fn create_reference(
    app: AppHandle,
    state: State<'_, LocalAuthState>,
    token: String,
    reference_type: String,
    name: String,
) -> Result<String, String> {
    let (_, workspace_id) = auth::require_identity(&state, &token)?;
    let reference_type = validate_reference_type(&reference_type)?;
    let name = normalize_name(&name, "Reference name")?;
    let id = new_id();
    let timestamp = now_ms()?;
    let path = database::database_path(&app)?;
    let connection = database::open_database(&path)?;

    connection.execute(
        "INSERT INTO local_references
         (id, workspace_id, reference_type, name, active, created_at_ms, updated_at_ms)
         VALUES (?1, ?2, ?3, ?4, 1, ?5, ?5)",
        params![id, workspace_id, reference_type, name, timestamp],
    ).map_err(|error| {
        if error.to_string().contains("UNIQUE") {
            format!("A {reference_type} with this name already exists")
        } else {
            error.to_string()
        }
    })?;

    Ok(id)
}

#[tauri::command]
pub fn create_product(
    app: AppHandle,
    state: State<'_, LocalAuthState>,
    token: String,
    input: CreateProductInput,
) -> Result<(String, String), String> {
    let (user_id, workspace_id) = auth::require_identity(&state, &token)?;
    let name = normalize_name(&input.name, "Product name")?;
    let sku = input.sku.trim().to_uppercase();

    if sku.is_empty() || sku.len() > 64 || !sku.chars().all(|c| c.is_ascii_alphanumeric() || "-_./".contains(c)) {
        return Err("SKU must be 1–64 characters using letters, numbers, dash, underscore, dot or slash".into());
    }
    if !matches!(input.product_type.as_str(), "SPARE_PART" | "ACCESSORY") {
        return Err("Unsupported product type".into());
    }
    for (label, value) in [
        ("Purchase price", input.purchase_price),
        ("Selling price", input.selling_price),
        ("Average cost", input.average_cost),
        ("Current stock", input.current_stock),
        ("Minimum stock", input.minimum_stock),
    ] {
        if !value.is_finite() || value < 0.0 {
            return Err(format!("{label} must be a finite non-negative number"));
        }
    }

    let path = database::database_path(&app)?;
    let mut connection = database::open_database(&path)?;
    ensure_reference(&connection, &workspace_id, &input.category_id, "category")?;
    ensure_reference(&connection, &workspace_id, &input.brand_id, "brand")?;
    ensure_reference(&connection, &workspace_id, &input.quality_id, "quality")?;
    ensure_reference(&connection, &workspace_id, &input.technology_id, "technology")?;

    let product_id = new_id();
    let variant_id = new_id();
    let movement_id = new_id();
    let timestamp = now_ms()?;
    let tx = connection.transaction().map_err(|error| error.to_string())?;

    tx.execute(
        "INSERT INTO local_products
         (id, workspace_id, name, product_type, category_id, brand_id, description, image_path,
          active, created_at_ms, updated_at_ms)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, '', 1, ?8, ?8)",
        params![
            product_id, workspace_id, name, input.product_type,
            input.category_id, input.brand_id, input.description.unwrap_or_default(), timestamp
        ],
    ).map_err(|error| error.to_string())?;

    tx.execute(
        "INSERT INTO local_product_variants
         (id, workspace_id, product_id, sku, quality_id, technology_id,
          purchase_price, selling_price, average_cost, current_stock, minimum_stock,
          active, created_at_ms, updated_at_ms)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 1, ?12, ?12)",
        params![
            variant_id, workspace_id, product_id, sku, input.quality_id,
            input.technology_id, input.purchase_price, input.selling_price,
            input.average_cost, input.current_stock, input.minimum_stock, timestamp
        ],
    ).map_err(|error| {
        if error.to_string().contains("UNIQUE") {
            "This SKU already exists in the workshop".to_string()
        } else {
            error.to_string()
        }
    })?;

    if input.current_stock > 0.0 {
        tx.execute(
            "INSERT INTO local_stock_movements
             (id, workspace_id, variant_id, movement_type, quantity_delta, unit_cost,
              reference_id, note, created_by, created_at_ms)
             VALUES (?1, ?2, ?3, 'ADJUSTMENT', ?4, ?5, NULL, 'Opening stock', ?6, ?7)",
            params![
                movement_id, workspace_id, variant_id, input.current_stock,
                input.average_cost, user_id, timestamp
            ],
        ).map_err(|error| error.to_string())?;
    }

    tx.execute(
        "INSERT INTO local_audit_logs
         (id, workspace_id, user_id, action, entity_type, entity_id, details, created_at_ms)
         VALUES (?1, ?2, ?3, 'PRODUCT_CREATE', 'product', ?4, ?5, ?6)",
        params![
            new_id(), workspace_id, user_id, product_id,
            format!("Created product {name} with SKU {sku}"), timestamp
        ],
    ).map_err(|error| error.to_string())?;

    tx.commit().map_err(|error| error.to_string())?;
    Ok((product_id, variant_id))
}

#[tauri::command]
pub fn archive_product(
    app: AppHandle,
    state: State<'_, LocalAuthState>,
    token: String,
    product_id: String,
) -> Result<(), String> {
    let (user_id, workspace_id) = auth::require_identity(&state, &token)?;
    let path = database::database_path(&app)?;
    let mut connection = database::open_database(&path)?;
    let tx = connection.transaction().map_err(|error| error.to_string())?;
    let changed = tx.execute(
        "UPDATE local_products SET active = 0, updated_at_ms = ?1
         WHERE id = ?2 AND workspace_id = ?3 AND active = 1",
        params![now_ms()?, product_id, workspace_id],
    ).map_err(|error| error.to_string())?;

    if changed == 0 {
        return Err("Product was not found or is already archived".into());
    }

    tx.execute(
        "UPDATE local_product_variants SET active = 0, updated_at_ms = ?1
         WHERE product_id = ?2 AND workspace_id = ?3",
        params![now_ms()?, product_id, workspace_id],
    ).map_err(|error| error.to_string())?;

    tx.execute(
        "INSERT INTO local_audit_logs
         (id, workspace_id, user_id, action, entity_type, entity_id, details, created_at_ms)
         VALUES (?1, ?2, ?3, 'PRODUCT_ARCHIVE', 'product', ?4, 'Archived product and its variants', ?5)",
        params![new_id(), workspace_id, user_id, product_id, now_ms()?],
    ).map_err(|error| error.to_string())?;

    tx.commit().map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn list_active_suppliers(
    app: AppHandle,
    state: State<'_, LocalAuthState>,
    token: String,
) -> Result<Vec<(String, String, String, String)>, String> {
    let (_, workspace_id) = auth::require_identity(&state, &token)?;
    let path = database::database_path(&app)?;
    let connection = database::open_database(&path)?;
    let mut statement = connection.prepare(
        "SELECT id, name, phone, email FROM local_suppliers
         WHERE workspace_id = ?1 AND active = 1 ORDER BY name COLLATE NOCASE"
    ).map_err(|error| error.to_string())?;
    let rows = statement.query_map([workspace_id], |row| {
        Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
    }).map_err(|error| error.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())
}


#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateContactInput {
    pub name: String,
    pub phone: Option<String>,
    pub email: Option<String>,
    pub address: Option<String>,
    pub notes: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactItem {
    pub id: String,
    pub kind: String,
    pub name: String,
    pub phone: String,
    pub email: String,
    pub address: String,
    pub notes: String,
    pub active: bool,
}

fn contact_table(kind: &str) -> Result<&'static str, String> {
    match kind {
        "customer" => Ok("local_customers"),
        "supplier" => Ok("local_suppliers"),
        _ => Err("Contact type must be customer or supplier".into()),
    }
}

#[tauri::command]
pub fn list_contacts(
    app: AppHandle,
    state: State<'_, LocalAuthState>,
    token: String,
    kind: String,
) -> Result<Vec<ContactItem>, String> {
    let (_, workspace_id) = auth::require_identity(&state, &token)?;
    let table = contact_table(&kind)?;
    let path = database::database_path(&app)?;
    let connection = database::open_database(&path)?;
    let sql = format!(
        "SELECT id, name, phone, email, address, notes, active
         FROM {table} WHERE workspace_id = ?1
         ORDER BY name COLLATE NOCASE"
    );
    let mut statement = connection.prepare(&sql).map_err(|error| error.to_string())?;
    let rows = statement.query_map([workspace_id], |row| {
        Ok(ContactItem {
            id: row.get(0)?,
            kind: kind.clone(),
            name: row.get(1)?,
            phone: row.get(2)?,
            email: row.get(3)?,
            address: row.get(4)?,
            notes: row.get(5)?,
            active: row.get::<_, i64>(6)? == 1,
        })
    }).map_err(|error| error.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())
}

#[tauri::command]
pub fn create_contact(
    app: AppHandle,
    state: State<'_, LocalAuthState>,
    token: String,
    kind: String,
    input: CreateContactInput,
) -> Result<String, String> {
    let (user_id, workspace_id) = auth::require_identity(&state, &token)?;
    let table = contact_table(&kind)?;
    let name = normalize_name(&input.name, "Contact name")?;
    let phone = input.phone.unwrap_or_default().trim().to_string();
    let email = input.email.unwrap_or_default().trim().to_string();
    let address = input.address.unwrap_or_default().trim().to_string();
    let notes = input.notes.unwrap_or_default().trim().to_string();
    if email.len() > 254 || phone.len() > 40 || address.len() > 500 || notes.len() > 2000 {
        return Err("Contact details exceed the allowed length".into());
    }

    let id = new_id();
    let timestamp = now_ms()?;
    let path = database::database_path(&app)?;
    let mut connection = database::open_database(&path)?;
    let tx = connection.transaction().map_err(|error| error.to_string())?;
    let sql = format!(
        "INSERT INTO {table}
         (id, workspace_id, name, phone, email, address, notes, active, created_at_ms, updated_at_ms)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 1, ?8, ?8)"
    );
    tx.execute(
        &sql,
        params![id, workspace_id, name, phone, email, address, notes, timestamp],
    ).map_err(|error| error.to_string())?;

    tx.execute(
        "INSERT INTO local_audit_logs
         (id, workspace_id, user_id, action, entity_type, entity_id, details, created_at_ms)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            new_id(), workspace_id, user_id,
            if kind == "customer" { "CUSTOMER_CREATE" } else { "SUPPLIER_CREATE" },
            kind, id, format!("Created {kind}: {name}"), timestamp
        ],
    ).map_err(|error| error.to_string())?;

    tx.commit().map_err(|error| error.to_string())?;
    Ok(id)
}

#[tauri::command]
pub fn archive_contact(
    app: AppHandle,
    state: State<'_, LocalAuthState>,
    token: String,
    kind: String,
    contact_id: String,
) -> Result<(), String> {
    let (user_id, workspace_id) = auth::require_identity(&state, &token)?;
    let table = contact_table(&kind)?;
    let path = database::database_path(&app)?;
    let mut connection = database::open_database(&path)?;
    let tx = connection.transaction().map_err(|error| error.to_string())?;
    let timestamp = now_ms()?;
    let sql = format!(
        "UPDATE {table} SET active = 0, updated_at_ms = ?1
         WHERE id = ?2 AND workspace_id = ?3 AND active = 1"
    );
    let changed = tx.execute(&sql, params![timestamp, contact_id, workspace_id])
        .map_err(|error| error.to_string())?;
    if changed == 0 {
        return Err("Contact was not found or is already archived".into());
    }

    tx.execute(
        "INSERT INTO local_audit_logs
         (id, workspace_id, user_id, action, entity_type, entity_id, details, created_at_ms)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'Archived contact', ?7)",
        params![
            new_id(), workspace_id, user_id,
            if kind == "customer" { "CUSTOMER_ARCHIVE" } else { "SUPPLIER_ARCHIVE" },
            kind, contact_id, timestamp
        ],
    ).map_err(|error| error.to_string())?;

    tx.commit().map_err(|error| error.to_string())?;
    Ok(())
}

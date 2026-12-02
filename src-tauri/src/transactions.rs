use rand_core::{OsRng, RngCore};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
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

fn valid_nonnegative(label: &str, value: f64) -> Result<(), String> {
    if !value.is_finite() || value < 0.0 {
        return Err(format!("{label} must be a finite non-negative number"));
    }
    Ok(())
}

fn weighted_average_cost(
    current_stock: f64,
    current_average: f64,
    incoming_quantity: f64,
    incoming_unit_cost: f64,
) -> f64 {
    let new_stock = current_stock + incoming_quantity;
    if new_stock <= 0.0 {
        0.0
    } else {
        ((current_stock * current_average) + (incoming_quantity * incoming_unit_cost)) / new_stock
    }
}

#[derive(Clone)]
struct VariantSnapshot {
    sku: String,
    stock: f64,
    average_cost: f64,
}

fn get_variant(
    connection: &Connection,
    workspace_id: &str,
    variant_id: &str,
) -> Result<VariantSnapshot, String> {
    connection.query_row(
        "SELECT sku, current_stock, average_cost
         FROM local_product_variants
         WHERE id = ?1 AND workspace_id = ?2 AND active = 1",
        params![variant_id, workspace_id],
        |row| Ok(VariantSnapshot {
            sku: row.get(0)?,
            stock: row.get(1)?,
            average_cost: row.get(2)?,
        }),
    ).optional().map_err(|error| error.to_string())?
      .ok_or_else(|| format!("Active product variant {variant_id} was not found"))
}

fn validate_unique_lines<'a>(
    ids: impl Iterator<Item = &'a str>,
    count: usize,
) -> Result<(), String> {
    if count == 0 || count > 100 {
        return Err("A transaction must contain between 1 and 100 lines".into());
    }
    let mut seen = HashSet::new();
    for id in ids {
        if !seen.insert(id.to_string()) {
            return Err("A transaction cannot contain the same variant more than once".into());
        }
    }
    Ok(())
}

fn validate_customer(
    connection: &Connection,
    workspace_id: &str,
    customer_id: &Option<String>,
) -> Result<(), String> {
    if let Some(id) = customer_id.as_ref().filter(|value| !value.trim().is_empty()) {
        let exists: i64 = connection.query_row(
            "SELECT COUNT(*) FROM local_customers WHERE id = ?1 AND workspace_id = ?2 AND active = 1",
            params![id, workspace_id],
            |row| row.get(0),
        ).map_err(|error| error.to_string())?;
        if exists != 1 { return Err("The selected customer is unavailable".into()); }
    }
    Ok(())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaleLineInput {
    pub variant_id: String,
    pub quantity: f64,
    pub unit_price: f64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaleInput {
    pub customer_id: Option<String>,
    pub notes: Option<String>,
    pub items: Vec<SaleLineInput>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PurchaseLineInput {
    pub variant_id: String,
    pub quantity: f64,
    pub unit_cost: f64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PurchaseInput {
    pub supplier_id: Option<String>,
    pub reference_number: Option<String>,
    pub notes: Option<String>,
    pub items: Vec<PurchaseLineInput>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepairInput {
    pub customer_id: Option<String>,
    pub device_brand: String,
    pub device_model: String,
    pub imei: Option<String>,
    pub serial_number: Option<String>,
    pub device_condition: Option<String>,
    pub accessories_received: Option<String>,
    pub problem_reported: String,
    pub diagnosis: Option<String>,
    pub work_performed: Option<String>,
    pub notes: Option<String>,
    pub repair_price: f64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransactionResult {
    pub id: String,
    pub number: String,
    pub total: f64,
}

#[tauri::command]
pub fn confirm_sale(
    app: AppHandle,
    state: State<'_, LocalAuthState>,
    token: String,
    input: SaleInput,
) -> Result<TransactionResult, String> {
    let (user_id, workspace_id) = auth::require_identity(&state, &token)?;
    validate_unique_lines(input.items.iter().map(|item| item.variant_id.as_str()), input.items.len())?;
    for item in &input.items {
        if !item.quantity.is_finite() || item.quantity <= 0.0 {
            return Err("Sale quantities must be greater than zero".into());
        }
        valid_nonnegative("Sale unit price", item.unit_price)?;
    }

    let path = database::database_path(&app)?;
    let mut connection = database::open_database(&path)?;
    let tx = connection.transaction().map_err(|error| error.to_string())?;
    validate_customer(&tx, &workspace_id, &input.customer_id)?;

    let mut snapshots = Vec::with_capacity(input.items.len());
    for item in &input.items {
        let variant = get_variant(&tx, &workspace_id, &item.variant_id)?;
        if variant.stock < item.quantity {
            return Err(format!("Insufficient stock for SKU {}: available {}, requested {}", variant.sku, variant.stock, item.quantity));
        }
        snapshots.push(variant);
    }

    let sale_id = new_id();
    let timestamp = now_ms()?;
    let sale_number = format!("SALE-{timestamp}-{}", &sale_id[..6]);
    let mut total = 0.0_f64;
    let mut total_cost = 0.0_f64;
    
    for (item, variant) in input.items.iter().zip(snapshots.iter()) {
        let line_total = item.quantity * item.unit_price;
        let line_cost = item.quantity * variant.average_cost;
        total += line_total;
        total_cost += line_cost;
    }
    let profit = total - total_cost;

    tx.execute(
        "INSERT INTO local_sales
         (id, workspace_id, sale_number, customer_id, status, subtotal, total,
          total_cost, total_profit, notes, created_by, sale_date_ms, created_at_ms, updated_at_ms)
         VALUES (?1, ?2, ?3, ?4, 'CONFIRMED', ?5, ?5, ?6, ?7, ?8, ?9, ?10, ?10, ?10)",
        params![
            sale_id, workspace_id, sale_number, input.customer_id,
            total, total_cost, profit, input.notes.unwrap_or_default(),
            user_id, timestamp
        ],
    ).map_err(|error| error.to_string())?;

    for (item, variant) in input.items.iter().zip(snapshots.iter()) {
        let item_total = item.quantity * item.unit_price;
        let item_cost = item.quantity * variant.average_cost;
        let new_stock = variant.stock - item.quantity;
        let item_id = new_id();
        tx.execute(
            "INSERT INTO local_sale_items
             (id, workspace_id, sale_id, variant_id, quantity, unit_price, unit_cost, total, profit)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                item_id, workspace_id, sale_id, item.variant_id, item.quantity,
                item.unit_price, variant.average_cost, item_total, item_total - item_cost
            ],
        ).map_err(|error| error.to_string())?;

        tx.execute(
            "UPDATE local_product_variants SET current_stock = ?1, updated_at_ms = ?2
             WHERE id = ?3 AND workspace_id = ?4",
            params![new_stock, timestamp, item.variant_id, workspace_id],
        ).map_err(|error| error.to_string())?;

        tx.execute(
            "INSERT INTO local_stock_movements
             (id, workspace_id, variant_id, movement_type, quantity_delta, unit_cost,
              reference_id, note, created_by, created_at_ms)
             VALUES (?1, ?2, ?3, 'SALE', ?4, ?5, ?6, 'Confirmed sale', ?7, ?8)",
            params![
                new_id(), workspace_id, item.variant_id, -item.quantity,
                variant.average_cost, sale_id, user_id, timestamp
            ],
        ).map_err(|error| error.to_string())?;
    }

    tx.execute(
        "INSERT INTO local_audit_logs
         (id, workspace_id, user_id, action, entity_type, entity_id, details, created_at_ms)
         VALUES (?1, ?2, ?3, 'SALE_CONFIRM', 'sale', ?4, ?5, ?6)",
        params![new_id(), workspace_id, user_id, sale_id, format!("Confirmed {sale_number}"), timestamp],
    ).map_err(|error| error.to_string())?;

    tx.commit().map_err(|error| error.to_string())?;
    Ok(TransactionResult { id: sale_id, number: sale_number, total })
}

#[tauri::command]
pub fn cancel_sale(
    app: AppHandle,
    state: State<'_, LocalAuthState>,
    token: String,
    sale_id: String,
    reason: String,
) -> Result<(), String> {
    let (user_id, workspace_id) = auth::require_identity(&state, &token)?;
    let path = database::database_path(&app)?;
    let mut connection = database::open_database(&path)?;
    let tx = connection.transaction().map_err(|error| error.to_string())?;

    let sale = tx.query_row(
        "SELECT sale_number, status FROM local_sales WHERE id = ?1 AND workspace_id = ?2",
        params![sale_id, workspace_id],
        |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)),
    ).optional().map_err(|error| error.to_string())?
      .ok_or_else(|| "Sale was not found".to_string())?;
    if sale.1 == "CANCELLED" { return Err("Sale is already cancelled".into()); }

    let items = {
        let mut statement = tx.prepare(
            "SELECT variant_id, quantity, unit_cost FROM local_sale_items
             WHERE sale_id = ?1 AND workspace_id = ?2"
        ).map_err(|error| error.to_string())?;
        let rows = statement.query_map(params![sale_id, workspace_id], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, f64>(1)?, row.get::<_, f64>(2)?))
        }).map_err(|error| error.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())?
    };

    let timestamp = now_ms()?;
    for (variant_id, quantity, historical_cost) in items {
        let current = tx.query_row(
            "SELECT current_stock, average_cost FROM local_product_variants
             WHERE id = ?1 AND workspace_id = ?2",
            params![variant_id, workspace_id],
            |row| Ok((row.get::<_, f64>(0)?, row.get::<_, f64>(1)?)),
        ).optional().map_err(|error| error.to_string())?
          .ok_or_else(|| format!("Variant {variant_id} is missing; sale cannot be reversed safely"))?;
        let new_stock = current.0 + quantity;
        let new_average = weighted_average_cost(current.0, current.1, quantity, historical_cost);

        tx.execute(
            "UPDATE local_product_variants SET current_stock = ?1, average_cost = ?2, updated_at_ms = ?3
             WHERE id = ?4 AND workspace_id = ?5",
            params![new_stock, new_average, timestamp, variant_id, workspace_id],
        ).map_err(|error| error.to_string())?;
        tx.execute(
            "INSERT INTO local_stock_movements
             (id, workspace_id, variant_id, movement_type, quantity_delta, unit_cost,
              reference_id, note, created_by, created_at_ms)
             VALUES (?1, ?2, ?3, 'RETURN', ?4, ?5, ?6, 'Sale cancellation reversal', ?7, ?8)",
            params![new_id(), workspace_id, variant_id, quantity, historical_cost, sale_id, user_id, timestamp],
        ).map_err(|error| error.to_string())?;
    }

    tx.execute(
        "UPDATE local_sales SET status = 'CANCELLED', cancel_reason = ?1, updated_at_ms = ?2
         WHERE id = ?3 AND workspace_id = ?4",
        params![reason, timestamp, sale_id, workspace_id],
    ).map_err(|error| error.to_string())?;
    tx.execute(
        "INSERT INTO local_audit_logs
         (id, workspace_id, user_id, action, entity_type, entity_id, details, created_at_ms)
         VALUES (?1, ?2, ?3, 'SALE_CANCEL', 'sale', ?4, ?5, ?6)",
        params![new_id(), workspace_id, user_id, sale_id, reason, timestamp],
    ).map_err(|error| error.to_string())?;
    tx.commit().map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn confirm_purchase(
    app: AppHandle,
    state: State<'_, LocalAuthState>,
    token: String,
    input: PurchaseInput,
) -> Result<TransactionResult, String> {
    let (user_id, workspace_id) = auth::require_identity(&state, &token)?;
    validate_unique_lines(input.items.iter().map(|item| item.variant_id.as_str()), input.items.len())?;
    for item in &input.items {
        if !item.quantity.is_finite() || item.quantity <= 0.0 {
            return Err("Purchase quantities must be greater than zero".into());
        }
        valid_nonnegative("Purchase unit cost", item.unit_cost)?;
    }

    let path = database::database_path(&app)?;
    let mut connection = database::open_database(&path)?;
    let tx = connection.transaction().map_err(|error| error.to_string())?;
    if let Some(supplier_id) = input.supplier_id.as_ref().filter(|value| !value.trim().is_empty()) {
        let exists: i64 = tx.query_row(
            "SELECT COUNT(*) FROM local_suppliers WHERE id = ?1 AND workspace_id = ?2 AND active = 1",
            params![supplier_id, workspace_id],
            |row| row.get(0),
        ).map_err(|error| error.to_string())?;
        if exists != 1 { return Err("The selected supplier is unavailable".into()); }
    }

    let mut snapshots = Vec::with_capacity(input.items.len());
    for item in &input.items {
        snapshots.push(get_variant(&tx, &workspace_id, &item.variant_id)?);
    }

    let purchase_id = new_id();
    let timestamp = now_ms()?;
    let purchase_number = format!("PUR-{timestamp}-{}", &purchase_id[..6]);
    let total: f64 = input.items.iter().map(|item| item.quantity * item.unit_cost).sum();
    tx.execute(
        "INSERT INTO local_purchases
         (id, workspace_id, purchase_number, supplier_id, reference_number, status,
          subtotal, total, notes, created_by, purchase_date_ms, created_at_ms, updated_at_ms)
         VALUES (?1, ?2, ?3, ?4, ?5, 'CONFIRMED', ?6, ?6, ?7, ?8, ?9, ?9, ?9)",
        params![
            purchase_id, workspace_id, purchase_number, input.supplier_id,
            input.reference_number.unwrap_or_default(), total,
            input.notes.unwrap_or_default(), user_id, timestamp
        ],
    ).map_err(|error| error.to_string())?;

    for (item, variant) in input.items.iter().zip(snapshots.iter()) {
        let new_stock = variant.stock + item.quantity;
        let new_average = weighted_average_cost(variant.stock, variant.average_cost, item.quantity, item.unit_cost);
        let line_total = item.quantity * item.unit_cost;
        tx.execute(
            "INSERT INTO local_purchase_items
             (id, workspace_id, purchase_id, variant_id, quantity, unit_cost, total_cost)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![new_id(), workspace_id, purchase_id, item.variant_id, item.quantity, item.unit_cost, line_total],
        ).map_err(|error| error.to_string())?;
        tx.execute(
            "UPDATE local_product_variants SET current_stock = ?1, average_cost = ?2, updated_at_ms = ?3
             WHERE id = ?4 AND workspace_id = ?5",
            params![new_stock, new_average, timestamp, item.variant_id, workspace_id],
        ).map_err(|error| error.to_string())?;
        tx.execute(
            "INSERT INTO local_stock_movements
             (id, workspace_id, variant_id, movement_type, quantity_delta, unit_cost,
              reference_id, note, created_by, created_at_ms)
             VALUES (?1, ?2, ?3, 'PURCHASE', ?4, ?5, ?6, 'Purchase receipt', ?7, ?8)",
            params![new_id(), workspace_id, item.variant_id, item.quantity, item.unit_cost, purchase_id, user_id, timestamp],
        ).map_err(|error| error.to_string())?;
    }

    tx.execute(
        "INSERT INTO local_audit_logs
         (id, workspace_id, user_id, action, entity_type, entity_id, details, created_at_ms)
         VALUES (?1, ?2, ?3, 'PURCHASE_CONFIRM', 'purchase', ?4, ?5, ?6)",
        params![new_id(), workspace_id, user_id, purchase_id, format!("Confirmed {purchase_number}"), timestamp],
    ).map_err(|error| error.to_string())?;
    tx.commit().map_err(|error| error.to_string())?;
    Ok(TransactionResult { id: purchase_id, number: purchase_number, total })
}

#[tauri::command]
pub fn cancel_purchase(
    app: AppHandle,
    state: State<'_, LocalAuthState>,
    token: String,
    purchase_id: String,
    reason: String,
) -> Result<(), String> {
    let (user_id, workspace_id) = auth::require_identity(&state, &token)?;
    let path = database::database_path(&app)?;
    let mut connection = database::open_database(&path)?;
    let tx = connection.transaction().map_err(|error| error.to_string())?;

    let status: Option<String> = tx.query_row(
        "SELECT status FROM local_purchases WHERE id = ?1 AND workspace_id = ?2",
        params![purchase_id, workspace_id],
        |row| row.get(0),
    ).optional().map_err(|error| error.to_string())?;
    let status = status.ok_or_else(|| "Purchase was not found".to_string())?;
    if status == "CANCELLED" { return Err("Purchase is already cancelled".into()); }

    let items = {
        let mut statement = tx.prepare(
            "SELECT variant_id, quantity, unit_cost FROM local_purchase_items
             WHERE purchase_id = ?1 AND workspace_id = ?2"
        ).map_err(|error| error.to_string())?;
        let rows = statement.query_map(params![purchase_id, workspace_id], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, f64>(1)?, row.get::<_, f64>(2)?))
        }).map_err(|error| error.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())?
    };

    let timestamp = now_ms()?;
    for (variant_id, quantity, unit_cost) in items {
        let current = tx.query_row(
            "SELECT current_stock, average_cost FROM local_product_variants
             WHERE id = ?1 AND workspace_id = ?2",
            params![variant_id, workspace_id],
            |row| Ok((row.get::<_, f64>(0)?, row.get::<_, f64>(1)?)),
        ).optional().map_err(|error| error.to_string())?
          .ok_or_else(|| format!("Variant {variant_id} is missing; purchase cannot be reversed safely"))?;
        let new_stock = current.0 - quantity;
        if new_stock < -0.000001 {
            return Err(format!("Purchase cannot be cancelled: SKU {variant_id} no longer has enough stock"));
        }
        let new_stock = new_stock.max(0.0);
        let remaining_value = (current.0 * current.1) - (quantity * unit_cost);
        let new_average = if new_stock > 0.0 { (remaining_value / new_stock).max(0.0) } else { 0.0 };

        tx.execute(
            "UPDATE local_product_variants SET current_stock = ?1, average_cost = ?2, updated_at_ms = ?3
             WHERE id = ?4 AND workspace_id = ?5",
            params![new_stock, new_average, timestamp, variant_id, workspace_id],
        ).map_err(|error| error.to_string())?;
        tx.execute(
            "INSERT INTO local_stock_movements
             (id, workspace_id, variant_id, movement_type, quantity_delta, unit_cost,
              reference_id, note, created_by, created_at_ms)
             VALUES (?1, ?2, ?3, 'ADJUSTMENT', ?4, ?5, ?6, 'Purchase cancellation reversal', ?7, ?8)",
            params![new_id(), workspace_id, variant_id, -quantity, unit_cost, purchase_id, user_id, timestamp],
        ).map_err(|error| error.to_string())?;
    }

    tx.execute(
        "UPDATE local_purchases SET status = 'CANCELLED', cancel_reason = ?1, updated_at_ms = ?2
         WHERE id = ?3 AND workspace_id = ?4",
        params![reason, timestamp, purchase_id, workspace_id],
    ).map_err(|error| error.to_string())?;
    tx.execute(
        "INSERT INTO local_audit_logs
         (id, workspace_id, user_id, action, entity_type, entity_id, details, created_at_ms)
         VALUES (?1, ?2, ?3, 'PURCHASE_CANCEL', 'purchase', ?4, ?5, ?6)",
        params![new_id(), workspace_id, user_id, purchase_id, reason, timestamp],
    ).map_err(|error| error.to_string())?;
    tx.commit().map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn create_repair(
    app: AppHandle,
    state: State<'_, LocalAuthState>,
    token: String,
    input: RepairInput,
) -> Result<TransactionResult, String> {
    let (user_id, workspace_id) = auth::require_identity(&state, &token)?;
    let brand = input.device_brand.trim();
    let model = input.device_model.trim();
    let problem = input.problem_reported.trim();
    if brand.is_empty() || model.is_empty() || problem.is_empty() {
        return Err("Device brand, model and reported problem are required".into());
    }
    valid_nonnegative("Repair price", input.repair_price)?;
    let path = database::database_path(&app)?;
    let mut connection = database::open_database(&path)?;
    let id = new_id();
    let timestamp = now_ms()?;
    let number = format!("REP-{timestamp}-{}", &id[..6]);
    let tx = connection.transaction().map_err(|error| error.to_string())?;
    validate_customer(&tx, &workspace_id, &input.customer_id)?;
    tx.execute(
        "INSERT INTO local_repairs
         (id, workspace_id, repair_number, customer_id, device_brand, device_model,
          imei, serial_number, device_condition, accessories_received, problem_reported,
          diagnosis, work_performed, notes, repair_price, parts_cost, profit, status,
          created_by, created_at_ms, updated_at_ms)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14,
                 ?15, 0, ?15, 'NEW', ?16, ?17, ?17)",
        params![
            id, workspace_id, number, input.customer_id, brand, model,
            input.imei.unwrap_or_default(), input.serial_number.unwrap_or_default(),
            input.device_condition.unwrap_or_default(), input.accessories_received.unwrap_or_default(),
            problem, input.diagnosis.unwrap_or_default(), input.work_performed.unwrap_or_default(),
            input.notes.unwrap_or_default(), input.repair_price, user_id, timestamp
        ],
    ).map_err(|error| error.to_string())?;
    tx.execute(
        "INSERT INTO local_audit_logs
         (id, workspace_id, user_id, action, entity_type, entity_id, details, created_at_ms)
         VALUES (?1, ?2, ?3, 'REPAIR_CREATE', 'repair', ?4, ?5, ?6)",
        params![new_id(), workspace_id, user_id, id, format!("Created {number}"), timestamp],
    ).map_err(|error| error.to_string())?;
    tx.commit().map_err(|error| error.to_string())?;
    Ok(TransactionResult { id, number, total: input.repair_price })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepairPartInput {
    pub variant_id: String,
    pub quantity: f64,
}

#[tauri::command]
pub fn consume_repair_part(
    app: AppHandle,
    state: State<'_, LocalAuthState>,
    token: String,
    repair_id: String,
    input: RepairPartInput,
) -> Result<(), String> {
    let (user_id, workspace_id) = auth::require_identity(&state, &token)?;
    if !input.quantity.is_finite() || input.quantity <= 0.0 {
        return Err("Repair part quantity must be greater than zero".into());
    }
    let path = database::database_path(&app)?;
    let mut connection = database::open_database(&path)?;
    let tx = connection.transaction().map_err(|error| error.to_string())?;

    let repair = tx.query_row(
        "SELECT repair_number, repair_price, parts_cost, status
         FROM local_repairs WHERE id = ?1 AND workspace_id = ?2",
        params![repair_id, workspace_id],
        |row| Ok((
            row.get::<_, String>(0)?, row.get::<_, f64>(1)?,
            row.get::<_, f64>(2)?, row.get::<_, String>(3)?
        )),
    ).optional().map_err(|error| error.to_string())?
      .ok_or_else(|| "Repair was not found".to_string())?;
    if repair.3 == "COMPLETED" || repair.3 == "CANCELLED" {
        return Err("Parts cannot be consumed for a completed or cancelled repair".into());
    }

    let variant = tx.query_row(
        "SELECT sku, current_stock, average_cost FROM local_product_variants
         WHERE id = ?1 AND workspace_id = ?2 AND active = 1",
        params![input.variant_id, workspace_id],
        |row| Ok((row.get::<_, String>(0)?, row.get::<_, f64>(1)?, row.get::<_, f64>(2)?)),
    ).optional().map_err(|error| error.to_string())?
      .ok_or_else(|| "Active product variant was not found".to_string())?;
    if variant.1 < input.quantity {
        return Err(format!("Insufficient stock for SKU {}: available {}, requested {}", variant.0, variant.1, input.quantity));
    }

    let timestamp = now_ms()?;
    let unit_cost = variant.2;
    let total_cost = input.quantity * unit_cost;
    let new_parts_cost = repair.2 + total_cost;
    let new_profit = repair.1 - new_parts_cost;
    let new_stock = variant.1 - input.quantity;

    tx.execute(
        "INSERT INTO local_repair_parts
         (id, workspace_id, repair_id, variant_id, quantity, unit_cost, total_cost, created_at_ms)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![new_id(), workspace_id, repair_id, input.variant_id, input.quantity, unit_cost, total_cost, timestamp],
    ).map_err(|error| error.to_string())?;
    tx.execute(
        "UPDATE local_repairs SET parts_cost = ?1, profit = ?2, status = 'IN_PROGRESS', updated_at_ms = ?3
         WHERE id = ?4 AND workspace_id = ?5",
        params![new_parts_cost, new_profit, timestamp, repair_id, workspace_id],
    ).map_err(|error| error.to_string())?;
    tx.execute(
        "UPDATE local_product_variants SET current_stock = ?1, updated_at_ms = ?2
         WHERE id = ?3 AND workspace_id = ?4",
        params![new_stock, timestamp, input.variant_id, workspace_id],
    ).map_err(|error| error.to_string())?;
    tx.execute(
        "INSERT INTO local_stock_movements
         (id, workspace_id, variant_id, movement_type, quantity_delta, unit_cost,
          reference_id, note, created_by, created_at_ms)
         VALUES (?1, ?2, ?3, 'REPAIR_USE', ?4, ?5, ?6, 'Repair part consumption', ?7, ?8)",
        params![new_id(), workspace_id, input.variant_id, -input.quantity, unit_cost, repair_id, user_id, timestamp],
    ).map_err(|error| error.to_string())?;
    tx.execute(
        "INSERT INTO local_audit_logs
         (id, workspace_id, user_id, action, entity_type, entity_id, details, created_at_ms)
         VALUES (?1, ?2, ?3, 'REPAIR_PART_USE', 'repair', ?4, ?5, ?6)",
        params![new_id(), workspace_id, user_id, repair_id, format!("Consumed {} of SKU {}", input.quantity, variant.0), timestamp],
    ).map_err(|error| error.to_string())?;

    tx.commit().map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn update_repair_status(
    app: AppHandle,
    state: State<'_, LocalAuthState>,
    token: String,
    repair_id: String,
    status: String,
) -> Result<(), String> {
    let (user_id, workspace_id) = auth::require_identity(&state, &token)?;
    if !matches!(status.as_str(), "NEW" | "IN_PROGRESS" | "WAITING_PARTS" | "READY" | "COMPLETED" | "CANCELLED") {
        return Err("Unsupported repair status".into());
    }
    let path = database::database_path(&app)?;
    let mut connection = database::open_database(&path)?;
    let tx = connection.transaction().map_err(|error| error.to_string())?;
    let changed = tx.execute(
        "UPDATE local_repairs SET status = ?1, updated_at_ms = ?2
         WHERE id = ?3 AND workspace_id = ?4",
        params![status, now_ms()?, repair_id, workspace_id],
    ).map_err(|error| error.to_string())?;
    if changed == 0 { return Err("Repair was not found".into()); }
    tx.execute(
        "INSERT INTO local_audit_logs
         (id, workspace_id, user_id, action, entity_type, entity_id, details, created_at_ms)
         VALUES (?1, ?2, ?3, 'REPAIR_STATUS', 'repair', ?4, ?5, ?6)",
        params![new_id(), workspace_id, user_id, repair_id, format!("Status changed to {status}"), now_ms()?],
    ).map_err(|error| error.to_string())?;
    tx.commit().map_err(|error| error.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn weighted_average_cost_uses_quantity_weighting() {
        let value = weighted_average_cost(10.0, 100.0, 5.0, 130.0);
        assert!((value - 110.0).abs() < 0.000001);
    }

    #[test]
    fn weighted_average_cost_handles_empty_stock() {
        assert_eq!(weighted_average_cost(0.0, 0.0, 3.0, 50.0), 50.0);
    }
}


#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpenseInput {
    pub category: String,
    pub description: String,
    pub amount: f64,
    pub expense_date_ms: i64,
    pub notes: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PaymentInput {
    pub entity_type: String,
    pub entity_id: String,
    pub amount: f64,
    pub payment_method: String,
    pub notes: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpenseItem {
    pub id: String,
    pub category: String,
    pub description: String,
    pub amount: f64,
    pub expense_date_ms: i64,
    pub notes: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PaymentItem {
    pub id: String,
    pub entity_type: String,
    pub entity_id: String,
    pub amount: f64,
    pub payment_method: String,
    pub notes: String,
    pub created_at_ms: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FinanceSnapshot {
    pub expenses: Vec<ExpenseItem>,
    pub payments: Vec<PaymentItem>,
}

#[tauri::command]
pub fn create_expense(
    app: AppHandle,
    state: State<'_, LocalAuthState>,
    token: String,
    input: ExpenseInput,
) -> Result<String, String> {
    let (user_id, workspace_id) = auth::require_identity(&state, &token)?;
    let category = input.category.trim();
    let description = input.description.trim();
    if category.is_empty() || category.chars().count() > 80 {
        return Err("Expense category must contain 1–80 characters".into());
    }
    if description.is_empty() || description.chars().count() > 240 {
        return Err("Expense description must contain 1–240 characters".into());
    }
    if !input.amount.is_finite() || input.amount <= 0.0 || input.expense_date_ms <= 0 {
        return Err("Expense amount and date must be valid".into());
    }

    let id = new_id();
    let timestamp = now_ms()?;
    let path = database::database_path(&app)?;
    let mut connection = database::open_database(&path)?;
    let tx = connection.transaction().map_err(|error| error.to_string())?;
    tx.execute(
        "INSERT INTO local_expenses
         (id, workspace_id, category, description, amount, expense_date_ms, notes, created_by, created_at_ms)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            id, workspace_id, category, description, input.amount,
            input.expense_date_ms, input.notes.unwrap_or_default(), user_id, timestamp
        ],
    ).map_err(|error| error.to_string())?;
    tx.execute(
        "INSERT INTO local_audit_logs
         (id, workspace_id, user_id, action, entity_type, entity_id, details, created_at_ms)
         VALUES (?1, ?2, ?3, 'EXPENSE_CREATE', 'expense', ?4, ?5, ?6)",
        params![new_id(), workspace_id, user_id, id, format!("{category}: {description}"), timestamp],
    ).map_err(|error| error.to_string())?;
    tx.commit().map_err(|error| error.to_string())?;
    Ok(id)
}

#[tauri::command]
pub fn add_payment(
    app: AppHandle,
    state: State<'_, LocalAuthState>,
    token: String,
    input: PaymentInput,
) -> Result<String, String> {
    let (user_id, workspace_id) = auth::require_identity(&state, &token)?;
    if !input.amount.is_finite() || input.amount <= 0.0 {
        return Err("Payment amount must be greater than zero".into());
    }
    if !matches!(input.payment_method.as_str(), "CASH" | "CARD" | "BANK_TRANSFER" | "OTHER") {
        return Err("Unsupported payment method".into());
    }

    let path = database::database_path(&app)?;
    let mut connection = database::open_database(&path)?;
    let tx = connection.transaction().map_err(|error| error.to_string())?;

    let (table, total_column) = match input.entity_type.as_str() {
        "SALE" => ("local_sales", "total"),
        "PURCHASE" => ("local_purchases", "total"),
        "REPAIR" => ("local_repairs", "repair_price"),
        _ => return Err("Payment entity must be SALE, PURCHASE or REPAIR".into()),
    };
    let sql = format!("SELECT {total_column} FROM {table} WHERE id = ?1 AND workspace_id = ?2");
    let total: f64 = tx.query_row(&sql, params![input.entity_id, workspace_id], |row| row.get(0))
        .optional().map_err(|error| error.to_string())?
        .ok_or_else(|| "Payment target was not found".to_string())?;
    let paid: f64 = tx.query_row(
        "SELECT COALESCE(SUM(amount), 0) FROM local_payments
         WHERE entity_type = ?1 AND entity_id = ?2 AND workspace_id = ?3",
        params![input.entity_type, input.entity_id, workspace_id],
        |row| row.get(0),
    ).map_err(|error| error.to_string())?;
    if input.amount > (total - paid) + 0.000001 {
        return Err(format!("Payment exceeds the remaining balance of {:.2}", (total - paid).max(0.0)));
    }

    let id = new_id();
    let timestamp = now_ms()?;
    tx.execute(
        "INSERT INTO local_payments
         (id, workspace_id, entity_type, entity_id, amount, payment_method, notes, created_by, created_at_ms)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            id, workspace_id, input.entity_type, input.entity_id,
            input.amount, input.payment_method, input.notes.unwrap_or_default(), user_id, timestamp
        ],
    ).map_err(|error| error.to_string())?;
    tx.execute(
        "INSERT INTO local_audit_logs
         (id, workspace_id, user_id, action, entity_type, entity_id, details, created_at_ms)
         VALUES (?1, ?2, ?3, 'PAYMENT_CREATE', 'payment', ?4, ?5, ?6)",
        params![new_id(), workspace_id, user_id, id, format!("{} payment: {:.2}", input.entity_type, input.amount), timestamp],
    ).map_err(|error| error.to_string())?;
    tx.commit().map_err(|error| error.to_string())?;
    Ok(id)
}

#[tauri::command]
pub fn list_finance(
    app: AppHandle,
    state: State<'_, LocalAuthState>,
    token: String,
) -> Result<FinanceSnapshot, String> {
    let (_, workspace_id) = auth::require_identity(&state, &token)?;
    let path = database::database_path(&app)?;
    let connection = database::open_database(&path)?;

    let expenses = {
        let mut statement = connection.prepare(
            "SELECT id, category, description, amount, expense_date_ms, notes
             FROM local_expenses WHERE workspace_id = ?1
             ORDER BY expense_date_ms DESC LIMIT 500"
        ).map_err(|error| error.to_string())?;
        let rows = statement.query_map([&workspace_id], |row| {
            Ok(ExpenseItem {
                id: row.get(0)?,
                category: row.get(1)?,
                description: row.get(2)?,
                amount: row.get(3)?,
                expense_date_ms: row.get(4)?,
                notes: row.get(5)?,
            })
        }).map_err(|error| error.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())?
    };

    let payments = {
        let mut statement = connection.prepare(
            "SELECT id, entity_type, entity_id, amount, payment_method, notes, created_at_ms
             FROM local_payments WHERE workspace_id = ?1
             ORDER BY created_at_ms DESC LIMIT 500"
        ).map_err(|error| error.to_string())?;
        let rows = statement.query_map([&workspace_id], |row| {
            Ok(PaymentItem {
                id: row.get(0)?,
                entity_type: row.get(1)?,
                entity_id: row.get(2)?,
                amount: row.get(3)?,
                payment_method: row.get(4)?,
                notes: row.get(5)?,
                created_at_ms: row.get(6)?,
            })
        }).map_err(|error| error.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())?
    };

    Ok(FinanceSnapshot { expenses, payments })
}


#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SaleSummary {
    pub id: String,
    pub number: String,
    pub customer_name: Option<String>,
    pub status: String,
    pub total: f64,
    pub total_cost: f64,
    pub total_profit: f64,
    pub paid: f64,
    pub balance: f64,
    pub date_ms: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PurchaseSummary {
    pub id: String,
    pub number: String,
    pub supplier_name: Option<String>,
    pub status: String,
    pub total: f64,
    pub paid: f64,
    pub balance: f64,
    pub date_ms: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepairSummary {
    pub id: String,
    pub number: String,
    pub customer_name: Option<String>,
    pub device_brand: String,
    pub device_model: String,
    pub problem_reported: String,
    pub status: String,
    pub repair_price: f64,
    pub parts_cost: f64,
    pub profit: f64,
    pub paid: f64,
    pub balance: f64,
    pub date_ms: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransactionSnapshot {
    pub sales: Vec<SaleSummary>,
    pub purchases: Vec<PurchaseSummary>,
    pub repairs: Vec<RepairSummary>,
}

#[tauri::command]
pub fn list_transactions(
    app: AppHandle,
    state: State<'_, LocalAuthState>,
    token: String,
) -> Result<TransactionSnapshot, String> {
    let (_, workspace_id) = auth::require_identity(&state, &token)?;
    let path = database::database_path(&app)?;
    let connection = database::open_database(&path)?;

    let sales = {
        let mut statement = connection.prepare(
            "SELECT s.id, s.sale_number, c.name, s.status, s.total, s.total_cost,
                    s.total_profit, COALESCE(p.paid, 0), s.sale_date_ms
             FROM local_sales s
             LEFT JOIN local_customers c
                ON c.id = s.customer_id AND c.workspace_id = s.workspace_id
             LEFT JOIN (
                SELECT entity_id, SUM(amount) AS paid
                FROM local_payments
                WHERE workspace_id = ?1 AND entity_type = 'SALE'
                GROUP BY entity_id
             ) p ON p.entity_id = s.id
             WHERE s.workspace_id = ?1
             ORDER BY s.sale_date_ms DESC LIMIT 500"
        ).map_err(|error| error.to_string())?;
        let rows = statement.query_map([&workspace_id], |row| {
            let total: f64 = row.get(4)?;
            let paid: f64 = row.get(7)?;
            Ok(SaleSummary {
                id: row.get(0)?,
                number: row.get(1)?,
                customer_name: row.get(2)?,
                status: row.get(3)?,
                total,
                total_cost: row.get(5)?,
                total_profit: row.get(6)?,
                paid,
                balance: (total - paid).max(0.0),
                date_ms: row.get(8)?,
            })
        }).map_err(|error| error.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())?
    };

    let purchases = {
        let mut statement = connection.prepare(
            "SELECT p.id, p.purchase_number, s.name, p.status, p.total,
                    COALESCE(pay.paid, 0), p.purchase_date_ms
             FROM local_purchases p
             LEFT JOIN local_suppliers s
                ON s.id = p.supplier_id AND s.workspace_id = p.workspace_id
             LEFT JOIN (
                SELECT entity_id, SUM(amount) AS paid
                FROM local_payments
                WHERE workspace_id = ?1 AND entity_type = 'PURCHASE'
                GROUP BY entity_id
             ) pay ON pay.entity_id = p.id
             WHERE p.workspace_id = ?1
             ORDER BY p.purchase_date_ms DESC LIMIT 500"
        ).map_err(|error| error.to_string())?;
        let rows = statement.query_map([&workspace_id], |row| {
            let total: f64 = row.get(4)?;
            let paid: f64 = row.get(5)?;
            Ok(PurchaseSummary {
                id: row.get(0)?,
                number: row.get(1)?,
                supplier_name: row.get(2)?,
                status: row.get(3)?,
                total,
                paid,
                balance: (total - paid).max(0.0),
                date_ms: row.get(6)?,
            })
        }).map_err(|error| error.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())?
    };

    let repairs = {
        let mut statement = connection.prepare(
            "SELECT r.id, r.repair_number, c.name, r.device_brand, r.device_model,
                    r.problem_reported, r.status, r.repair_price, r.parts_cost, r.profit,
                    COALESCE(pay.paid, 0), r.created_at_ms
             FROM local_repairs r
             LEFT JOIN local_customers c
                ON c.id = r.customer_id AND c.workspace_id = r.workspace_id
             LEFT JOIN (
                SELECT entity_id, SUM(amount) AS paid
                FROM local_payments
                WHERE workspace_id = ?1 AND entity_type = 'REPAIR'
                GROUP BY entity_id
             ) pay ON pay.entity_id = r.id
             WHERE r.workspace_id = ?1
             ORDER BY r.created_at_ms DESC LIMIT 500"
        ).map_err(|error| error.to_string())?;
        let rows = statement.query_map([&workspace_id], |row| {
            let repair_price: f64 = row.get(7)?;
            let paid: f64 = row.get(10)?;
            Ok(RepairSummary {
                id: row.get(0)?,
                number: row.get(1)?,
                customer_name: row.get(2)?,
                device_brand: row.get(3)?,
                device_model: row.get(4)?,
                problem_reported: row.get(5)?,
                status: row.get(6)?,
                repair_price,
                parts_cost: row.get(8)?,
                profit: row.get(9)?,
                paid,
                balance: (repair_price - paid).max(0.0),
                date_ms: row.get(11)?,
            })
        }).map_err(|error| error.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())?
    };

    Ok(TransactionSnapshot { sales, purchases, repairs })
}

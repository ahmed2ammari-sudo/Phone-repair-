mod auth;
mod catalog;
mod database;
mod transactions;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(auth::LocalAuthState::default())
        .setup(|app| {
            database::initialize(&app.handle()).map_err(std::io::Error::other)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            database::database_status,
            database::cache_replace_collection,
            database::cache_read_collection,
            database::create_database_backup,
            database::list_database_backups,
            database::restore_latest_database_backup,
            auth::auth_status,
            auth::create_first_admin,
            auth::login_local,
            auth::logout_local,
            catalog::list_catalog,
            catalog::create_reference,
            catalog::create_product,
            catalog::archive_product,
            catalog::list_active_suppliers,
            catalog::list_contacts,
            catalog::create_contact,
            catalog::archive_contact,
            transactions::confirm_sale,
            transactions::cancel_sale,
            transactions::confirm_purchase,
            transactions::cancel_purchase,
            transactions::create_repair,
            transactions::consume_repair_part,
            transactions::update_repair_status,
            transactions::create_expense,
            transactions::add_payment,
            transactions::list_finance,
            transactions::list_transactions
        ])
        .run(tauri::generate_context!())
        .expect("error while running DEVICIO");
}

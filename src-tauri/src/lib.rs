mod auth;
mod database;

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
            auth::auth_status,
            auth::create_first_admin,
            auth::login_local,
            auth::logout_local
        ])
        .run(tauri::generate_context!())
        .expect("error while running DEVICIO");
}

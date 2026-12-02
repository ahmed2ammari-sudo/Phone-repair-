use argon2::{
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use rand_core::{OsRng, RngCore};
use rusqlite::OptionalExtension;
use serde::Serialize;
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::{AppHandle, State};

use crate::database;

#[derive(Default)]
pub struct LocalAuthState {
    sessions: Mutex<HashMap<String, SessionUser>>,
}

#[derive(Clone)]
pub(crate) struct SessionUser {
    pub(crate) user_id: String,
    pub(crate) workspace_id: String,
    username: String,
    display_name: String,
    role: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthStatus {
    setup_required: bool,
    active_users: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalSession {
    token: String,
    user_id: String,
    workspace_id: String,
    username: String,
    display_name: String,
    role: String,
}

fn now_ms() -> Result<i64, String> {
    Ok(std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_millis() as i64)
}

fn create_session(
    state: &LocalAuthState,
    user: SessionUser,
) -> Result<LocalSession, String> {
    let mut random = [0_u8; 32];
    OsRng.fill_bytes(&mut random);
    let token = random.iter().map(|byte| format!("{byte:02x}")).collect::<String>();

    state.sessions.lock()
        .map_err(|_| "Authentication state is unavailable".to_string())?
        .insert(token.clone(), user.clone());

    Ok(LocalSession {
        token,
        user_id: user.user_id,
        workspace_id: user.workspace_id,
        username: user.username,
        display_name: user.display_name,
        role: user.role,
    })
}

pub(crate) fn require_user(
    state: &State<'_, LocalAuthState>,
    token: &str,
    requested_user_id: &str,
) -> Result<(), String> {
    let sessions = state.sessions.lock()
        .map_err(|_| "Authentication state is unavailable".to_string())?;
    let session = sessions.get(token)
        .ok_or_else(|| "A valid local login is required".to_string())?;
    if session.user_id != requested_user_id {
        return Err("The active session does not own the requested data".to_string());
    }
    Ok(())
}

pub(crate) fn require_workspace(
    state: &State<'_, LocalAuthState>,
    token: &str,
) -> Result<String, String> {
    let sessions = state.sessions.lock()
        .map_err(|_| "Authentication state is unavailable".to_string())?;
    let session = sessions.get(token)
        .ok_or_else(|| "A valid local login is required".to_string())?;
    Ok(session.workspace_id.clone())
}

pub(crate) fn require_identity(
    state: &State<'_, LocalAuthState>,
    token: &str,
) -> Result<(String, String), String> {
    let sessions = state.sessions.lock()
        .map_err(|_| "Authentication state is unavailable".to_string())?;
    let session = sessions.get(token)
        .ok_or_else(|| "A valid local login is required".to_string())?;
    Ok((session.user_id.clone(), session.workspace_id.clone()))
}

#[tauri::command]
pub fn auth_status(app: AppHandle) -> Result<AuthStatus, String> {
    let path = database::database_path(&app)?;
    let connection = database::open_database(&path)?;
    let active_users: i64 = connection.query_row(
        "SELECT COUNT(*) FROM local_users WHERE is_active = 1",
        [],
        |row| row.get(0),
    ).map_err(|error| error.to_string())?;

    Ok(AuthStatus {
        setup_required: active_users == 0,
        active_users,
    })
}

#[tauri::command]
pub fn create_first_admin(
    app: AppHandle,
    state: State<'_, LocalAuthState>,
    username: String,
    display_name: String,
    password: String,
) -> Result<LocalSession, String> {
    let username = username.trim().to_lowercase();
    let display_name = display_name.trim();

    if username.len() < 3 || username.len() > 32
        || !username.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return Err("Username must be 3–32 characters using letters, numbers, _ or -".into());
    }
    if display_name.is_empty() || display_name.chars().count() > 80 {
        return Err("Display name must contain 1–80 characters".into());
    }
    if password.chars().count() < 12 || password.len() > 128 {
        return Err("Password must contain at least 12 characters and no more than 128 bytes".into());
    }

    let salt = SaltString::generate(&mut OsRng);
    let password_hash = Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map_err(|error| format!("Could not secure the password: {error}"))?
        .to_string();

    let path = database::database_path(&app)?;
    let mut connection = database::open_database(&path)?;
    let tx = connection.transaction().map_err(|error| error.to_string())?;

    let count: i64 = tx.query_row(
        "SELECT COUNT(*) FROM local_users",
        [],
        |row| row.get(0),
    ).map_err(|error| error.to_string())?;

    if count != 0 {
        return Err("Initial administrator setup has already been completed".into());
    }

    let timestamp = now_ms()?;
    let mut random_id = [0_u8; 16];
    OsRng.fill_bytes(&mut random_id);
    let user_id = random_id.iter().map(|byte| format!("{byte:02x}")).collect::<String>();

    tx.execute(
        "INSERT INTO workspaces (id, name, created_at_ms) VALUES (?1, ?2, ?3)",
        rusqlite::params![user_id, display_name, timestamp],
    ).map_err(|error| error.to_string())?;

    tx.execute(
        "INSERT INTO local_users
         (id, username, display_name, password_hash, role, is_active, created_at_ms, updated_at_ms, workspace_id)
         VALUES (?1, ?2, ?3, ?4, 'admin', 1, ?5, ?5, ?1)",
        rusqlite::params![user_id, username, display_name, password_hash, timestamp],
    ).map_err(|error| {
        if error.to_string().contains("UNIQUE") {
            "That username is already in use".to_string()
        } else {
            error.to_string()
        }
    })?;
    tx.commit().map_err(|error| error.to_string())?;

    create_session(&state, SessionUser {
        user_id: user_id.clone(),
        workspace_id: user_id,
        username,
        display_name: display_name.to_string(),
        role: "admin".to_string(),
    })
}

#[tauri::command]
pub fn login_local(
    app: AppHandle,
    state: State<'_, LocalAuthState>,
    username: String,
    password: String,
) -> Result<LocalSession, String> {
    let path = database::database_path(&app)?;
    let connection = database::open_database(&path)?;
    let user = connection.query_row(
        "SELECT id, workspace_id, username, display_name, password_hash, role
         FROM local_users WHERE username = ?1 AND is_active = 1",
        [username.trim()],
        |row| Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, String>(2)?,
            row.get::<_, String>(3)?,
            row.get::<_, String>(4)?,
            row.get::<_, String>(5)?,
        )),
    ).optional().map_err(|error| error.to_string())?;

    let Some((user_id, workspace_id, username, display_name, stored_hash, role)) = user else {
        return Err("Invalid username or password".into());
    };

    let parsed_hash = PasswordHash::new(&stored_hash)
        .map_err(|_| "The stored password record is invalid".to_string())?;
    if Argon2::default().verify_password(password.as_bytes(), &parsed_hash).is_err() {
        return Err("Invalid username or password".into());
    }

    create_session(&state, SessionUser {
        user_id,
        workspace_id,
        username,
        display_name,
        role,
    })
}

#[tauri::command]
pub fn logout_local(
    state: State<'_, LocalAuthState>,
    token: String,
) -> Result<(), String> {
    state.sessions.lock()
        .map_err(|_| "Authentication state is unavailable".to_string())?
        .remove(&token);
    Ok(())
}


#[cfg(test)]
mod tests {
    use super::*;
    use argon2::password_hash::{PasswordHasher, PasswordVerifier, SaltString};
    use rand_core::OsRng;

    #[test]
    fn password_hash_verifies_correct_password_only() {
        let password = "A-strong-local-password-2026!";
        let salt = SaltString::generate(&mut OsRng);
        let hash = Argon2::default()
            .hash_password(password.as_bytes(), &salt)
            .expect("hash password")
            .to_string();
        let parsed = PasswordHash::new(&hash).expect("parse password hash");

        assert!(Argon2::default().verify_password(password.as_bytes(), &parsed).is_ok());
        assert!(Argon2::default().verify_password(b"wrong-password", &parsed).is_err());
        assert!(!hash.contains(password), "stored value must be a hash, not plaintext");
    }

    #[test]
    fn session_token_is_random_and_not_empty() {
        let state = LocalAuthState::default();
        let user = SessionUser {
            user_id: "local-user-1".to_string(),
            workspace_id: "workspace-1".to_string(),
            username: "admin".to_string(),
            display_name: "Local Admin".to_string(),
            role: "admin".to_string(),
        };
        let session = create_session(&state, user).expect("create session");
        assert_eq!(session.token.len(), 64);
        assert!(state.sessions.lock().expect("lock sessions").contains_key(&session.token));
    }
}

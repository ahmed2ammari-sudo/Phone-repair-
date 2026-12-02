# DEVICIO Tauri 2 bootstrap

This branch now contains a minimal Tauri 2 desktop shell around the existing Vite/React application.

## Commands

- `npm install`
- `npm run desktop:dev`
- `npm run desktop:build`

## Current scope

- Tauri 2 Rust application shell.
- DEVICIO product identity and Windows NSIS bundle target.
- Existing React/Vite production build is used as the desktop frontend.
- A localhost-only Vite command is used by Tauri development mode.
- Only the core default capability is granted to the main window.

## Deliberately not included yet

- SQLite plugin or database schema.
- Filesystem, shell, updater, or arbitrary IPC permissions.
- Firebase offline synchronization.
- Authentication/session redesign.
- OTP server bundling.
- Custom application icon and code signing.

These are intentionally deferred until the shell is verified. Do not treat this bootstrap as an offline-ready or production installer.

## Local Windows prerequisites

Install the Tauri 2 prerequisites (Microsoft C++ Build Tools with MSVC, Rust stable/MSVC target, and WebView2 runtime). Then run the commands above from the repository root.

See the official Tauri prerequisites and configuration documentation:
- https://v2.tauri.app/start/prerequisites/
- https://v2.tauri.app/reference/config/

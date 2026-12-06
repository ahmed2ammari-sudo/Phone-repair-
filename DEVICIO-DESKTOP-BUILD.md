# DEVICIO Desktop — Windows Offline Build

DEVICIO Desktop is a separate Windows application built with Tauri 2 and a local SQLite database. The web application and its Firebase deployment remain on `main`; desktop work belongs on `devicio-desktop`.

## Requirements

- Windows 10/11
- Node.js 22 and npm
- Rust stable with the `x86_64-pc-windows-msvc` target
- Microsoft C++ Build Tools (MSVC) and Windows SDK
- NSIS (normally installed/managed by the Tauri build tooling)

## Install dependencies

```powershell
npm install
```

## Validate and build

```powershell
npm run lint
cargo test --manifest-path src-tauri/Cargo.toml
npm run build:desktop
npm run verify:desktop-bundle
npm run desktop:build
```

The desktop Vite output is written to `dist-desktop`. The Tauri release executable is written to `src-tauri/target/release/devicio.exe`; the NSIS installer is written under `src-tauri/target/release/bundle/nsis/`.

## Offline behavior

The desktop target uses local authentication and SQLite. It must not import Firebase modules or call Firebase/cloud endpoints. The `verify:desktop-bundle` script checks the generated frontend bundle for known Firebase modules and cloud endpoint markers.

The installer is configured to bundle the WebView2 offline installer. A successful build still needs to be installed and smoke-tested on a clean Windows machine with networking disabled before it can be described as fully verified offline.

## Data safety

The application stores its database in the operating-system application data directory and provides local backup/restore commands. Keep backups outside the installation directory; reinstalling or updating the application should not be treated as a data backup.

## CI

The `DEVICIO desktop validation` GitHub Actions workflow runs on pushes and pull requests to `devicio-desktop`. It validates TypeScript, runs SQLite migration tests, checks the desktop bundle for Firebase/cloud markers, builds the Windows NSIS installer, and uploads the Windows executable and installer as a workflow artifact.

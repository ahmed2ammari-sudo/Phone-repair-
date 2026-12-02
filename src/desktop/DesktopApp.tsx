import { useEffect, useState, type FormEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';

interface DatabaseStatus {
  schema_version: number;
  cached_documents: number;
  pending_operations: number;
  unresolved_conflicts: number;
}
interface AuthStatus {
  setupRequired: boolean;
  activeUsers: number;
}
interface LocalSession {
  token: string;
  userId: string;
  username: string;
  displayName: string;
  role: string;
}

export default function DesktopApp() {
  const [status, setStatus] = useState<DatabaseStatus | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [session, setSession] = useState<LocalSession | null>(null);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const [database, auth] = await Promise.all([
      invoke<DatabaseStatus>('database_status'),
      invoke<AuthStatus>('auth_status'),
    ]);
    setStatus(database);
    setAuthStatus(auth);
  }

  useEffect(() => {
    let active = true;
    Promise.all([
      invoke<DatabaseStatus>('database_status'),
      invoke<AuthStatus>('auth_status'),
    ]).then(([database, auth]) => {
      if (!active) return;
      setStatus(database);
      setAuthStatus(auth);
    }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : String(reason));
    });
    return () => { active = false; };
  }, []);

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = authStatus?.setupRequired
        ? await invoke<LocalSession>('create_first_admin', { username, displayName, password })
        : await invoke<LocalSession>('login_local', { username, password });
      setSession(result);
      setPassword('');
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    if (!session) return;
    setBusy(true);
    try {
      await invoke('logout_local', { token: session.token });
      setSession(null);
      setPassword('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="desktop-shell">
      <header className="topbar">
        <div className="brand-mark">D</div>
        <div>
          <div className="brand-name">DEVICIO</div>
          <div className="brand-subtitle">DESKTOP · OFFLINE EDITION</div>
        </div>
        <span className="edition-pill">WINDOWS DESKTOP</span>
      </header>

      <section className="hero">
        <div className="eyebrow">LOCAL APPLICATION</div>
        <h1>Your workshop.<br /><span>Your data. Your device.</span></h1>
        <p className="hero-copy">
          A dedicated Windows edition with local accounts and SQLite storage.
          Your Web Edition remains a separate online product.
        </p>
      </section>

      <section className="status-card" aria-live="polite">
        <div className="card-heading">
          <div>
            <div className="card-kicker">LOCAL STORAGE</div>
            <h2>Database health</h2>
          </div>
          <span className={status ? 'state state-ok' : error ? 'state state-error' : 'state state-wait'}>
            {status ? 'CONNECTED' : error ? 'UNAVAILABLE' : 'CHECKING'}
          </span>
        </div>
        {status && (
          <div className="metrics">
            <div className="metric"><strong>{status.schema_version}</strong><span>Schema version</span></div>
            <div className="metric"><strong>{status.cached_documents}</strong><span>Cached records</span></div>
            <div className="metric"><strong>{authStatus?.activeUsers ?? '—'}</strong><span>Local accounts</span></div>
          </div>
        )}
      </section>

      {!session && authStatus && (
        <section className="auth-card">
          <div className="card-kicker">{authStatus.setupRequired ? 'FIRST-TIME SETUP' : 'LOCAL ACCOUNT'}</div>
          <h2>{authStatus.setupRequired ? 'Create the administrator account' : 'Sign in to DEVICIO'}</h2>
          <p className="auth-copy">
            {authStatus.setupRequired
              ? 'Create the first administrator. This account is stored only on this computer.'
              : 'Sign in using your local DEVICIO username and password.'}
          </p>
          <form onSubmit={handleAuth} className="auth-form">
            <label>Username
              <input required minLength={3} maxLength={32} autoComplete="username"
                value={username} onChange={event => setUsername(event.target.value)} />
            </label>
            {authStatus.setupRequired && (
              <label>Display name
                <input required maxLength={80} value={displayName}
                  onChange={event => setDisplayName(event.target.value)} />
              </label>
            )}
            <label>Password
              <input required minLength={authStatus.setupRequired ? 12 : 1}
                maxLength={128} type="password"
                autoComplete={authStatus.setupRequired ? 'new-password' : 'current-password'}
                value={password} onChange={event => setPassword(event.target.value)} />
            </label>
            {authStatus.setupRequired && <p className="password-hint">Use at least 12 characters for the administrator password.</p>}
            <button type="submit" disabled={busy}>{busy ? 'Please wait…' : authStatus.setupRequired ? 'Create administrator' : 'Sign in'}</button>
          </form>
        </section>
      )}

      {session && (
        <section className="auth-card signed-in">
          <div className="card-kicker">LOCAL SESSION ACTIVE</div>
          <h2>Welcome, {session.displayName}</h2>
          <p className="auth-copy">Signed in as <strong>{session.username}</strong> · {session.role}</p>
          <button type="button" className="secondary-button" onClick={handleLogout} disabled={busy}>Sign out</button>
        </section>
      )}

      {error && <p className="error-message global-error">{error}</p>}

      <section className="notice">
        <div className="notice-icon">i</div>
        <div>
          <h3>Desktop foundation — business modules are next</h3>
          <p>
            Local administrator setup and sign-in are being established first.
            Inventory, customers, repairs, purchases, sales, expenses, reports,
            and backup/restore still need their SQLite repositories and screens.
            The Web Edition and its Firebase services remain separate and unchanged.
          </p>
        </div>
      </section>

      <footer className="footer">
        <span>DEVICIO · LOCAL-FIRST ARCHITECTURE</span>
        <span>NO CLOUD AUTHENTICATION</span>
      </footer>
    </main>
  );
}

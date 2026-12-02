import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';

interface DatabaseStatus {
  schema_version: number;
  cached_documents: number;
  pending_operations: number;
  unresolved_conflicts: number;
}

export default function DesktopApp() {
  const [status, setStatus] = useState<DatabaseStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    invoke<DatabaseStatus>('database_status')
      .then(result => { if (active) setStatus(result); })
      .catch(reason => {
        if (active) setError(reason instanceof Error ? reason.message : String(reason));
      });
    return () => { active = false; };
  }, []);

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
        <div className="eyebrow">LOCAL APPLICATION FOUNDATION</div>
        <h1>Your workshop.<br /><span>Your data. Your device.</span></h1>
        <p className="hero-copy">
          DEVICIO Desktop is being separated from the online Web Edition.
          This build uses its own Tauri entry point and local SQLite database.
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
            <div className="metric"><strong>{status.pending_operations}</strong><span>Pending queue</span></div>
          </div>
        )}
        {error && <p className="error-message">Could not read the local database: {error}</p>}
        {!status && !error && <p className="muted-message">Checking the local SQLite database…</p>}
      </section>

      <section className="notice">
        <div className="notice-icon">i</div>
        <div>
          <h3>Foundation build — business modules are not migrated yet</h3>
          <p>
            Inventory, repairs, purchases, sales, authentication, and reports are not
            available in this isolated desktop shell yet. They will be connected to
            local repositories in staged, tested migrations. The Web Edition remains
            on its existing Firebase application and build.
          </p>
        </div>
      </section>

      <footer className="footer">
        <span>DEVICIO · LOCAL-FIRST ARCHITECTURE</span>
        <span>NO CLOUD CONNECTION REQUIRED FOR THIS SHELL</span>
      </footer>
    </main>
  );
}

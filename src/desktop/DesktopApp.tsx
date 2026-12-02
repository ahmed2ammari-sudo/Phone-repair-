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
  workspaceId: string;
  username: string;
  displayName: string;
  role: string;
}
interface ReferenceItem {
  id: string;
  referenceType: 'category' | 'brand' | 'quality' | 'technology';
  name: string;
  active: boolean;
}
interface ProductItem {
  productId: string;
  productName: string;
  productType: string;
  categoryId: string | null;
  categoryName: string | null;
  brandId: string | null;
  brandName: string | null;
  description: string;
  productActive: boolean;
  variantId: string;
  sku: string;
  qualityId: string | null;
  qualityName: string | null;
  technologyId: string | null;
  technologyName: string | null;
  purchasePrice: number;
  sellingPrice: number;
  averageCost: number;
  currentStock: number;
  minimumStock: number;
  variantActive: boolean;
}
interface CatalogSnapshot {
  references: ReferenceItem[];
  products: ProductItem[];
}
interface ContactItem {
  id: string;
  kind: 'customer' | 'supplier';
  name: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  active: boolean;
}
interface SaleSummary {
  id: string; number: string; customerName: string | null; status: string;
  total: number; totalCost: number; totalProfit: number; paid: number; balance: number; dateMs: number;
}
interface PurchaseSummary {
  id: string; number: string; supplierName: string | null; status: string;
  total: number; paid: number; balance: number; dateMs: number;
}
interface RepairSummary {
  id: string; number: string; customerName: string | null; deviceBrand: string; deviceModel: string;
  problemReported: string; status: string; repairPrice: number; partsCost: number;
  profit: number; paid: number; balance: number; dateMs: number;
}
interface TransactionSnapshot {
  sales: SaleSummary[]; purchases: PurchaseSummary[]; repairs: RepairSummary[];
}
interface ExpenseItem {
  id: string; category: string; description: string; amount: number; expenseDateMs: number; notes: string;
}
interface PaymentItem {
  id: string; entityType: string; entityId: string; amount: number;
  paymentMethod: string; notes: string; createdAtMs: number;
}
interface FinanceSnapshot {
  expenses: ExpenseItem[]; payments: PaymentItem[];
}

const emptyProduct = {
  name: '',
  productType: 'SPARE_PART',
  categoryId: '',
  brandId: '',
  description: '',
  sku: '',
  qualityId: '',
  technologyId: '',
  purchasePrice: '0',
  sellingPrice: '0',
  averageCost: '0',
  currentStock: '0',
  minimumStock: '0',
};

export default function DesktopApp() {
  const [status, setStatus] = useState<DatabaseStatus | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [session, setSession] = useState<LocalSession | null>(null);
  const [catalog, setCatalog] = useState<CatalogSnapshot>({ references: [], products: [] });
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [transactions, setTransactions] = useState<TransactionSnapshot>({ sales: [], purchases: [], repairs: [] });
  const [finance, setFinance] = useState<FinanceSnapshot>({ expenses: [], payments: [] });
  const [saleForm, setSaleForm] = useState({ variantId: '', customerId: '', quantity: '1', unitPrice: '0', notes: '' });
  const [purchaseForm, setPurchaseForm] = useState({ variantId: '', supplierId: '', quantity: '1', unitCost: '0', referenceNumber: '', notes: '' });
  const [repairForm, setRepairForm] = useState({ customerId: '', deviceBrand: '', deviceModel: '', problemReported: '', repairPrice: '0', imei: '', serialNumber: '', deviceCondition: '', accessoriesReceived: '', notes: '' });
  const [repairPartForm, setRepairPartForm] = useState({ repairId: '', variantId: '', quantity: '1' });
  const [expenseForm, setExpenseForm] = useState({ category: '', description: '', amount: '', expenseDate: new Date().toISOString().slice(0, 10), notes: '' });
  const [paymentForm, setPaymentForm] = useState({ entityType: 'SALE', entityId: '', amount: '', paymentMethod: 'CASH', notes: '' });
  const [contactKind, setContactKind] = useState<'customer' | 'supplier'>('customer');
  const [contactForm, setContactForm] = useState({ name: '', phone: '', email: '', address: '', notes: '' });
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [referenceType, setReferenceType] = useState<ReferenceItem['referenceType']>('category');
  const [referenceName, setReferenceName] = useState('');
  const [product, setProduct] = useState(emptyProduct);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(false);

  async function refresh() {
    const [database, auth] = await Promise.all([
      invoke<DatabaseStatus>('database_status'),
      invoke<AuthStatus>('auth_status'),
    ]);
    setStatus(database);
    setAuthStatus(auth);
  }

  async function refreshCatalog(token: string) {
    setCatalogLoading(true);
    try {
      const [result, customers, suppliers, transactionResult, financeResult] = await Promise.all([
        invoke<CatalogSnapshot>('list_catalog', { token }),
        invoke<ContactItem[]>('list_contacts', { token, kind: 'customer' }),
        invoke<ContactItem[]>('list_contacts', { token, kind: 'supplier' }),
        invoke<TransactionSnapshot>('list_transactions', { token }),
        invoke<FinanceSnapshot>('list_finance', { token }),
      ]);
      setCatalog(result);
      setContacts([...customers, ...suppliers]);
      setTransactions(transactionResult);
      setFinance(financeResult);
    } finally {
      setCatalogLoading(false);
    }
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

  useEffect(() => {
    if (!session) {
      setCatalog({ references: [], products: [] });
      setContacts([]);
      setTransactions({ sales: [], purchases: [], repairs: [] });
      setFinance({ expenses: [], payments: [] });
      return;
    }
    let active = true;
    Promise.all([
      invoke<CatalogSnapshot>('list_catalog', { token: session.token }),
      invoke<ContactItem[]>('list_contacts', { token: session.token, kind: 'customer' }),
      invoke<ContactItem[]>('list_contacts', { token: session.token, kind: 'supplier' }),
      invoke<TransactionSnapshot>('list_transactions', { token: session.token }),
      invoke<FinanceSnapshot>('list_finance', { token: session.token }),
    ]).then(([result, customers, suppliers, transactionResult, financeResult]) => {
      if (!active) return;
      setCatalog(result);
      setContacts([...customers, ...suppliers]);
      setTransactions(transactionResult);
      setFinance(financeResult);
    }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : String(reason)); });
    return () => { active = false; };
  }, [session?.token]);

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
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
      setNotice('You have signed out.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateReference(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await invoke('create_reference', {
        token: session.token,
        referenceType,
        name: referenceName,
      });
      setReferenceName('');
      await refreshCatalog(session.token);
      setNotice('Reference saved locally.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await invoke('create_product', {
        token: session.token,
        input: {
          name: product.name,
          productType: product.productType,
          categoryId: product.categoryId || null,
          brandId: product.brandId || null,
          description: product.description,
          sku: product.sku,
          qualityId: product.qualityId || null,
          technologyId: product.technologyId || null,
          purchasePrice: Number(product.purchasePrice),
          sellingPrice: Number(product.sellingPrice),
          averageCost: Number(product.averageCost),
          currentStock: Number(product.currentStock),
          minimumStock: Number(product.minimumStock),
        },
      });
      setProduct(emptyProduct);
      await refreshCatalog(session.token);
      await refresh();
      setNotice('Product and opening stock saved in one local database transaction.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await invoke('create_contact', {
        token: session.token,
        kind: contactKind,
        input: contactForm,
      });
      setContactForm({ name: '', phone: '', email: '', address: '', notes: '' });
      await refreshCatalog(session.token);
      setNotice(`${contactKind === 'customer' ? 'Customer' : 'Supplier'} saved locally.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function handleArchiveContact(contact: ContactItem) {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      await invoke('archive_contact', { token: session.token, kind: contact.kind, contactId: contact.id });
      await refreshCatalog(session.token);
      setNotice(`${contact.kind === 'customer' ? 'Customer' : 'Supplier'} archived.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateSale(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const result = await invoke<{ number: string; total: number }>('confirm_sale', {
        token: session.token,
        input: {
          customerId: saleForm.customerId || null,
          notes: saleForm.notes,
          items: [{ variantId: saleForm.variantId, quantity: Number(saleForm.quantity), unitPrice: Number(saleForm.unitPrice) }],
        },
      });
      await refreshCatalog(session.token);
      setNotice(`Sale ${result.number} confirmed locally. Total: ${result.total.toFixed(2)}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally { setBusy(false); }
  }

  async function handleCancelSale(saleId: string) {
    if (!session || !window.confirm('Cancel this sale and restore its stock?')) return;
    setBusy(true); setError(null);
    try {
      await invoke('cancel_sale', { token: session.token, saleId, reason: 'Cancelled by workshop operator' });
      await refreshCatalog(session.token);
      setNotice('Sale cancelled and stock restored.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }

  async function handleCreatePurchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const result = await invoke<{ number: string; total: number }>('confirm_purchase', {
        token: session.token,
        input: {
          supplierId: purchaseForm.supplierId || null,
          referenceNumber: purchaseForm.referenceNumber,
          notes: purchaseForm.notes,
          items: [{ variantId: purchaseForm.variantId, quantity: Number(purchaseForm.quantity), unitCost: Number(purchaseForm.unitCost) }],
        },
      });
      await refreshCatalog(session.token);
      setNotice(`Purchase ${result.number} recorded. Total: ${result.total.toFixed(2)}`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }

  async function handleCancelPurchase(purchaseId: string) {
    if (!session || !window.confirm('Cancel this purchase? It can only be reversed if enough stock remains.')) return;
    setBusy(true); setError(null);
    try {
      await invoke('cancel_purchase', { token: session.token, purchaseId, reason: 'Cancelled by workshop operator' });
      await refreshCatalog(session.token);
      setNotice('Purchase cancelled and stock adjusted.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }

  async function handleCreateRepair(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const result = await invoke<{ number: string }>('create_repair', {
        token: session.token,
        input: {
          customerId: repairForm.customerId || null,
          deviceBrand: repairForm.deviceBrand,
          deviceModel: repairForm.deviceModel,
          problemReported: repairForm.problemReported,
          repairPrice: Number(repairForm.repairPrice),
          imei: repairForm.imei,
          serialNumber: repairForm.serialNumber,
          deviceCondition: repairForm.deviceCondition,
          accessoriesReceived: repairForm.accessoriesReceived,
          notes: repairForm.notes,
        },
      });
      await refreshCatalog(session.token);
      setNotice(`Repair ${result.number} opened locally.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }

  async function handleConsumeRepairPart(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      await invoke('consume_repair_part', {
        token: session.token,
        repairId: repairPartForm.repairId,
        input: { variantId: repairPartForm.variantId, quantity: Number(repairPartForm.quantity) },
      });
      await refreshCatalog(session.token);
      setNotice('Repair part consumed and stock updated.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }

  async function handleRepairStatus(repairId: string, statusValue: string) {
    if (!session) return;
    setBusy(true); setError(null);
    try {
      await invoke('update_repair_status', { token: session.token, repairId, status: statusValue });
      await refreshCatalog(session.token);
      setNotice(`Repair status updated to ${statusValue}.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }

  async function handleCreateExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      await invoke('create_expense', {
        token: session.token,
        input: {
          category: expenseForm.category,
          description: expenseForm.description,
          amount: Number(expenseForm.amount),
          expenseDateMs: new Date(expenseForm.expenseDate).getTime(),
          notes: expenseForm.notes,
        },
      });
      await refreshCatalog(session.token);
      setNotice('Expense saved locally.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }

  async function handleAddPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      await invoke('add_payment', {
        token: session.token,
        input: {
          entityType: paymentForm.entityType,
          entityId: paymentForm.entityId,
          amount: Number(paymentForm.amount),
          paymentMethod: paymentForm.paymentMethod,
          notes: paymentForm.notes,
        },
      });
      await refreshCatalog(session.token);
      setNotice('Payment recorded locally.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }

  async function handleArchive(productId: string) {
    if (!session || !window.confirm('Archive this product and its variants? Historical stock records will be preserved.')) return;
    setBusy(true);
    setError(null);
    try {
      await invoke('archive_product', { token: session.token, productId });
      await refreshCatalog(session.token);
      setNotice('Product archived. Historical records were preserved.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  const referencesOf = (type: ReferenceItem['referenceType']) =>
    catalog.references.filter(item => item.referenceType === type && item.active);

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
            <div className="metric"><strong>{catalog.products.length}</strong><span>Product variants</span></div>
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
        <>
          <section className="auth-card signed-in">
            <div className="session-heading">
              <div>
                <div className="card-kicker">LOCAL SESSION ACTIVE</div>
                <h2>Welcome, {session.displayName}</h2>
                <p className="auth-copy">Signed in as <strong>{session.username}</strong> · {session.role}</p>
              </div>
              <button type="button" className="secondary-button" onClick={handleLogout} disabled={busy}>Sign out</button>
            </div>
          </section>

          <section className="workspace-section">
            <div className="section-heading">
              <div>
                <div className="card-kicker">INVENTORY FOUNDATION</div>
                <h2>Catalog and references</h2>
              </div>
              <button type="button" className="secondary-button" onClick={() => refreshCatalog(session.token)} disabled={busy || catalogLoading}>
                {catalogLoading ? 'Refreshing…' : 'Refresh'}
              </button>
            </div>

            <div className="catalog-grid">
              <form className="panel-form" onSubmit={handleCreateReference}>
                <h3>Add a reference</h3>
                <label>Reference type
                  <select value={referenceType} onChange={event => setReferenceType(event.target.value as ReferenceItem['referenceType'])}>
                    <option value="category">Category</option>
                    <option value="brand">Brand</option>
                    <option value="quality">Quality grade</option>
                    <option value="technology">Technology</option>
                  </select>
                </label>
                <label>Name
                  <input required maxLength={120} value={referenceName} onChange={event => setReferenceName(event.target.value)} placeholder="e.g. Screens, Samsung, OEM…" />
                </label>
                <button type="submit" disabled={busy}>Save reference locally</button>
                <div className="reference-summary">
                  {(['category', 'brand', 'quality', 'technology'] as const).map(type => (
                    <div key={type}><span>{type}</span><strong>{referencesOf(type).length}</strong></div>
                  ))}
                </div>
              </form>

              <form className="panel-form product-form" onSubmit={handleCreateProduct}>
                <h3>Add a product and variant</h3>
                <div className="form-grid">
                  <label>Product name
                    <input required maxLength={120} value={product.name} onChange={event => setProduct({...product, name: event.target.value})} />
                  </label>
                  <label>Type
                    <select value={product.productType} onChange={event => setProduct({...product, productType: event.target.value})}>
                      <option value="SPARE_PART">Spare part</option>
                      <option value="ACCESSORY">Accessory</option>
                    </select>
                  </label>
                  <label>SKU
                    <input required maxLength={64} value={product.sku} onChange={event => setProduct({...product, sku: event.target.value})} />
                  </label>
                  <label>Category
                    <select value={product.categoryId} onChange={event => setProduct({...product, categoryId: event.target.value})}>
                      <option value="">None</option>
                      {referencesOf('category').map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                  </label>
                  <label>Brand
                    <select value={product.brandId} onChange={event => setProduct({...product, brandId: event.target.value})}>
                      <option value="">None</option>
                      {referencesOf('brand').map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                  </label>
                  <label>Quality
                    <select value={product.qualityId} onChange={event => setProduct({...product, qualityId: event.target.value})}>
                      <option value="">None</option>
                      {referencesOf('quality').map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                  </label>
                  <label>Technology
                    <select value={product.technologyId} onChange={event => setProduct({...product, technologyId: event.target.value})}>
                      <option value="">None</option>
                      {referencesOf('technology').map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                  </label>
                  <label>Purchase price
                    <input type="number" min="0" step="0.01" required value={product.purchasePrice} onChange={event => setProduct({...product, purchasePrice: event.target.value})} />
                  </label>
                  <label>Selling price
                    <input type="number" min="0" step="0.01" required value={product.sellingPrice} onChange={event => setProduct({...product, sellingPrice: event.target.value})} />
                  </label>
                  <label>Average cost
                    <input type="number" min="0" step="0.01" required value={product.averageCost} onChange={event => setProduct({...product, averageCost: event.target.value})} />
                  </label>
                  <label>Opening stock
                    <input type="number" min="0" step="0.01" required value={product.currentStock} onChange={event => setProduct({...product, currentStock: event.target.value})} />
                  </label>
                  <label>Minimum stock
                    <input type="number" min="0" step="0.01" required value={product.minimumStock} onChange={event => setProduct({...product, minimumStock: event.target.value})} />
                  </label>
                </div>
                <label>Description
                  <textarea rows={2} value={product.description} onChange={event => setProduct({...product, description: event.target.value})} />
                </label>
                <button type="submit" disabled={busy}>Create product and variant</button>
              </form>
            </div>
          </section>

          <section className="workspace-section">
            <div className="section-heading">
              <div>
                <div className="card-kicker">CUSTOMER AND SUPPLIER REGISTER</div>
                <h2>Contacts</h2>
              </div>
              <span className="count-pill">{contacts.filter(item => item.active).length} active</span>
            </div>
            <div className="catalog-grid contacts-grid">
              <form className="panel-form" onSubmit={handleCreateContact}>
                <h3>Add a contact</h3>
                <label>Contact type
                  <select value={contactKind} onChange={event => setContactKind(event.target.value as 'customer' | 'supplier')}>
                    <option value="customer">Customer</option>
                    <option value="supplier">Supplier</option>
                  </select>
                </label>
                <label>Name
                  <input required maxLength={120} value={contactForm.name} onChange={event => setContactForm({...contactForm, name: event.target.value})} />
                </label>
                <label>Phone
                  <input maxLength={40} value={contactForm.phone} onChange={event => setContactForm({...contactForm, phone: event.target.value})} />
                </label>
                <label>Email
                  <input type="email" maxLength={254} value={contactForm.email} onChange={event => setContactForm({...contactForm, email: event.target.value})} />
                </label>
                <label>Address
                  <input maxLength={500} value={contactForm.address} onChange={event => setContactForm({...contactForm, address: event.target.value})} />
                </label>
                <label>Notes
                  <textarea rows={2} maxLength={2000} value={contactForm.notes} onChange={event => setContactForm({...contactForm, notes: event.target.value})} />
                </label>
                <button type="submit" disabled={busy}>Save contact locally</button>
              </form>
              <div className="table-wrap">
                <table className="product-table">
                  <thead><tr><th>Name</th><th>Type</th><th>Phone</th><th>Email</th><th>Status</th><th></th></tr></thead>
                  <tbody>
                    {contacts.map(contact => (
                      <tr key={contact.id}>
                        <td><strong>{contact.name}</strong><small>{contact.address || contact.notes || '—'}</small></td>
                        <td>{contact.kind}</td>
                        <td>{contact.phone || '—'}</td>
                        <td>{contact.email || '—'}</td>
                        <td><span className={contact.active ? 'table-state active' : 'table-state'}>{contact.active ? 'Active' : 'Archived'}</span></td>
                        <td>{contact.active && <button className="archive-button" type="button" disabled={busy} onClick={() => handleArchiveContact(contact)}>Archive</button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {contacts.length === 0 && <div className="empty-state">No customers or suppliers have been added yet.</div>}
              </div>
            </div>
          </section>

          <section className="workspace-section">
            <div className="section-heading">
              <div>
                <div className="card-kicker">LOCAL SQLITE RECORDS</div>
                <h2>Products</h2>
              </div>
              <span className="count-pill">{catalog.products.length} variants</span>
            </div>
            {catalog.products.length === 0 ? (
              <div className="empty-state">No products yet. Add references, then create your first product above.</div>
            ) : (
              <div className="table-wrap">
                <table className="product-table">
                  <thead><tr><th>Product / SKU</th><th>Category</th><th>Stock</th><th>Selling price</th><th>Status</th><th></th></tr></thead>
                  <tbody>
                    {catalog.products.map(item => (
                      <tr key={item.variantId}>
                        <td><strong>{item.productName}</strong><small>{item.sku} · {item.brandName || 'No brand'}</small></td>
                        <td>{item.categoryName || '—'}</td>
                        <td>{item.currentStock} <small>min {item.minimumStock}</small></td>
                        <td>{item.sellingPrice.toFixed(2)}</td>
                        <td><span className={item.productActive && item.variantActive ? 'table-state active' : 'table-state'}>{item.productActive && item.variantActive ? 'Active' : 'Archived'}</span></td>
                        <td>{item.productActive && <button className="archive-button" type="button" disabled={busy} onClick={() => handleArchive(item.productId)}>Archive</button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {error && <p className="error-message global-error">{error}</p>}
      {notice && <p className="success-message">{notice}</p>}

      <section className="notice">
        <div className="notice-icon">i</div>
        <div>
          <h3>Offline migration in progress</h3>
          <p>
            Local authentication, references, products, variants, opening stock,
            archiving and audit records now use SQLite. Sales, purchases, repairs,
            customers, supplier workflows, expenses, reports and backup/restore
            still need their dedicated local repositories and screens.
            The Web Edition and Firebase services remain separate.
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

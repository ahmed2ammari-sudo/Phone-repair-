import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './lib/firebase';
import { useAuthStore } from './store/authStore';
import { useInventoryStore } from './store/inventoryStore';
import './i18n/config';

import AppLayout from './components/layout/AppLayout';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import Products from './pages/inventory/Products';
import StockMovements from './pages/inventory/StockMovements';
import Sales from './pages/sales/Sales';
import NewSale from './pages/sales/NewSale';
import Purchases from './pages/purchases/Purchases';
import NewPurchase from './pages/purchases/NewPurchase';
import Repairs from './pages/repairs/Repairs';
import NewRepair from './pages/repairs/NewRepair';
import RepairDetails from './pages/repairs/RepairDetails';
import Reports from './pages/Reports';
import Settings from './pages/Settings';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuthStore();
  const initInventory = useInventoryStore(state => state.initialize);
  
  useEffect(() => {
    if (user) {
      initInventory();
    }
  }, [user, initInventory]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
      </div>
    );
  }
  
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  
  return <>{children}</>;
}

export default function App() {
  const { setUser, setLoading } = useAuthStore();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setUser(user);
      setLoading(false);
    });
    return () => unsubscribe();
  }, [setUser, setLoading]);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        
        <Route path="/" element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
          <Route index element={<Dashboard />} />
          <Route path="products" element={<Products />} />
          <Route path="stock-movements" element={<StockMovements />} />
          <Route path="repairs">
            <Route index element={<Repairs />} />
            <Route path="new" element={<NewRepair />} />
            <Route path=":id" element={<RepairDetails />} />
          </Route>
          <Route path="sales">
            <Route index element={<Sales />} />
            <Route path="new" element={<NewSale />} />
          </Route>
          <Route path="purchases">
            <Route index element={<Purchases />} />
            <Route path="new" element={<NewPurchase />} />
          </Route>
          <Route path="reports" element={<Reports />} />
          <Route path="settings" element={<Settings />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

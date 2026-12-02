import { useEffect, type ReactNode } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './lib/firebase';
import { useAuthStore } from './store/authStore';
import { useInventoryStore } from './store/inventoryStore';
import { getUserProfile, createUserProfile, type UserProfile } from './services/userService';
import { isDesktopRuntime, persistDesktopCollection, readDesktopCollection } from './services/desktopCacheService';
import './i18n/config';

import AppLayout from './components/layout/AppLayout';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import Onboarding from './pages/Onboarding';
import VerifyEmail from './pages/VerifyEmail';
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

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, profile, loading, profileError } = useAuthStore();
  const location = useLocation();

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
  
  if (!user.emailVerified) {
    return <Navigate to="/verify-email" replace />;
  }

  if (profileError || !profile) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50">
        <div className="max-w-md text-center">
          <h1 className="text-lg font-semibold text-slate-900">Unable to verify your account profile</h1>
          <p className="mt-2 text-sm text-slate-600">Connect to the internet and try again. Access remains restricted until your profile is verified.</p>
        </div>
      </div>
    );
  }

  if (!profile.onboardingCompleted) {
    return <Navigate to="/onboarding" replace />;
  }

  return <>{children}</>;
}

export default function App() {
  const { setUser, setProfile, setLoading, setProfileError } = useAuthStore();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setUser(user);
      setProfileError(false);
      
      if (user) {
        useInventoryStore.getState().initialize(user.uid);
        
        try {
          let userProfile = await getUserProfile(user.uid);
          
          if (!userProfile) {
            // Create default profile for new users
            await createUserProfile(user.uid, {
              email: user.email,
              onboardingCompleted: false,
            });
            userProfile = await getUserProfile(user.uid);
          }
          
          if (!userProfile) {
            throw new Error('The user profile could not be created or verified.');
          }
          setProfile(userProfile);
          setProfileError(false);
          if (isDesktopRuntime()) {
            void persistDesktopCollection(user.uid, 'users', [{ id: user.uid, ...userProfile, uid: user.uid }])
              .catch(cacheError => console.warn('Could not save verified profile locally:', cacheError));
          }
        } catch (error: any) {
          console.warn("Notice loading profile (using session profile):", error?.message || error);
          // A failed profile read is not proof that onboarding is complete.
          // Keep the profile unresolved and surface the error rather than bypassing onboarding.
          let restoredFromLocalCache = false;
          if (isDesktopRuntime()) {
            try {
              const cachedProfiles = await readDesktopCollection(user.uid, 'users');
              const cachedProfile = cachedProfiles.find(item => item.documentId === user.uid);
              const candidate = cachedProfile?.payload as unknown as UserProfile | undefined;
              if (candidate?.uid === user.uid && typeof candidate.onboardingCompleted === 'boolean') {
                setProfile(candidate);
                setProfileError(false);
                restoredFromLocalCache = true;
                console.warn('Using the previously verified local account profile while offline.');
              }
            } catch (cacheError) {
              console.warn('Could not restore the local account profile:', cacheError);
            }
          }
          if (!restoredFromLocalCache) {
            setProfile(null);
            setProfileError(true);
            console.error('Unable to load the user profile; access remains restricted until it can be verified.', error);
          }
        }
      } else {
        useInventoryStore.getState().clear();
        setProfile(null);
        setProfileError(false);
      }
      
      setLoading(false);
    });

    return () => unsubscribe();
  }, [setUser, setProfile, setLoading, setProfileError]);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        
        {/* Onboarding and Verification routes are protected but separate from AppLayout */}
        <Route path="/verify-email" element={
          <RequireAuth>
            <VerifyEmail />
          </RequireAuth>
        } />
        
        <Route path="/onboarding" element={
          <RequireAuth>
            <RequireVerifiedEmail>
              <Onboarding />
            </RequireVerifiedEmail>
          </RequireAuth>
        } />
        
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

// Helpers for the special routes
function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuthStore();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RequireVerifiedEmail({ children }: { children: ReactNode }) {
  const { user, loading } = useAuthStore();
  if (loading) return null;
  if (user && !user.emailVerified) return <Navigate to="/verify-email" replace />;
  return <>{children}</>;
}

import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { 
  LayoutDashboard, 
  Wrench, 
  Package, 
  ShoppingCart, 
  FileText, 
  Settings,
  LogOut,
  Smartphone,
  Activity
} from 'lucide-react';
import { auth } from '../../lib/firebase';
import { cn } from '../../lib/utils';

export default function Sidebar() {
  const { t } = useTranslation();

  const handleLogout = () => {
    auth.signOut();
  };

  const navItems = [
    { to: '/', icon: LayoutDashboard, label: t('nav.dashboard') },
    { to: '/repairs', icon: Wrench, label: t('nav.repairs') },
    { to: '/products', icon: Package, label: t('nav.products') },
    { to: '/stock-movements', icon: Activity, label: t('nav.stockMovements') },
    { to: '/sales', icon: ShoppingCart, label: t('nav.sales') },
    { to: '/purchases', icon: ShoppingCart, label: t('nav.purchases') },
    { to: '/reports', icon: FileText, label: t('nav.reports') },
    { to: '/settings', icon: Settings, label: t('nav.settings') },
  ];

  return (
    <div className="w-64 bg-white border-r border-slate-200 flex flex-col h-full shadow-sm">
      <div className="h-16 flex items-center px-6 border-b border-slate-100">
        <Smartphone className="w-6 h-6 text-indigo-600 mr-2" />
        <span className="font-bold text-lg text-slate-800">{t('app.title')}</span>
      </div>
      
      <div className="flex-1 overflow-y-auto py-4">
        <nav className="space-y-1 px-3">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  "flex items-center px-3 py-2 text-sm font-medium rounded-md transition-colors",
                  isActive 
                    ? "bg-indigo-50 text-indigo-700" 
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                )
              }
            >
              <item.icon className="w-5 h-5 mr-3 flex-shrink-0" />
              {item.label}
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="p-4 border-t border-slate-100">
        <button
          onClick={handleLogout}
          className="flex items-center w-full px-3 py-2 text-sm font-medium text-slate-600 rounded-md hover:bg-slate-50 hover:text-slate-900 transition-colors"
        >
          <LogOut className="w-5 h-5 mr-3" />
          Déconnexion
        </button>
      </div>
    </div>
  );
}

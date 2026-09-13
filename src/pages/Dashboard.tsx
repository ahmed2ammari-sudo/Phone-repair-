import { useEffect, useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { collection, query, getDocs, where } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { useInventoryStore } from '../store/inventoryStore';
import { formatCurrency, cn } from '../lib/utils';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend
} from 'recharts';

interface RepairStat {
  id: string;
  repairPrice: number;
  profit: number;
  status: string;
  createdAt: any;
}

interface SaleStat {
  id: string;
  total: number;
  totalProfit: number;
  status: string;
  createdAt: any;
}

const COLORS = ['#4f46e5', '#06b6d4', '#f59e0b', '#10b981', '#64748b'];

export default function Dashboard() {
  const { t } = useTranslation();
  const getEnrichedVariants = useInventoryStore(state => state.getEnrichedVariants);
  const variants = getEnrichedVariants();
  
  const [repairs, setRepairs] = useState<RepairStat[]>([]);
  const [sales, setSales] = useState<SaleStat[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadStats() {
      const uid = auth.currentUser?.uid;
      if (!uid) {
        setLoading(false);
        return;
      }

      try {
        const [repairsSnap, salesSnap] = await Promise.all([
          getDocs(query(collection(db, 'repairs'), where('userId', '==', uid))),
          getDocs(query(collection(db, 'sales'), where('userId', '==', uid)))
        ]);

        setRepairs(repairsSnap.docs.map(d => ({ id: d.id, ...d.data() } as RepairStat)));
        setSales(salesSnap.docs.map(d => ({ id: d.id, ...d.data() } as SaleStat)));
      } catch (err) {
        console.error("Dashboard stats failed", err);
      } finally {
        setLoading(false);
      }
    }
    loadStats();
  }, []);

  const stats = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const firstDayOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

    const repairsToday = repairs.filter(r => r.createdAt?.toDate() >= today);
    const salesToday = sales.filter(s => s.createdAt?.toDate() >= today && s.status === 'CONFIRMED');
    const salesThisMonth = sales.filter(s => s.createdAt?.toDate() >= firstDayOfMonth && s.status === 'CONFIRMED');

    const openRepairs = repairs.filter(r => !['COMPLETED', 'DELIVERED'].includes(r.status));
    const completedRepairs = repairs.filter(r => r.status === 'COMPLETED' || r.status === 'DELIVERED');

    const repairRevenue = repairs.filter(r => r.status === 'COMPLETED' || r.status === 'DELIVERED').reduce((sum, r) => sum + (r.repairPrice || 0), 0);
    const productSalesRevenue = sales.filter(s => s.status === 'CONFIRMED').reduce((sum, s) => sum + (s.total || 0), 0);
    const totalProfit = repairs.reduce((sum, r) => sum + (r.profit || 0), 0) + sales.filter(s => s.status === 'CONFIRMED').reduce((sum, s) => sum + (s.totalProfit || 0), 0);
    
    const stockValue = variants.reduce((sum, v) => sum + (v.currentStock * v.averageCost), 0);
    const lowStock = variants.filter(v => v.currentStock > 0 && v.currentStock <= v.minimumStock).length;
    const outOfStock = variants.filter(v => v.currentStock === 0).length;

    // Charts Data
    const statusCounts = repairs.reduce((acc, r) => {
      acc[r.status] = (acc[r.status] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const repairsByStatus = Object.entries(statusCounts).map(([status, count]) => ({
      name: status,
      value: count
    }));

    return {
      repairsToday: repairsToday.length,
      openRepairs: openRepairs.length,
      completedRepairs: completedRepairs.length,
      salesTodayCount: salesToday.length,
      salesTodayRev: salesToday.reduce((sum, s) => sum + s.total, 0),
      salesThisMonthRev: salesThisMonth.reduce((sum, s) => sum + s.total, 0),
      repairRevenue,
      productSalesRevenue,
      totalProfit,
      stockValue,
      lowStock,
      outOfStock,
      repairsByStatus
    };
  }, [repairs, sales, variants]);

  if (loading) {
    return <div className="p-8 text-center text-slate-500">Chargement du tableau de bord...</div>;
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">{t('nav.dashboard')}</h1>
      
      {/* Top KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <h3 className="text-sm font-medium text-slate-500">Réparations aujourd'hui</h3>
          <p className="text-3xl font-bold text-slate-900 mt-2">{stats.repairsToday}</p>
        </div>
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <h3 className="text-sm font-medium text-slate-500">Ventes aujourd'hui</h3>
          <p className="text-3xl font-bold text-slate-900 mt-2">{formatCurrency(stats.salesTodayRev)}</p>
        </div>
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <h3 className="text-sm font-medium text-slate-500">Marge Totale (Générée)</h3>
          <p className="text-3xl font-bold text-emerald-600 mt-2">{formatCurrency(stats.totalProfit)}</p>
        </div>
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <h3 className="text-sm font-medium text-slate-500">Valeur du stock</h3>
          <p className="text-3xl font-bold text-indigo-600 mt-2">{formatCurrency(stats.stockValue)}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Stock Status */}
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <h3 className="font-bold text-slate-900 mb-6">Alerte Stock</h3>
          <div className="space-y-4">
            <div className="flex justify-between items-center p-4 bg-amber-50 rounded-lg border border-amber-100">
              <span className="font-medium text-amber-800">Stock Faible</span>
              <span className="text-2xl font-bold text-amber-600">{stats.lowStock}</span>
            </div>
            <div className="flex justify-between items-center p-4 bg-rose-50 rounded-lg border border-rose-100">
              <span className="font-medium text-rose-800">En Rupture</span>
              <span className="text-2xl font-bold text-rose-600">{stats.outOfStock}</span>
            </div>
            <div className="flex justify-between items-center p-4 bg-slate-50 rounded-lg border border-slate-100">
              <span className="font-medium text-slate-700">Total Références</span>
              <span className="text-xl font-bold text-slate-600">{variants.length}</span>
            </div>
          </div>
        </div>

        {/* Chart: Repair Status */}
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm lg:col-span-2">
          <h3 className="font-bold text-slate-900 mb-6">Répartition des réparations</h3>
          {stats.repairsByStatus.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={stats.repairsByStatus}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={80}
                    paddingAngle={5}
                    dataKey="value"
                  >
                    {stats.repairsByStatus.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value: number) => [value, 'Réparations']} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center text-slate-400">
              Aucune donnée de réparation
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

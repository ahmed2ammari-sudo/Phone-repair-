import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { collection, query, orderBy, getDocs, where, Timestamp } from 'firebase/firestore';
import { db, auth } from '../../lib/firebase';
import { formatCurrency } from '../../lib/utils';

interface Sale {
  id: string;
  saleNumber: string;
  saleDate: Timestamp;
  status: 'DRAFT' | 'CONFIRMED' | 'CANCELLED';
  subtotal: number;
  total: number;
  totalProfit: number;
  notes?: string;
  createdAt: Timestamp;
}

export default function Sales() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadSales() {
      try {
        const userId = auth.currentUser?.uid;
        if (!userId) return;
        const q = query(collection(db, 'sales'), where('userId', '==', userId), orderBy('createdAt', 'desc'));
        const snap = await getDocs(q);
        setSales(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Sale)));
      } catch (error) {
        console.error("Failed to load sales", error);
      } finally {
        setLoading(false);
      }
    }
    
    loadSales();
  }, []);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'CONFIRMED': return <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">Confirmé</span>;
      case 'CANCELLED': return <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200">Annulé</span>;
      default: return <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">Brouillon</span>;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-slate-900">{t('nav.sales')}</h1>
        <button 
          onClick={() => navigate('/sales/new')}
          className="bg-indigo-600 text-white px-4 py-2 rounded-md hover:bg-indigo-700 transition-colors"
        >
          Nouvelle Vente
        </button>
      </div>
      
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-slate-500">
            {t('common.loading')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-medium text-slate-500">Numéro</th>
                  <th className="px-6 py-3 font-medium text-slate-500">Date</th>
                  <th className="px-6 py-3 font-medium text-slate-500">Statut</th>
                  <th className="px-6 py-3 font-medium text-slate-500 text-right">Marge (Profit)</th>
                  <th className="px-6 py-3 font-medium text-slate-500 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {sales.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-slate-500">
                      Aucune vente trouvée.
                    </td>
                  </tr>
                ) : (
                  sales.map((sale) => (
                    <tr key={sale.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-4 font-medium text-slate-900">
                        {sale.saleNumber}
                      </td>
                      <td className="px-6 py-4 text-slate-600 whitespace-nowrap">
                        {sale.createdAt?.toDate().toLocaleDateString('fr-DZ')}
                      </td>
                      <td className="px-6 py-4">
                        {getStatusBadge(sale.status)}
                      </td>
                      <td className="px-6 py-4 text-right text-emerald-600 font-medium">
                        {formatCurrency(sale.totalProfit || 0)}
                      </td>
                      <td className="px-6 py-4 text-right font-medium text-slate-900">
                        {formatCurrency(sale.total)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

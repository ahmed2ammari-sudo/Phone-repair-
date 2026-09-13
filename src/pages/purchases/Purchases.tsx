import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { collection, query, orderBy, getDocs, where, Timestamp } from 'firebase/firestore';
import { db, auth } from '../../lib/firebase';
import { formatCurrency, cn } from '../../lib/utils';
import { useInventoryStore } from '../../store/inventoryStore';

interface Purchase {
  id: string;
  purchaseNumber: string;
  supplierId: string;
  referenceNumber: string;
  purchaseDate: Timestamp;
  status: 'DRAFT' | 'CONFIRMED' | 'CANCELLED';
  subtotal: number;
  total: number;
  notes?: string;
  createdAt: Timestamp;
}

export default function Purchases() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [loading, setLoading] = useState(true);
  const suppliers = useInventoryStore(state => state.suppliers);

  useEffect(() => {
    async function loadPurchases() {
      try {
        const userId = auth.currentUser?.uid;
        if (!userId) return;
        const q = query(collection(db, 'purchases'), where('userId', '==', userId), orderBy('createdAt', 'desc'));
        const snap = await getDocs(q);
        setPurchases(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Purchase)));
      } catch (error) {
        console.error("Failed to load purchases", error);
      } finally {
        setLoading(false);
      }
    }
    
    loadPurchases();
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
        <h1 className="text-2xl font-bold text-slate-900">{t('nav.purchases')}</h1>
        <button 
          onClick={() => navigate('/purchases/new')}
          className="bg-indigo-600 text-white px-4 py-2 rounded-md hover:bg-indigo-700 transition-colors"
        >
          Nouvel Achat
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
                  <th className="px-6 py-3 font-medium text-slate-500">Fournisseur</th>
                  <th className="px-6 py-3 font-medium text-slate-500">Statut</th>
                  <th className="px-6 py-3 font-medium text-slate-500 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {purchases.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-slate-500">
                      Aucun achat trouvé.
                    </td>
                  </tr>
                ) : (
                  purchases.map((purchase) => {
                    const supplier = suppliers.find(s => s.id === purchase.supplierId);
                    return (
                      <tr key={purchase.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-6 py-4 font-medium text-slate-900">
                          {purchase.purchaseNumber}
                        </td>
                        <td className="px-6 py-4 text-slate-600 whitespace-nowrap">
                          {purchase.createdAt?.toDate().toLocaleDateString('fr-DZ')}
                        </td>
                        <td className="px-6 py-4 text-slate-700">
                          {supplier?.name || 'Inconnu'}
                          <div className="text-xs text-slate-500">{purchase.referenceNumber}</div>
                        </td>
                        <td className="px-6 py-4">
                          {getStatusBadge(purchase.status)}
                        </td>
                        <td className="px-6 py-4 text-right font-medium text-slate-900">
                          {formatCurrency(purchase.total)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

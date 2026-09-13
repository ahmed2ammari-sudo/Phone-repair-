import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { collection, query, orderBy, getDocs, where, Timestamp } from 'firebase/firestore';
import { db, auth } from '../../lib/firebase';
import { useInventoryStore } from '../../store/inventoryStore';
import { formatCurrency, cn } from '../../lib/utils';
import { ArrowDownRight, ArrowUpRight, RotateCcw } from 'lucide-react';

interface Movement {
  id: string;
  variantId: string;
  movementType: 'PURCHASE' | 'SALE' | 'REPAIR_USAGE' | 'ADJUSTMENT_IN' | 'ADJUSTMENT_OUT' | 'REVERSAL';
  quantity: number;
  unitCost: number;
  referenceType: string;
  referenceId: string;
  reason: string;
  createdAt: Timestamp;
}

export default function StockMovements() {
  const { t } = useTranslation();
  const getEnrichedVariants = useInventoryStore(state => state.getEnrichedVariants);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(true);
  
  const variants = getEnrichedVariants(true);

  useEffect(() => {
    async function loadMovements() {
      try {
        const userId = auth.currentUser?.uid;
        if (!userId) return;
        const q = query(collection(db, 'stockMovements'), where('userId', '==', userId), orderBy('createdAt', 'desc'));
        const snap = await getDocs(q);
        setMovements(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Movement)));
      } catch (error) {
        console.error("Failed to load stock movements", error);
      } finally {
        setLoading(false);
      }
    }
    
    loadMovements();
  }, []);

  const getMovementIcon = (type: string) => {
    switch (type) {
      case 'PURCHASE':
      case 'ADJUSTMENT_IN':
      case 'REVERSAL':
        return <ArrowDownRight className="w-4 h-4 text-emerald-500" />;
      case 'SALE':
      case 'REPAIR_USAGE':
      case 'ADJUSTMENT_OUT':
        return <ArrowUpRight className="w-4 h-4 text-rose-500" />;
      default:
        return null;
    }
  };

  const getMovementLabel = (type: string) => {
    const labels: Record<string, string> = {
      'PURCHASE': 'Achat',
      'SALE': 'Vente',
      'REPAIR_USAGE': 'Réparation',
      'ADJUSTMENT_IN': 'Ajustement Entrant',
      'ADJUSTMENT_OUT': 'Ajustement Sortant',
      'REVERSAL': 'Annulation'
    };
    return labels[type] || type;
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-slate-900">{t('nav.stockMovements')}</h1>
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
                  <th className="px-6 py-3 font-medium text-slate-500">Date</th>
                  <th className="px-6 py-3 font-medium text-slate-500">Produit / SKU</th>
                  <th className="px-6 py-3 font-medium text-slate-500">Type</th>
                  <th className="px-6 py-3 font-medium text-slate-500 text-right">Quantité</th>
                  <th className="px-6 py-3 font-medium text-slate-500 text-right">Coût Unitaire</th>
                  <th className="px-6 py-3 font-medium text-slate-500">Référence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {movements.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                      Aucun mouvement de stock.
                    </td>
                  </tr>
                ) : (
                  movements.map((mov) => {
                    const variant = variants.find(v => v.id === mov.variantId);
                    
                    return (
                      <tr key={mov.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-6 py-4 text-slate-600 whitespace-nowrap">
                          {mov.createdAt?.toDate().toLocaleString('fr-DZ')}
                        </td>
                        <td className="px-6 py-4">
                          <div className="font-medium text-slate-900 flex items-center gap-1.5">
                            {variant?.productName || 'Inconnu'}
                            {variant && variant.active === false && (
                              <span className="text-[10px] font-normal px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                                Archivé
                              </span>
                            )}
                          </div>
                          <div className="text-slate-500 text-xs uppercase">{variant?.sku || mov.variantId}</div>
                        </td>
                        <td className="px-6 py-4">
                          <span className={cn(
                            "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium",
                            mov.quantity > 0 ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-rose-50 text-rose-700 border border-rose-200"
                          )}>
                            {getMovementIcon(mov.movementType)}
                            {getMovementLabel(mov.movementType)}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right font-bold text-slate-900">
                          {mov.quantity > 0 ? `+${mov.quantity}` : mov.quantity}
                        </td>
                        <td className="px-6 py-4 text-right text-slate-600">
                          {formatCurrency(mov.unitCost)}
                        </td>
                        <td className="px-6 py-4 text-slate-500 text-xs max-w-xs truncate" title={mov.reason}>
                          {mov.reason}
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

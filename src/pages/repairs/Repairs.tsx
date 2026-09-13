import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { collection, query, orderBy, getDocs, where, Timestamp } from 'firebase/firestore';
import { db, auth } from '../../lib/firebase';
import { formatCurrency, cn } from '../../lib/utils';
import { Smartphone } from 'lucide-react';

interface Repair {
  id: string;
  repairNumber: string;
  deviceBrand: string;
  deviceModel: string;
  problemReported: string;
  repairPrice: number;
  status: 'NEW' | 'DIAGNOSIS' | 'WAITING_FOR_PART' | 'IN_REPAIR' | 'COMPLETED' | 'DELIVERED';
  createdAt: Timestamp;
}

export default function Repairs() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [repairs, setRepairs] = useState<Repair[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadRepairs() {
      try {
        const userId = auth.currentUser?.uid;
        if (!userId) return;
        const q = query(collection(db, 'repairs'), where('userId', '==', userId), orderBy('createdAt', 'desc'));
        const snap = await getDocs(q);
        setRepairs(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Repair)));
      } catch (error) {
        console.error("Failed to load repairs", error);
      } finally {
        setLoading(false);
      }
    }
    
    loadRepairs();
  }, []);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'NEW': return <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200">Nouveau</span>;
      case 'DIAGNOSIS': return <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-purple-50 text-purple-700 border border-purple-200">En Diagnostic</span>;
      case 'WAITING_FOR_PART': return <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">Attente Pièce</span>;
      case 'IN_REPAIR': return <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200">En Réparation</span>;
      case 'COMPLETED': return <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">Terminé</span>;
      case 'DELIVERED': return <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">Livré</span>;
      default: return <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">{status}</span>;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-slate-900">{t('nav.repairs')}</h1>
        <button 
          onClick={() => navigate('/repairs/new')}
          className="bg-indigo-600 text-white px-4 py-2 rounded-md hover:bg-indigo-700 transition-colors"
        >
          Nouvelle Réparation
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
                  <th className="px-6 py-3 font-medium text-slate-500">Appareil</th>
                  <th className="px-6 py-3 font-medium text-slate-500">Statut</th>
                  <th className="px-6 py-3 font-medium text-slate-500 text-right">Prix</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {repairs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-slate-500">
                      Aucune réparation trouvée.
                    </td>
                  </tr>
                ) : (
                  repairs.map((repair) => (
                    <tr 
                      key={repair.id} 
                      className="hover:bg-slate-50 transition-colors cursor-pointer"
                      onClick={() => navigate(`/repairs/${repair.id}`)}
                    >
                      <td className="px-6 py-4 font-medium text-slate-900">
                        {repair.repairNumber}
                      </td>
                      <td className="px-6 py-4 text-slate-600 whitespace-nowrap">
                        {repair.createdAt?.toDate().toLocaleDateString('fr-DZ')}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center">
                          <Smartphone className="w-4 h-4 text-slate-400 mr-2" />
                          <span className="font-medium text-slate-900">{repair.deviceBrand} {repair.deviceModel}</span>
                        </div>
                        <div className="text-xs text-slate-500 mt-1 truncate max-w-[200px]">{repair.problemReported}</div>
                      </td>
                      <td className="px-6 py-4">
                        {getStatusBadge(repair.status)}
                      </td>
                      <td className="px-6 py-4 text-right font-medium text-slate-900">
                        {formatCurrency(repair.repairPrice)}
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

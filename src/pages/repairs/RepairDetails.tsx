import { useEffect, useState, type FormEvent } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { doc, getDoc, updateDoc, serverTimestamp, collection, query, getDocs } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { consumeRepairPart } from '../../services/repairService';
import { useInventoryStore } from '../../store/inventoryStore';
import { formatCurrency, cn } from '../../lib/utils';
import { Smartphone, Package, AlertCircle, QrCode } from 'lucide-react';
import QrScannerModal from '../../components/common/QrScannerModal';

interface Repair {
  id: string;
  repairNumber: string;
  deviceBrand: string;
  deviceModel: string;
  imei?: string;
  serialNumber?: string;
  deviceCondition?: string;
  accessoriesReceived?: string;
  problemReported: string;
  diagnosis?: string;
  workPerformed?: string;
  notes?: string;
  repairPrice: number;
  partsCost: number;
  profit: number;
  status: 'NEW' | 'DIAGNOSIS' | 'WAITING_FOR_PART' | 'IN_REPAIR' | 'COMPLETED' | 'DELIVERED';
  createdAt: any;
}

interface RepairPart {
  id: string;
  variantId: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
}

const STATUSES = [
  { value: 'NEW', label: 'Nouveau' },
  { value: 'DIAGNOSIS', label: 'En Diagnostic' },
  { value: 'WAITING_FOR_PART', label: 'Attente Pièce' },
  { value: 'IN_REPAIR', label: 'En Réparation' },
  { value: 'COMPLETED', label: 'Terminé' },
  { value: 'DELIVERED', label: 'Livré' }
];

export default function RepairDetails() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const getVariantBySku = useInventoryStore(state => state.getVariantBySku);
  const resolveVariantFromQr = useInventoryStore(state => state.resolveVariantFromQr);
  const products = useInventoryStore(state => state.products);
  
  const [repair, setRepair] = useState<Repair | null>(null);
  const [parts, setParts] = useState<RepairPart[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Part consumption state
  const [skuSearch, setSkuSearch] = useState('');
  const [partQty, setPartQty] = useState(1);
  const [partError, setPartError] = useState('');
  const [consuming, setConsuming] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  // Edit status state
  const [updating, setUpdating] = useState(false);
  
  const loadData = async () => {
    if (!id) return;
    try {
      const docRef = doc(db, 'repairs', id);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        setRepair({ id: docSnap.id, ...docSnap.data() } as Repair);
      }
      
      const partsQuery = query(collection(db, `repairs/${id}/parts`));
      const partsSnap = await getDocs(partsQuery);
      setParts(partsSnap.docs.map(d => ({ id: d.id, ...d.data() } as RepairPart)));
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [id]);

  const handleUpdateStatus = async (newStatus: string) => {
    if (!id || !repair) return;
    setUpdating(true);
    try {
      await updateDoc(doc(db, 'repairs', id), {
        status: newStatus,
        updatedAt: serverTimestamp()
      });
      setRepair({ ...repair, status: newStatus as any });
    } catch (err) {
      console.error(err);
    } finally {
      setUpdating(false);
    }
  };

  const handleConsumePart = async (e: FormEvent) => {
    e.preventDefault();
    if (!id || !skuSearch.trim()) return;
    
    setPartError('');
    setConsuming(true);
    
    try {
      const variant = resolveVariantFromQr(skuSearch.trim()) || getVariantBySku(skuSearch.trim());
      if (!variant) throw new Error(`SKU ou QR code introuvable: ${skuSearch}`);
      if (variant.currentStock < partQty) throw new Error(`Stock insuffisant. Actuel: ${variant.currentStock}`);
      
      await consumeRepairPart(id, {
        variantId: variant.id,
        quantity: partQty
      });
      
      setSkuSearch('');
      setPartQty(1);
      await loadData(); // Reload to get updated costs and parts list
    } catch (err: any) {
      setPartError(err.message || 'Erreur lors de la consommation');
    } finally {
      setConsuming(false);
    }
  };

  const handleQrScan = (scannedText: string) => {
    const variant = resolveVariantFromQr(scannedText);
    if (variant) {
      setSkuSearch(variant.sku);
      setPartError('');
    } else {
      setSkuSearch(scannedText);
      setPartError(`QR non reconnu : ${scannedText}`);
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-slate-500">Chargement...</div>;
  }

  if (!repair) {
    return <div className="p-8 text-center text-red-500">Réparation introuvable.</div>;
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex justify-between items-center">
        <div className="flex items-center space-x-4">
          <h1 className="text-2xl font-bold text-slate-900">Réparation {repair.repairNumber}</h1>
          <span className={cn(
            "px-3 py-1 rounded-full text-sm font-medium border",
            repair.status === 'COMPLETED' ? "bg-emerald-50 text-emerald-700 border-emerald-200" :
            repair.status === 'DELIVERED' ? "bg-slate-100 text-slate-700 border-slate-200" :
            "bg-blue-50 text-blue-700 border-blue-200"
          )}>
            {STATUSES.find(s => s.value === repair.status)?.label || repair.status}
          </span>
        </div>
        <div className="flex items-center space-x-4 no-print">
          <button onClick={() => window.print()} className="bg-white border border-slate-300 text-slate-700 px-4 py-2 rounded-md hover:bg-slate-50 transition-colors">
            Imprimer
          </button>
          <button onClick={() => navigate('/repairs')} className="text-slate-500 hover:text-slate-700">
            Retour
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {/* Device Info */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
            <div className="flex items-center space-x-3 mb-4 pb-4 border-b border-slate-100">
              <Smartphone className="w-6 h-6 text-indigo-600" />
              <h2 className="text-lg font-bold text-slate-900">{repair.deviceBrand} {repair.deviceModel}</h2>
            </div>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="block text-slate-500 mb-1">Problème signalé</span>
                <span className="font-medium text-slate-900">{repair.problemReported}</span>
              </div>
              <div>
                <span className="block text-slate-500 mb-1">État de l'appareil</span>
                <span className="text-slate-900">{repair.deviceCondition || '-'}</span>
              </div>
              <div>
                <span className="block text-slate-500 mb-1">Accessoires reçus</span>
                <span className="text-slate-900">{repair.accessoriesReceived || '-'}</span>
              </div>
              <div>
                <span className="block text-slate-500 mb-1">IMEI / S/N</span>
                <span className="text-slate-900">{repair.imei || '-'} / {repair.serialNumber || '-'}</span>
              </div>
            </div>
          </div>

          {/* Parts Consumption */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-6 border-b border-slate-200 bg-slate-50 no-print">
              <div className="flex items-center space-x-2 mb-4">
                <Package className="w-5 h-5 text-indigo-600" />
                <h3 className="font-bold text-slate-900">Pièces de rechange</h3>
              </div>
              
              <form onSubmit={handleConsumePart} className="flex gap-2 items-start">
                <div className="flex-1">
                  <input
                    type="text"
                    placeholder="Scanner le SKU pour consommer (ex: SCR-A52-ORI)"
                    value={skuSearch}
                    onChange={(e) => setSkuSearch(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md focus:ring-2 focus:ring-indigo-500 uppercase"
                    disabled={consuming || repair.status === 'DELIVERED'}
                  />
                  {partError && <p className="text-red-500 text-xs mt-1">{partError}</p>}
                </div>
                <input
                  type="number"
                  min="1"
                  value={partQty}
                  onChange={(e) => setPartQty(parseInt(e.target.value) || 1)}
                  className="w-20 px-3 py-2 border border-slate-300 rounded-md focus:ring-2 focus:ring-indigo-500"
                  disabled={consuming || repair.status === 'DELIVERED'}
                />
                <button
                  type="submit"
                  disabled={consuming || repair.status === 'DELIVERED' || !skuSearch.trim()}
                  className="bg-indigo-600 text-white px-4 py-2 rounded-md hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap font-medium shadow-xs"
                >
                  {consuming ? '...' : 'Consommer'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsScannerOpen(true)}
                  disabled={consuming || repair.status === 'DELIVERED'}
                  className="bg-white border border-slate-300 text-slate-700 hover:text-indigo-600 hover:bg-slate-50 px-3 py-2 rounded-md flex items-center gap-1.5 font-medium shadow-xs shrink-0 transition-colors disabled:opacity-50"
                  title="Scanner le QR Code de la pièce"
                >
                  <QrCode className="w-4 h-4 text-indigo-600" />
                  <span className="hidden sm:inline">Scanner</span>
                </button>
              </form>
              <p className="text-xs text-slate-500 mt-2 flex items-center">
                <AlertCircle className="w-3 h-3 mr-1" />
                La consommation est définitive et déduit le stock immédiatement.
              </p>
            </div>
            
            <table className="w-full text-left text-sm">
              <thead className="bg-white border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-medium text-slate-500">Pièce</th>
                  <th className="px-6 py-3 font-medium text-slate-500">Qté</th>
                  <th className="px-6 py-3 font-medium text-slate-500 text-right">Coût U.</th>
                  <th className="px-6 py-3 font-medium text-slate-500 text-right">Total Coût</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {parts.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-8 text-center text-slate-500">
                      Aucune pièce utilisée pour l'instant.
                    </td>
                  </tr>
                ) : (
                  parts.map((p) => {
                    const variant = useInventoryStore.getState().variants.find(v => v.id === p.variantId);
                    const product = products.find(prod => prod.id === variant?.productId);
                    return (
                      <tr key={p.id}>
                        <td className="px-6 py-4">
                          <div className="font-medium text-slate-900">{product?.name || 'Inconnu'}</div>
                          <div className="text-xs text-slate-500 uppercase">{variant?.sku || p.variantId}</div>
                        </td>
                        <td className="px-6 py-4 font-medium">{p.quantity}</td>
                        <td className="px-6 py-4 text-right text-slate-600">{formatCurrency(p.unitCost)}</td>
                        <td className="px-6 py-4 text-right font-medium text-slate-900">{formatCurrency(p.totalCost)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-1 space-y-6 no-print">
          {/* Status Updates */}
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900 mb-3 uppercase tracking-wider">État d'avancement</h3>
            <div className="space-y-2">
              {STATUSES.map(status => (
                <button
                  key={status.value}
                  onClick={() => handleUpdateStatus(status.value)}
                  disabled={updating || repair.status === status.value}
                  className={cn(
                    "w-full text-left px-4 py-2 rounded-md text-sm transition-colors",
                    repair.status === status.value 
                      ? "bg-indigo-50 border border-indigo-200 text-indigo-700 font-medium" 
                      : "hover:bg-slate-50 text-slate-600 border border-transparent"
                  )}
                >
                  {status.label}
                </button>
              ))}
            </div>
          </div>

          {/* Financials */}
          <div className="bg-slate-900 p-6 rounded-xl text-white shadow-sm">
            <h3 className="text-sm font-medium text-slate-400 mb-4 uppercase tracking-wider">Bilan Financier</h3>
            
            <div className="space-y-3 mb-6">
              <div className="flex justify-between text-sm">
                <span className="text-slate-300">Prix convenu (Client)</span>
                <span className="font-medium">{formatCurrency(repair.repairPrice)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-slate-300">Coût des pièces (Interne)</span>
                <span className="font-medium text-rose-300">-{formatCurrency(repair.partsCost || 0)}</span>
              </div>
            </div>
            
            <div className="flex justify-between items-center pt-4 border-t border-slate-700">
              <span className="font-bold">Marge Nette</span>
              <span className={cn(
                "text-xl font-bold",
                (repair.profit || 0) >= 0 ? "text-emerald-400" : "text-rose-400"
              )}>
                {formatCurrency(repair.profit || 0)}
              </span>
            </div>
          </div>
        </div>
      </div>

      <QrScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onScan={handleQrScan}
        title="Scanner une pièce détachée"
        description="Positionnez le QR code de la pièce pour la consommer dans cette réparation"
      />
    </div>
  );
}

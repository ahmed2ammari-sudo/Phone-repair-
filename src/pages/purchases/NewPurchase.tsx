import { useState, useEffect, useRef, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useInventoryStore } from '../../store/inventoryStore';
import { confirmPurchase } from '../../services/purchaseService';
import { formatCurrency } from '../../lib/utils';
import { Search, Plus, Trash2, QrCode, CheckCircle } from 'lucide-react';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db, auth } from '../../lib/firebase';
import QrScannerModal from '../../components/common/QrScannerModal';
import { ProductVariant } from '../../types';

interface CartItem {
  variantId: string;
  sku: string;
  name: string;
  quantity: number;
  unitCost: number;
}

export default function NewPurchase() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const getVariantBySku = useInventoryStore(state => state.getVariantBySku);
  const resolveVariantFromQr = useInventoryStore(state => state.resolveVariantFromQr);
  const getEnrichedVariants = useInventoryStore(state => state.getEnrichedVariants);
  const products = useInventoryStore(state => state.products);
  const suppliers = useInventoryStore(state => state.suppliers);
  
  const [supplierInput, setSupplierInput] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [skuSearch, setSkuSearch] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successNotice, setSuccessNotice] = useState('');
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  
  const suggestionsRef = useRef<HTMLDivElement>(null);
  
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (suggestionsRef.current && !suggestionsRef.current.contains(event.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const allVariants = getEnrichedVariants();
  const searchLower = skuSearch.trim().toLowerCase();
  
  const filteredSuggestions = searchLower 
    ? allVariants.filter(v => 
        v.sku.toLowerCase().includes(searchLower) ||
        (v.productName && v.productName.toLowerCase().includes(searchLower))
      ).slice(0, 10)
    : [];

  const handleSelectSuggestion = (sku: string) => {
    setSkuSearch(sku);
    setShowSuggestions(false);
  };

  const addVariantToPurchaseCart = (variant: ProductVariant): boolean => {
    const product = products.find(p => p.id === variant.productId);
    const defaultUnitCost = (typeof variant.purchasePrice === 'number' && variant.purchasePrice > 0)
      ? variant.purchasePrice
      : (variant.averageCost || 0);
    
    const existingIndex = cart.findIndex(item => item.variantId === variant.id);
    if (existingIndex >= 0) {
      const newCart = [...cart];
      newCart[existingIndex].quantity += 1;
      setCart(newCart);
      setError('');
      return true;
    } else {
      setCart(prev => [...prev, {
        variantId: variant.id,
        sku: variant.sku,
        name: product?.name || 'Produit inconnu',
        quantity: 1,
        unitCost: defaultUnitCost,
      }]);
      setError('');
      return true;
    }
  };

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    if (!skuSearch.trim()) return;

    const variant = resolveVariantFromQr(skuSearch.trim()) || getVariantBySku(skuSearch.trim());
    if (!variant) {
      setError(`SKU ou QR code introuvable: ${skuSearch}`);
      return;
    }

    addVariantToPurchaseCart(variant);
    setSkuSearch('');
  };

  const handleQrScan = (scannedText: string) => {
    const variant = resolveVariantFromQr(scannedText);
    if (!variant) {
      setError(`QR Code non reconnu ou pièce introuvable : ${scannedText}`);
      return;
    }

    const success = addVariantToPurchaseCart(variant);
    if (success) {
      setSuccessNotice(`Ajouté à l'achat : ${variant.productName || variant.sku}`);
      setTimeout(() => setSuccessNotice(''), 3500);
    }
  };

  const updateQuantity = (index: number, newQty: number) => {
    const newCart = [...cart];
    newCart[index].quantity = newQty > 0 ? newQty : 1;
    setCart(newCart);
  };

  const updateCost = (index: number, newCost: number) => {
    const newCart = [...cart];
    newCart[index].unitCost = newCost >= 0 ? newCost : 0;
    setCart(newCart);
  };

  const removeItem = (index: number) => {
    setCart(cart.filter((_, i) => i !== index));
  };

  const total = cart.reduce((sum, item) => sum + (item.quantity * item.unitCost), 0);

  const handleSubmit = async () => {
    if (cart.length === 0) return;
    if (!supplierInput.trim()) {
      setError('Veuillez spécifier un fournisseur');
      return;
    }
    
    setLoading(true);
    setError('');
    
    try {
      let finalSupplierId = '';
      const normalizedInput = supplierInput.trim().toLowerCase();
      const existingSupplier = suppliers.find(s => s.name.toLowerCase() === normalizedInput);
      
      if (existingSupplier) {
        finalSupplierId = existingSupplier.id;
      } else {
        const newSupplierRef = await addDoc(collection(db, 'suppliers'), {
          userId: auth.currentUser?.uid,
          name: supplierInput.trim(),
          active: true,
          createdAt: serverTimestamp()
        });
        finalSupplierId = newSupplierRef.id;
      }

      await confirmPurchase({
        supplierId: finalSupplierId,
        referenceNumber,
        subtotal: total,
        total,
      }, cart.map(item => ({
        variantId: item.variantId,
        quantity: item.quantity,
        unitCost: item.unitCost,
        totalCost: item.quantity * item.unitCost
      })));
      
      navigate('/purchases');
    } catch (err: any) {
      setError(err.message || 'Erreur lors de l\'achat');
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-slate-900">Nouvel Achat</h1>
        <button onClick={() => navigate('/purchases')} className="text-slate-500 hover:text-slate-700">
          Retour
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Informations Fournisseur</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Fournisseur</label>
                <input
                  type="text"
                  list="suppliers-list"
                  value={supplierInput}
                  onChange={(e) => setSupplierInput(e.target.value)}
                  placeholder="Sélectionner ou taper un nouveau..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-md focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
                  autoComplete="off"
                />
                <datalist id="suppliers-list">
                  {suppliers.map(s => (
                    <option key={s.id} value={s.name} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">N° de Référence / Facture</label>
                <input
                  type="text"
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md focus:ring-2 focus:ring-indigo-500 outline-none"
                  placeholder="FAC-2026-09"
                />
              </div>
            </div>
          </div>

          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
            <form onSubmit={handleSearch} className="flex gap-2">
              <div className="relative flex-1" ref={suggestionsRef}>
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
                <input
                  type="text"
                  placeholder="Scanner ou taper le SKU..."
                  value={skuSearch}
                  onChange={(e) => {
                    setSkuSearch(e.target.value);
                    setShowSuggestions(true);
                  }}
                  onFocus={() => setShowSuggestions(true)}
                  className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-md focus:ring-2 focus:ring-indigo-500 focus:outline-none uppercase"
                  autoComplete="off"
                />
                
                {showSuggestions && skuSearch.trim() !== '' && (
                  <div className="absolute z-10 w-full mt-1 bg-white border border-slate-200 rounded-md shadow-lg max-h-60 overflow-y-auto">
                    {filteredSuggestions.length > 0 ? (
                      filteredSuggestions.map((variant) => (
                        <div
                          key={variant.id}
                          className="px-4 py-2 hover:bg-slate-50 cursor-pointer border-b border-slate-50 last:border-0"
                          onClick={() => handleSelectSuggestion(variant.sku)}
                        >
                          <div className="font-medium text-slate-900">{variant.sku}</div>
                          <div className="text-xs text-slate-500 truncate">
                            {variant.productName} 
                            {variant.qualityName ? ` - ${variant.qualityName}` : ''}
                            {variant.technologyName ? ` - ${variant.technologyName}` : ''}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="px-4 py-3 text-sm text-slate-500 text-center">
                        Aucun produit trouvé pour "{skuSearch}"
                      </div>
                    )}
                  </div>
                )}
              </div>
              <button type="submit" className="bg-indigo-600 text-white px-4 py-2 rounded-md hover:bg-indigo-700 flex items-center font-medium shadow-xs">
                <Plus className="w-5 h-5 mr-1" /> Ajouter
              </button>
              <button
                type="button"
                onClick={() => setIsScannerOpen(true)}
                className="bg-white border border-slate-300 text-slate-700 hover:text-indigo-600 hover:bg-slate-50 px-4 py-2 rounded-md flex items-center gap-1.5 font-medium shadow-xs shrink-0 transition-colors"
                title="Scanner le QR Code de la pièce pour l'achat"
              >
                <QrCode className="w-4 h-4 text-indigo-600" />
                <span className="hidden sm:inline">Scanner QR</span>
              </button>
            </form>
            {error && <p className="text-red-500 text-sm mt-2">{error}</p>}
            {successNotice && (
              <div className="flex items-center gap-2 text-emerald-600 text-sm mt-2 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg">
                <CheckCircle className="w-4 h-4 shrink-0" />
                <span>{successNotice}</span>
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-medium text-slate-500">Produit</th>
                  <th className="px-6 py-3 font-medium text-slate-500">Quantité</th>
                  <th className="px-6 py-3 font-medium text-slate-500">Coût d'achat unitaire</th>
                  <th className="px-6 py-3 font-medium text-slate-500 text-right">Total</th>
                  <th className="px-6 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {cart.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-slate-500">
                      Aucun produit dans l'achat
                    </td>
                  </tr>
                ) : (
                  cart.map((item, index) => (
                    <tr key={index}>
                      <td className="px-6 py-4">
                        <div className="font-medium text-slate-900">{item.name}</div>
                        <div className="text-slate-500 text-xs">{item.sku}</div>
                      </td>
                      <td className="px-6 py-4">
                        <input
                          type="number"
                          min="1"
                          value={item.quantity}
                          onChange={(e) => updateQuantity(index, parseInt(e.target.value) || 1)}
                          className="w-20 px-2 py-1 border border-slate-300 rounded focus:ring-2 focus:ring-indigo-500 outline-none"
                        />
                      </td>
                      <td className="px-6 py-4">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={item.unitCost}
                          onChange={(e) => updateCost(index, parseFloat(e.target.value) || 0)}
                          className="w-24 px-2 py-1 border border-slate-300 rounded focus:ring-2 focus:ring-indigo-500 outline-none"
                        />
                      </td>
                      <td className="px-6 py-4 text-right font-medium">
                        {formatCurrency(item.quantity * item.unitCost)}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button onClick={() => removeItem(index)} className="text-red-500 hover:text-red-700">
                          <Trash2 className="w-5 h-5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-1">
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm sticky top-6">
            <h3 className="text-lg font-bold text-slate-900 mb-4">Résumé de l'Achat</h3>
            <div className="flex justify-between items-center mb-6 border-t border-slate-100 pt-4">
              <span className="text-lg font-bold text-slate-900">Total à payer</span>
              <span className="text-2xl font-bold text-indigo-600">{formatCurrency(total)}</span>
            </div>
            <button
              onClick={handleSubmit}
              disabled={cart.length === 0 || loading}
              className="w-full bg-indigo-600 text-white py-3 rounded-md font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors"
            >
              {loading ? 'Traitement...' : 'Confirmer l\'Achat'}
            </button>
            <p className="text-xs text-slate-500 mt-4 text-center">
              En confirmant cet achat, le stock sera mis à jour et le coût moyen unitaire pondéré sera recalculé.
            </p>
          </div>
        </div>
      </div>

      <QrScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onScan={handleQrScan}
        title="Scanner pour ajouter à l'achat"
        description="Pointez la caméra vers le QR code de la pièce"
        allowContinuous={true}
      />
    </div>
  );
}

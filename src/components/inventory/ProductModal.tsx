import { useState, useEffect, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { useInventoryStore } from '../../store/inventoryStore';
import { createProduct, updateProduct } from '../../services/productService';
import { Product, ProductVariant } from '../../types';
import { cn } from '../../lib/utils';

interface ProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  variantToEdit?: ProductVariant | null;
}

export default function ProductModal({ isOpen, onClose, variantToEdit }: ProductModalProps) {
  const { t } = useTranslation();
  const products = useInventoryStore((state) => state.products);
  const categories = useInventoryStore((state) => state.categories);
  const brands = useInventoryStore((state) => state.brands);
  const qualities = useInventoryStore((state) => state.qualities);
  const technologies = useInventoryStore((state) => state.technologies);

  const isEditing = !!variantToEdit;

  const [name, setName] = useState('');
  const [type, setType] = useState<Product['type']>('SPARE_PART');
  const [categoryId, setCategoryId] = useState('');
  const [brandId, setBrandId] = useState('');
  const [description, setDescription] = useState('');

  // Variant fields
  const [sku, setSku] = useState('');
  const [qualityId, setQualityId] = useState('');
  const [technologyId, setTechnologyId] = useState('');
  const [purchasePrice, setPurchasePrice] = useState<number | ''>('');
  const [sellingPrice, setSellingPrice] = useState<number | ''>('');
  const [minimumStock, setMinimumStock] = useState<number | ''>(5);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;

    if (variantToEdit) {
      const prod = products.find((p) => p.id === variantToEdit.productId);
      setName(prod?.name || '');
      setType(prod?.type || 'SPARE_PART');
      setCategoryId(prod?.categoryId || '');
      setBrandId(prod?.brandId || '');
      setDescription(prod?.description || '');

      setSku(variantToEdit.sku || '');
      setQualityId(variantToEdit.qualityId || '');
      setTechnologyId(variantToEdit.technologyId || '');
      setPurchasePrice(
        variantToEdit.purchasePrice !== undefined && variantToEdit.purchasePrice !== null
          ? variantToEdit.purchasePrice
          : ''
      );
      setSellingPrice(
        variantToEdit.sellingPrice !== undefined && variantToEdit.sellingPrice !== null
          ? variantToEdit.sellingPrice
          : (variantToEdit.salePrice !== undefined && variantToEdit.salePrice !== null ? variantToEdit.salePrice : '')
      );
      setMinimumStock(variantToEdit.minimumStock !== undefined ? variantToEdit.minimumStock : 5);
      setError('');
    } else {
      setName('');
      setType('SPARE_PART');
      setCategoryId('');
      setBrandId('');
      setDescription('');
      setSku('');
      setQualityId('');
      setTechnologyId('');
      setPurchasePrice('');
      setSellingPrice('');
      setMinimumStock(5);
      setError('');
    }
  }, [isOpen, variantToEdit, products]);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    if (!sku.trim()) {
      setError('Le SKU est requis.');
      setLoading(false);
      return;
    }

    const purchasePriceNum = purchasePrice === '' ? 0 : Number(purchasePrice);
    const sellingPriceNum = sellingPrice === '' ? 0 : Number(sellingPrice);

    if (isNaN(purchasePriceNum) || purchasePriceNum < 0) {
      setError("Le prix d'achat ne peut pas être négatif.");
      setLoading(false);
      return;
    }

    if (isNaN(sellingPriceNum) || sellingPriceNum < 0) {
      setError("Le prix de vente ne peut pas être négatif.");
      setLoading(false);
      return;
    }

    const minimumStockNum = minimumStock === '' ? 0 : Number(minimumStock);
    if (isNaN(minimumStockNum) || minimumStockNum < 0) {
      setError("Le stock minimum ne peut pas être négatif.");
      setLoading(false);
      return;
    }

    try {
      if (isEditing && variantToEdit) {
        await updateProduct(
          variantToEdit.productId,
          variantToEdit.id,
          {
            name: name.trim(),
            type,
            categoryId: categoryId || undefined,
            brandId: brandId || undefined,
            description: description.trim(),
          },
          {
            qualityId: qualityId || undefined,
            technologyId: technologyId || undefined,
            purchasePrice: purchasePriceNum,
            sellingPrice: sellingPriceNum,
            minimumStock: minimumStockNum,
          }
        );
      } else {
        await createProduct(
          {
            name: name.trim(),
            type,
            categoryId: categoryId || undefined,
            brandId: brandId || undefined,
            description: description.trim(),
            imageUrl: '',
          },
          {
            sku: sku.trim().toUpperCase(),
            qualityId: qualityId || undefined,
            technologyId: technologyId || undefined,
            purchasePrice: purchasePriceNum,
            sellingPrice: sellingPriceNum,
            salePrice: sellingPriceNum,
            averageCost: 0,
            currentStock: 0,
            minimumStock: minimumStockNum,
          }
        );
      }

      onClose();
    } catch (err: any) {
      console.error('Failed to save product:', err);
      try {
        const parsed = JSON.parse(err.message);
        setError(parsed.error || 'Failed to save product');
      } catch {
        setError(err.message || 'Failed to save product');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-slate-200 shrink-0">
          <h2 className="text-lg font-bold text-slate-900">
            {isEditing ? 'Modifier le Produit / Variante' : t('products.add', 'Ajouter un Produit')}
          </h2>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-500 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 overflow-y-auto space-y-6">
          {error && (
            <div className="p-3 bg-red-50 text-red-700 border border-red-200 rounded-md text-sm">
              {error}
            </div>
          )}

          <div className="space-y-4">
            <h3 className="font-semibold text-slate-800 border-b pb-2">Informations Générales</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Nom du produit *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="Ex: Écran OLED"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Type *
                </label>
                <select
                  required
                  value={type}
                  onChange={(e) => setType(e.target.value as Product['type'])}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                >
                  <option value="SPARE_PART">Pièce détachée</option>
                  <option value="ACCESSORY">Accessoire</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Catégorie
                </label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                >
                  <option value="">Sélectionner une catégorie</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Marque
                </label>
                <select
                  value={brandId}
                  onChange={(e) => setBrandId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                >
                  <option value="">Sélectionner une marque</option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Description
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
                rows={2}
              />
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="font-semibold text-slate-800 border-b pb-2">Variante & Prix</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  SKU *
                </label>
                <input
                  type="text"
                  required
                  disabled={isEditing}
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  className={cn(
                    "w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500 uppercase",
                    isEditing && "bg-slate-100 text-slate-500 cursor-not-allowed"
                  )}
                  placeholder="Ex: IPH-12-OLED"
                />
                {isEditing && (
                  <p className="text-xs text-slate-500 mt-1">Le SKU est verrouillé pour préserver l'historique.</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Stock Minimum
                </label>
                <input
                  type="number"
                  required
                  min="0"
                  value={minimumStock}
                  onChange={(e) => setMinimumStock(e.target.value ? Number(e.target.value) : '')}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Prix d'achat
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={purchasePrice}
                  onChange={(e) => setPurchasePrice(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="0.00"
                />
                <p className="text-xs text-slate-500 mt-1">Prix d'achat catalogue (utilisé par défaut lors des achats).</p>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Prix de vente *
                </label>
                <input
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="0.00"
                />
                <p className="text-xs text-slate-500 mt-1">Prix de vente normal du produit.</p>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Qualité
                </label>
                <select
                  value={qualityId}
                  onChange={(e) => setQualityId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                >
                  <option value="">Sélectionner une qualité</option>
                  {qualities.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Technologie
                </label>
                <select
                  value={technologyId}
                  onChange={(e) => setTechnologyId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                >
                  <option value="">Sélectionner une technologie</option>
                  {technologies.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="pt-4 flex justify-end gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={loading || !name.trim() || !sku.trim()}
              className="px-4 py-2 text-white bg-indigo-600 rounded-md hover:bg-indigo-700 transition-colors disabled:opacity-50"
            >
              {isEditing ? (loading ? 'Enregistrement...' : 'Enregistrer') : (loading ? 'Création...' : 'Créer le produit')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import { useTranslation } from 'react-i18next';
import { useInventoryStore } from '../../store/inventoryStore';
import { formatCurrency, cn } from '../../lib/utils';
import { Search, AlertCircle } from 'lucide-react';
import { useState } from 'react';
import ProductModal from '../../components/inventory/ProductModal';

export default function Products() {
  const { t } = useTranslation();
  const getEnrichedVariants = useInventoryStore(state => state.getEnrichedVariants);
  const loading = useInventoryStore(state => state.loading);
  const error = useInventoryStore(state => state.error);
  const variants = getEnrichedVariants();
  
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);

  const filteredVariants = variants.filter(v => 
    v.sku.toLowerCase().includes(searchTerm.toLowerCase()) ||
    v.productName?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-slate-900">{t('nav.products')}</h1>
        <button 
          onClick={() => setIsModalOpen(true)}
          className="bg-indigo-600 text-white px-4 py-2 rounded-md hover:bg-indigo-700 transition-colors"
        >
          {t('products.add')}
        </button>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-md">
          <p className="font-medium">Erreur de chargement des données</p>
          <p className="text-sm mt-1">{error}</p>
        </div>
      )}
      
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50 flex gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
            <input
              type="text"
              placeholder="Rechercher par SKU ou nom..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-md focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-slate-500">
            {t('common.loading')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-white border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-medium text-slate-500">{t('products.sku')}</th>
                  <th className="px-6 py-3 font-medium text-slate-500">{t('products.name')}</th>
                  <th className="px-6 py-3 font-medium text-slate-500">{t('products.quality')} / Tech</th>
                  <th className="px-6 py-3 font-medium text-slate-500 text-right">{t('products.stock')}</th>
                  <th className="px-6 py-3 font-medium text-slate-500 text-right">{t('products.cost')}</th>
                  <th className="px-6 py-3 font-medium text-slate-500 text-right">{t('products.price')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {filteredVariants.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                      Aucun produit trouvé.
                    </td>
                  </tr>
                ) : (
                  filteredVariants.map((variant) => (
                    <tr key={variant.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-4 font-medium text-slate-900 uppercase">
                        {variant.sku}
                      </td>
                      <td className="px-6 py-4 text-slate-700">
                        {variant.productName || 'Produit Inconnu'}
                      </td>
                      <td className="px-6 py-4 text-slate-600">
                        {variant.qualityName || '-'} <span className="text-slate-400">/</span> {variant.technologyName || '-'}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {variant.currentStock <= variant.minimumStock && (
                            <AlertCircle className={cn("w-4 h-4", variant.currentStock === 0 ? "text-red-500" : "text-amber-500")} />
                          )}
                          <span className={cn(
                            "font-bold",
                            variant.currentStock === 0 ? "text-red-600" : 
                            variant.currentStock <= variant.minimumStock ? "text-amber-600" : "text-slate-900"
                          )}>
                            {variant.currentStock}
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-right text-slate-600">
                        {formatCurrency(variant.averageCost)}
                      </td>
                      <td className="px-6 py-4 text-right font-medium text-slate-900">
                        {formatCurrency(variant.salePrice)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ProductModal 
        isOpen={isModalOpen} 
        onClose={() => setIsModalOpen(false)} 
      />
    </div>
  );
}

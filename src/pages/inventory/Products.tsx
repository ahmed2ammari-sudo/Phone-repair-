import { useTranslation } from 'react-i18next';
import { useInventoryStore } from '../../store/inventoryStore';
import { formatCurrency, cn } from '../../lib/utils';
import { Search, AlertCircle, Pencil, Trash2, RotateCcw, CheckCircle, AlertTriangle, QrCode, Printer, FileSpreadsheet, Download } from 'lucide-react';
import { useState } from 'react';
import ProductModal from '../../components/inventory/ProductModal';
import DeleteProductModal from '../../components/inventory/DeleteProductModal';
import VariantQrModal from '../../components/inventory/VariantQrModal';
import BatchQrPrintModal from '../../components/inventory/BatchQrPrintModal';
import ExcelProductImportModal from '../../components/inventory/ExcelProductImportModal';
import QrScannerModal from '../../components/common/QrScannerModal';
import { reactivateProduct } from '../../services/productService';
import { downloadProductImportTemplate } from '../../services/excelProductImportService';
import { Product, ProductVariant } from '../../types';

export default function Products() {
  const { t } = useTranslation();
  const getEnrichedVariants = useInventoryStore(state => state.getEnrichedVariants);
  const resolveVariantFromQr = useInventoryStore(state => state.resolveVariantFromQr);
  const products = useInventoryStore(state => state.products);
  const categories = useInventoryStore(state => state.categories);
  const brands = useInventoryStore(state => state.brands);
  const qualities = useInventoryStore(state => state.qualities);
  const technologies = useInventoryStore(state => state.technologies);
  const loading = useInventoryStore(state => state.loading);
  const error = useInventoryStore(state => state.error);
  
  // Retrieve all enriched variants (both active and archived)
  const allVariants = getEnrichedVariants(true);
  
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'archived' | 'all'>('active');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedVariant, setSelectedVariant] = useState<ProductVariant | null>(null);
  
  // QR modal states
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [selectedVariantForQr, setSelectedVariantForQr] = useState<ProductVariant | null>(null);
  const [isBatchPrintOpen, setIsBatchPrintOpen] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isExcelImportOpen, setIsExcelImportOpen] = useState(false);
  
  // Delete / Archive modal state
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [variantToDelete, setVariantToDelete] = useState<ProductVariant | null>(null);
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  
  // Feedback notification
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 4500);
  };

  const activeCount = allVariants.filter(v => v.active !== false).length;
  const archivedCount = allVariants.filter(v => v.active === false).length;
  const totalCount = allVariants.length;

  const filteredVariants = allVariants.filter(v => {
    if (statusFilter === 'active' && v.active === false) return false;
    if (statusFilter === 'archived' && v.active !== false) return false;

    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      const matchesSku = v.sku.toLowerCase().includes(term);
      const matchesName = v.productName?.toLowerCase().includes(term);
      return matchesSku || matchesName;
    }
    return true;
  });

  const handleOpenAdd = () => {
    setSelectedVariant(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (variant: ProductVariant) => {
    setSelectedVariant(variant);
    setIsModalOpen(true);
  };

  const handleOpenDelete = (variant: ProductVariant) => {
    const prod = products.find(p => p.id === variant.productId);
    setVariantToDelete(variant);
    setProductToDelete(
      prod || ({
        id: variant.productId,
        name: variant.productName || 'Produit',
        type: 'SPARE_PART',
        userId: variant.userId,
        active: variant.active,
        createdAt: variant.createdAt,
        updatedAt: variant.updatedAt,
      } as Product)
    );
    setIsDeleteModalOpen(true);
  };

  const handleReactivate = async (variant: ProductVariant) => {
    try {
      await reactivateProduct(variant.productId);
      showToast(`Le produit « ${variant.productName || variant.sku} » a été réactivé avec succès.`, 'success');
    } catch (err: any) {
      console.error('Reactivation error:', err);
      showToast(err.message || 'Impossible de réactiver le produit.', 'error');
    }
  };

  const handleScanVariant = (scannedText: string) => {
    const found = resolveVariantFromQr(scannedText);
    if (found) {
      setSearchTerm(found.sku);
      showToast(`Variante détectée : ${found.productName || found.sku}`, 'success');
    } else {
      setSearchTerm(scannedText);
      showToast(`Aucune variante trouvée pour le code : ${scannedText}`, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('nav.products')}</h1>
          <p className="text-sm text-slate-500">
            Gestion du catalogue, variantes, prix et cycle de vie des produits
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button 
            type="button"
            onClick={() => setIsBatchPrintOpen(true)}
            className="bg-white text-slate-700 border border-slate-300 px-3.5 py-2 rounded-md hover:bg-slate-50 transition-colors font-medium text-sm flex items-center gap-1.5 shadow-xs"
            title="Imprimer des planches d'étiquettes QR"
          >
            <Printer className="w-4 h-4 text-slate-500" />
            <span className="hidden sm:inline">Étiquettes QR</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadProductImportTemplate({
                categories,
                brands,
                qualities,
                technologies,
              })
            }
            className="bg-white text-slate-700 border border-slate-300 px-3.5 py-2 rounded-md hover:bg-slate-50 transition-colors font-medium text-sm flex items-center gap-1.5 shadow-xs"
            title={t('products.excelImport.downloadTemplate')}
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span className="hidden sm:inline">{t('products.excelImport.downloadTemplate')}</span>
          </button>
          <button
            type="button"
            onClick={() => setIsExcelImportOpen(true)}
            className="bg-white text-slate-700 border border-slate-300 px-3.5 py-2 rounded-md hover:bg-slate-50 transition-colors font-medium text-sm flex items-center gap-1.5 shadow-xs"
            title={t('products.excelImport.importButton')}
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            <span>{t('products.excelImport.importButton')}</span>
          </button>
          <button 
            onClick={handleOpenAdd}
            className="bg-indigo-600 text-white px-4 py-2 rounded-md hover:bg-indigo-700 transition-colors font-medium text-sm shadow-sm"
          >
            {t('products.add')}
          </button>
        </div>
      </div>

      {toast && (
        <div className={cn(
          "p-4 rounded-lg border flex items-center gap-3 transition-all",
          toast.type === 'success' ? "bg-emerald-50 border-emerald-200 text-emerald-800" : "bg-red-50 border-red-200 text-red-800"
        )}>
          {toast.type === 'success' ? (
            <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
          )}
          <span className="text-sm font-medium">{toast.message}</span>
        </div>
      )}

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-md">
          <p className="font-medium">Erreur de chargement des données</p>
          <p className="text-sm mt-1">{error}</p>
        </div>
      )}
      
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-2 flex-1 max-w-md">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
              <input
                type="text"
                placeholder="Rechercher par SKU ou nom..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-md focus:ring-2 focus:ring-indigo-500 focus:outline-none text-sm bg-white"
              />
            </div>
            <button
              type="button"
              onClick={() => setIsScannerOpen(true)}
              className="bg-white border border-slate-300 text-slate-700 hover:text-indigo-600 hover:bg-slate-50 px-3 py-2 rounded-md flex items-center gap-1.5 text-sm font-medium transition-colors shrink-0 shadow-xs"
              title="Scanner un QR Code pour filtrer la pièce"
            >
              <QrCode className="w-4 h-4 text-indigo-600" />
              <span className="hidden sm:inline">Scanner</span>
            </button>
          </div>

          <div className="flex items-center gap-2 bg-slate-200/70 p-1 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setStatusFilter('active')}
              className={cn(
                "px-3 py-1.5 rounded-md text-xs font-semibold transition-colors",
                statusFilter === 'active' ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              )}
            >
              Actifs ({activeCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('archived')}
              className={cn(
                "px-3 py-1.5 rounded-md text-xs font-semibold transition-colors",
                statusFilter === 'archived' ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              )}
            >
              Archivés ({archivedCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={cn(
                "px-3 py-1.5 rounded-md text-xs font-semibold transition-colors",
                statusFilter === 'all' ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              )}
            >
              Tous ({totalCount})
            </button>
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
                  <th className="px-6 py-3 font-medium text-slate-500 text-right" title="Coût moyen pondéré">Coût Moyen</th>
                  <th className="px-6 py-3 font-medium text-slate-500 text-right">{t('products.purchasePrice', "Prix d'Achat")}</th>
                  <th className="px-6 py-3 font-medium text-slate-500 text-right">{t('products.sellingPrice', 'Prix de Vente')}</th>
                  <th className="px-6 py-3 font-medium text-slate-500 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {filteredVariants.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-6 py-8 text-center text-slate-500">
                      {statusFilter === 'archived' ? 'Aucun produit archivé.' : 'Aucun produit trouvé.'}
                    </td>
                  </tr>
                ) : (
                  filteredVariants.map((variant) => {
                    const isArchived = variant.active === false;

                    return (
                      <tr key={variant.id} className={cn("transition-colors", isArchived ? "bg-slate-50/60 opacity-85 hover:bg-slate-100/70" : "hover:bg-slate-50")}>
                        <td className="px-6 py-4 font-medium text-slate-900 uppercase">
                          <div className="flex items-center gap-2">
                            <span>{variant.sku}</span>
                            {isArchived && (
                              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200">
                                Archivé
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-4 text-slate-700">
                          <div className="font-medium text-slate-900">
                            {variant.productName || 'Produit Inconnu'}
                          </div>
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
                        <td className="px-6 py-4 text-right text-slate-600">
                          {variant.purchasePrice !== undefined && variant.purchasePrice !== null ? formatCurrency(variant.purchasePrice) : '-'}
                        </td>
                        <td className="px-6 py-4 text-right font-medium text-slate-900">
                          {formatCurrency(variant.sellingPrice ?? variant.salePrice ?? 0)}
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {isArchived ? (
                              <button
                                type="button"
                                onClick={() => handleReactivate(variant)}
                                className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-900 font-medium text-xs px-2.5 py-1.5 rounded border border-emerald-300 hover:bg-emerald-50 transition-colors"
                                title="Réactiver le produit"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Réactiver
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(variant)}
                                className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-900 font-medium text-xs px-2.5 py-1.5 rounded border border-indigo-200 hover:bg-indigo-50 transition-colors"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                Modifier
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedVariantForQr(variant);
                                setIsQrModalOpen(true);
                              }}
                              className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-medium text-xs px-2.5 py-1.5 rounded border border-slate-300 hover:bg-slate-100 transition-colors"
                              title="Afficher et imprimer le QR Code"
                            >
                              <QrCode className="w-3.5 h-3.5 text-indigo-600" />
                              QR
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenDelete(variant)}
                              className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-900 font-medium text-xs px-2.5 py-1.5 rounded border border-rose-200 hover:bg-rose-50 transition-colors"
                              title="Supprimer ou archiver ce produit"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Supprimer
                            </button>
                          </div>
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

      <ProductModal 
        isOpen={isModalOpen} 
        onClose={() => {
          setIsModalOpen(false);
          setSelectedVariant(null);
        }}
        variantToEdit={selectedVariant}
      />

      <DeleteProductModal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          setIsDeleteModalOpen(false);
          setVariantToDelete(null);
          setProductToDelete(null);
        }}
        variant={variantToDelete}
        product={productToDelete}
        onSuccess={() => {
          showToast('Opération effectuée avec succès.', 'success');
        }}
      />

      {/* QR Code Single Variant Modal */}
      <VariantQrModal
        isOpen={isQrModalOpen}
        onClose={() => {
          setIsQrModalOpen(false);
          setSelectedVariantForQr(null);
        }}
        variant={selectedVariantForQr}
      />

      {/* QR Code Batch Print Modal */}
      <BatchQrPrintModal
        isOpen={isBatchPrintOpen}
        onClose={() => setIsBatchPrintOpen(false)}
        variants={allVariants}
      />

      {/* QR Scanner Modal for Search & Lookup */}
      <QrScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onScan={handleScanVariant}
        title="Scanner pour trouver un produit"
        description="Positionnez le QR code de la pièce pour filtrer instantanément"
      />

      {/* Excel Bulk Import Modal */}
      <ExcelProductImportModal
        isOpen={isExcelImportOpen}
        onClose={() => setIsExcelImportOpen(false)}
        onImportComplete={(imported, failed, skipped) => {
          if (imported > 0 && failed === 0 && skipped === 0) {
            showToast(`${imported} produit(s) importé(s) avec succès depuis Excel.`, 'success');
          } else if (imported > 0) {
            showToast(`${imported} importé(s), ${failed} échoué(s), ${skipped} ignoré(s).`, 'success');
          }
        }}
      />
    </div>
  );
}

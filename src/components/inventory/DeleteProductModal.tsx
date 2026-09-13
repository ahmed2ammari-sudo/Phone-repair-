import { useEffect, useState } from 'react';
import { AlertTriangle, Archive, Trash2, Loader2, X } from 'lucide-react';
import { Product, ProductVariant } from '../../types';
import { 
  checkProductHistoricalReferences, 
  archiveProduct, 
  deleteProductPermanently, 
  ReferenceCheckResult 
} from '../../services/productService';

interface DeleteProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  variant: ProductVariant | null;
  product: Product | null;
  onSuccess: () => void;
}

export default function DeleteProductModal({
  isOpen,
  onClose,
  variant,
  product,
  onSuccess
}: DeleteProductModalProps) {
  const [checking, setChecking] = useState(true);
  const [checkResult, setCheckResult] = useState<ReferenceCheckResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !product) {
      setChecking(true);
      setCheckResult(null);
      setError(null);
      setSubmitting(false);
      return;
    }

    let isMounted = true;
    setChecking(true);
    setError(null);

    checkProductHistoricalReferences(product.id)
      .then((res) => {
        if (isMounted) {
          setCheckResult(res);
          setChecking(false);
        }
      })
      .catch((err) => {
        if (isMounted) {
          console.error('Failed to check product references:', err);
          setError(err.message || 'Impossible de vérifier les références du produit.');
          setChecking(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, product]);

  if (!isOpen || !product) return null;

  const handleConfirm = async () => {
    if (!product || !checkResult) return;
    setSubmitting(true);
    setError(null);

    try {
      if (checkResult.hasReferences) {
        await archiveProduct(product.id);
      } else {
        await deleteProductPermanently(product.id);
      }
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Deletion/Archive failed:', err);
      setError(err.message || "Une erreur est survenue lors de l'opération.");
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 overflow-y-auto">
      <div 
        id="delete-product-modal"
        className="bg-white rounded-xl max-w-lg w-full p-6 shadow-xl border border-slate-200 relative"
      >
        <button
          onClick={onClose}
          disabled={submitting}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 disabled:opacity-50"
          aria-label="Fermer"
        >
          <X className="w-5 h-5" />
        </button>

        {checking ? (
          <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
            <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
            <p className="text-sm font-medium text-slate-700">
              Vérification des transactions et de l'historique du produit...
            </p>
            <p className="text-xs text-slate-500">
              Contrôle de l'intégrité des achats, ventes, mouvements et pièces réparées.
            </p>
          </div>
        ) : error && !checkResult ? (
          <div className="py-4 space-y-4">
            <div className="flex items-center gap-3 text-red-600">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h3 className="text-lg font-bold text-slate-900">Erreur de vérification</h3>
            </div>
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              {error}
            </div>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-slate-100 text-slate-700 rounded-md hover:bg-slate-200 font-medium text-sm"
              >
                Fermer
              </button>
            </div>
          </div>
        ) : checkResult ? (
          <div className="space-y-4">
            {checkResult.hasReferences ? (
              // Case A: Product has historical references -> ARCHIVE
              <>
                <div className="flex items-center gap-3">
                  <div className="p-3 bg-amber-100 text-amber-700 rounded-full shrink-0">
                    <Archive className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">Archiver le produit</h3>
                    <p className="text-xs text-slate-500">
                      {product.name} {variant?.sku ? `(${variant.sku})` : ''}
                    </p>
                  </div>
                </div>

                <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-900 space-y-2">
                  <p className="font-semibold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    Ce produit est utilisé dans l'historique des transactions. Il sera archivé afin de préserver les données historiques.
                  </p>
                  {checkResult.reason && (
                    <p className="text-xs text-amber-800 bg-amber-100/60 p-2 rounded">
                      <strong>Motif détecté :</strong> {checkResult.reason}
                    </p>
                  )}
                </div>

                <div className="text-xs text-slate-600 space-y-1 bg-slate-50 p-3 rounded-lg border border-slate-200">
                  <p className="font-medium text-slate-800 mb-1">Impact de l'archivage :</p>
                  <ul className="list-disc list-inside space-y-0.5">
                    <li>Le produit et ses {checkResult.variantCount} variante(s) ne seront plus sélectionnables pour de nouveaux achats ou ventes.</li>
                    <li>Toutes les ventes, achats et réparations passés restent intacts et chiffrés.</li>
                    <li>Les mouvements de stock et rapports historiques restent inchangés.</li>
                    <li>Vous pourrez réactiver ce produit à tout moment.</li>
                  </ul>
                </div>

                {error && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                    {error}
                  </div>
                )}

                <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={submitting}
                    className="px-4 py-2 bg-slate-100 text-slate-700 rounded-md hover:bg-slate-200 font-medium text-sm disabled:opacity-50"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirm}
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-md font-medium text-sm shadow-sm transition-colors disabled:opacity-50"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Archivage...
                      </>
                    ) : (
                      <>
                        <Archive className="w-4 h-4" />
                        Archiver le produit
                      </>
                    )}
                  </button>
                </div>
              </>
            ) : (
              // Case B: Product has NO historical references -> PERMANENT DELETE
              <>
                <div className="flex items-center gap-3">
                  <div className="p-3 bg-red-100 text-red-700 rounded-full shrink-0">
                    <Trash2 className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">Supprimer définitivement le produit</h3>
                    <p className="text-xs text-slate-500">
                      {product.name} {variant?.sku ? `(${variant.sku})` : ''}
                    </p>
                  </div>
                </div>

                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 space-y-2">
                  <p>
                    Ce produit ne possède aucun mouvement de stock ni transaction enregistrée dans l'historique.
                  </p>
                  <p className="text-red-700 font-medium">
                    Êtes-vous sûr de vouloir supprimer définitivement ce produit et ses {checkResult.variantCount} variante(s) ? Cette action est irréversible.
                  </p>
                </div>

                {error && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                    {error}
                  </div>
                )}

                <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={submitting}
                    className="px-4 py-2 bg-slate-100 text-slate-700 rounded-md hover:bg-slate-200 font-medium text-sm disabled:opacity-50"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirm}
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-md font-medium text-sm shadow-sm transition-colors disabled:opacity-50"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Suppression...
                      </>
                    ) : (
                      <>
                        <Trash2 className="w-4 h-4" />
                        Supprimer définitivement
                      </>
                    )}
                  </button>
                </div>
              </>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

import { useState, useEffect } from 'react';
import { X, Printer, CheckSquare, Square, QrCode, Search, Filter } from 'lucide-react';
import { ProductVariant } from '../../types';
import { generateVariantQrPayload, generateQrDataUrl } from '../../services/qrCodeService';
import { formatCurrency } from '../../lib/utils';

interface BatchQrPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  variants: ProductVariant[];
}

export default function BatchQrPrintModal({ isOpen, onClose, variants }: BatchQrPrintModalProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [searchTerm, setSearchTerm] = useState('');
  const [copiesPerItem, setCopiesPerItem] = useState(1);
  const [showPrice, setShowPrice] = useState(true);
  const [qrCache, setQrCache] = useState<Record<string, string>>({});
  const [loadingQr, setLoadingQr] = useState(false);

  // Initialize selected IDs with all active variants
  useEffect(() => {
    if (isOpen) {
      const activeIds = variants.filter(v => v.active !== false).map(v => v.id);
      setSelectedIds(new Set(activeIds));
      setSearchTerm('');
    }
  }, [isOpen, variants]);

  // Generate QR codes for selected variants
  useEffect(() => {
    if (!isOpen || selectedIds.size === 0) return;

    let isMounted = true;
    const missingVariants = variants.filter(v => selectedIds.has(v.id) && !qrCache[v.id]);

    if (missingVariants.length === 0) return;

    setLoadingQr(true);
    Promise.all(
      missingVariants.map(async (v) => {
        const payload = generateVariantQrPayload(v.id, v.sku);
        const dataUrl = await generateQrDataUrl(payload, { width: 180, margin: 1 });
        return { id: v.id, dataUrl };
      })
    ).then((results) => {
      if (!isMounted) return;
      setQrCache((prev) => {
        const next = { ...prev };
        results.forEach((r) => {
          next[r.id] = r.dataUrl;
        });
        return next;
      });
      setLoadingQr(false);
    }).catch((err) => {
      console.error('Batch QR generation error:', err);
      if (isMounted) setLoadingQr(false);
    });

    return () => {
      isMounted = false;
    };
  }, [isOpen, selectedIds, variants, qrCache]);

  const toggleSelectAll = () => {
    if (selectedIds.size === variants.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(variants.map(v => v.id)));
    }
  };

  const toggleVariant = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const filteredVariants = variants.filter((v) => {
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    return (
      v.sku.toLowerCase().includes(term) ||
      (v.productName && v.productName.toLowerCase().includes(term))
    );
  });

  const handlePrint = () => {
    const selectedList = variants.filter(v => selectedIds.has(v.id));
    if (selectedList.length === 0) return;

    const printWindow = window.open('', '_blank', 'width=800,height=900');
    if (!printWindow) {
      alert('Veuillez autoriser les fenêtres pop-up pour imprimer.');
      return;
    }

    const dateFormatted = new Date().toLocaleDateString('fr-FR');

    let allLabelsHtml = '';
    selectedList.forEach((variant) => {
      const qrUrl = qrCache[variant.id] || '';
      const priceText = formatCurrency(variant.sellingPrice ?? variant.salePrice ?? 0);
      const qualityTech = [variant.qualityName, variant.technologyName].filter(Boolean).join(' • ');

      for (let i = 0; i < copiesPerItem; i++) {
        allLabelsHtml += `
          <div class="label-card">
            <div class="label-header">
              <span class="shop">DEVICIO</span>
              <span class="date">${dateFormatted}</span>
            </div>
            <div class="label-content">
              <div class="qr-box">
                <img src="${qrUrl}" alt="${variant.sku}" />
              </div>
              <div class="info-box">
                <div class="title">${variant.productName || 'Article'}</div>
                <div class="sku">${variant.sku}</div>
                ${qualityTech ? `<div class="meta">${qualityTech}</div>` : ''}
                ${showPrice ? `<div class="price">${priceText}</div>` : ''}
              </div>
            </div>
          </div>
        `;
      }
    });

    printWindow.document.write(`
      <!DOCTYPE html>
      <html lang="fr">
      <head>
        <meta charset="utf-8" />
        <title>DEVICIO - Planche d'Étiquettes QR</title>
        <style>
          @page {
            size: A4;
            margin: 8mm;
          }
          * {
            box-sizing: border-box;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          }
          body {
            margin: 0;
            padding: 4px;
            background: #fff;
          }
          .grid {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
            justify-content: flex-start;
          }
          .label-card {
            width: 63mm;
            height: 36mm;
            border: 1px dashed #cbd5e1;
            border-radius: 4px;
            padding: 4px 6px;
            page-break-inside: avoid;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            background: #fff;
          }
          .label-header {
            display: flex;
            justify-content: space-between;
            font-size: 7px;
            text-transform: uppercase;
            color: #64748b;
            border-bottom: 1px solid #f1f5f9;
            padding-bottom: 1px;
          }
          .shop {
            font-weight: 800;
            color: #4f46e5;
          }
          .label-content {
            display: flex;
            align-items: center;
            gap: 6px;
            flex: 1;
            padding-top: 2px;
          }
          .qr-box {
            width: 24mm;
            height: 24mm;
            flex-shrink: 0;
          }
          .qr-box img {
            width: 100%;
            height: 100%;
            object-fit: contain;
          }
          .info-box {
            flex: 1;
            min-width: 0;
            display: flex;
            flex-direction: column;
            justify-content: center;
          }
          .title {
            font-size: 9px;
            font-weight: 700;
            line-height: 1.15;
            color: #0f172a;
            max-height: 20px;
            overflow: hidden;
            text-overflow: ellipsis;
          }
          .sku {
            font-family: monospace;
            font-size: 10px;
            font-weight: 800;
            color: #1e293b;
            margin-top: 2px;
          }
          .meta {
            font-size: 7px;
            color: #64748b;
            margin-top: 1px;
          }
          .price {
            font-size: 11px;
            font-weight: 800;
            color: #0f172a;
            margin-top: 2px;
          }
        </style>
      </head>
      <body>
        <div class="grid">
          ${allLabelsHtml}
        </div>
        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
              window.close();
            }, 300);
          };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-indigo-100 flex items-center justify-center text-indigo-600">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Impression groupée d'étiquettes QR</h2>
              <p className="text-xs text-slate-500">
                Générez et imprimez des planches d'étiquettes de stock avec QR code
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Configuration Bar */}
        <div className="p-4 bg-white border-b border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block text-slate-500 font-semibold mb-1">Copies par référence</label>
            <input
              type="number"
              min="1"
              max="50"
              value={copiesPerItem}
              onChange={(e) => setCopiesPerItem(Math.max(1, parseInt(e.target.value) || 1))}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-semibold text-slate-800"
            />
          </div>

          <div className="flex items-center gap-2 pt-5">
            <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-700">
              <input
                type="checkbox"
                checked={showPrice}
                onChange={(e) => setShowPrice(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Afficher le prix de vente</span>
            </label>
          </div>

          <div className="flex items-center justify-end pt-4">
            <button
              type="button"
              onClick={toggleSelectAll}
              className="text-indigo-600 hover:text-indigo-800 font-semibold flex items-center gap-1.5 px-2 py-1 rounded hover:bg-indigo-50 transition-colors"
            >
              {selectedIds.size === variants.length ? (
                <>
                  <CheckSquare className="w-4 h-4" /> Tout désélectionner
                </>
              ) : (
                <>
                  <Square className="w-4 h-4" /> Tout sélectionner
                </>
              )}
            </button>
          </div>
        </div>

        {/* Search & Filter */}
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Filtrer la liste par SKU ou nom..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
          </div>

          <span className="text-xs font-semibold text-slate-600 whitespace-nowrap">
            {selectedIds.size} / {variants.length} sélectionnés
          </span>
        </div>

        {/* Variant Selection List */}
        <div className="p-4 overflow-y-auto max-h-[380px] divide-y divide-slate-100">
          {filteredVariants.length === 0 ? (
            <p className="text-center py-8 text-xs text-slate-500">Aucun produit ne correspond.</p>
          ) : (
            filteredVariants.map((variant) => {
              const isSelected = selectedIds.has(variant.id);
              return (
                <div
                  key={variant.id}
                  onClick={() => toggleVariant(variant.id)}
                  className={`py-2 px-3 rounded-lg flex items-center justify-between cursor-pointer transition-colors ${
                    isSelected ? 'bg-indigo-50/60' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => {}} // Handled by parent div
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 pointer-events-none"
                    />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900 uppercase">
                          {variant.sku}
                        </span>
                        <span className="text-xs text-slate-700">
                          {variant.productName || 'Produit'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {variant.qualityName || '-'} • {variant.technologyName || '-'} • Stock : {variant.currentStock}
                      </div>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="text-xs font-bold text-slate-900">
                      {formatCurrency(variant.sellingPrice ?? variant.salePrice ?? 0)}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="text-xs text-slate-500">
            Total : <strong className="text-slate-800">{selectedIds.size * copiesPerItem}</strong> étiquette(s)
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 hover:text-slate-900 border border-slate-300 rounded-lg bg-white hover:bg-slate-100 transition-colors"
            >
              Annuler
            </button>

            <button
              type="button"
              onClick={handlePrint}
              disabled={selectedIds.size === 0 || loadingQr}
              className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg flex items-center gap-1.5 transition-colors shadow-sm"
            >
              <Printer className="w-4 h-4" />
              {loadingQr ? 'Préparation...' : 'Imprimer la planche'}
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}

import { useEffect, useState, useRef } from 'react';
import { X, Printer, Download, Copy, Check, QrCode, Tag, Layers, Package, DollarSign } from 'lucide-react';
import { ProductVariant } from '../../types';
import {
  generateVariantQrPayload,
  generateQrDataUrl,
  generateQrSvgString,
  downloadQrImage,
  downloadQrSvg,
} from '../../services/qrCodeService';
import { formatCurrency, cn } from '../../lib/utils';

interface VariantQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  variant: ProductVariant | null;
}

export default function VariantQrModal({ isOpen, onClose, variant }: VariantQrModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrSvg, setQrSvg] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [printCopies, setPrintCopies] = useState<number>(1);
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const printAreaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen || !variant) {
      setQrDataUrl('');
      setQrSvg('');
      setShowPrintPreview(false);
      return;
    }

    let isMounted = true;
    setLoading(true);

    const payload = generateVariantQrPayload(variant.id, variant.sku);

    Promise.all([
      generateQrDataUrl(payload, { width: 360, margin: 2 }),
      generateQrSvgString(payload, { margin: 2 }),
    ])
      .then(([dataUrl, svgStr]) => {
        if (isMounted) {
          setQrDataUrl(dataUrl);
          setQrSvg(svgStr);
          setLoading(false);
        }
      })
      .catch((err) => {
        console.error('Failed to generate QR code for variant:', err);
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, variant]);

  const handleCopyPayload = () => {
    if (!variant) return;
    const payload = generateVariantQrPayload(variant.id, variant.sku);
    navigator.clipboard.writeText(payload);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadPng = () => {
    if (!qrDataUrl || !variant) return;
    downloadQrImage(qrDataUrl, `${variant.sku}-qr.png`);
  };

  const handleDownloadSvg = () => {
    if (!qrSvg || !variant) return;
    downloadQrSvg(qrSvg, `${variant.sku}-qr.svg`);
  };

  const handlePrint = () => {
    if (!variant || !qrDataUrl) return;

    // Create an isolated printable window with custom label CSS
    const printWindow = window.open('', '_blank', 'width=650,height=750');
    if (!printWindow) {
      alert('Veuillez autoriser les fenêtres pop-up pour imprimer les étiquettes.');
      return;
    }

    const priceFormatted = formatCurrency(variant.sellingPrice ?? variant.salePrice ?? 0);
    const dateFormatted = new Date().toLocaleDateString('fr-FR');
    const qualityTech = [variant.qualityName, variant.technologyName].filter(Boolean).join(' • ');

    const labelsHtml = Array.from({ length: printCopies })
      .map(
        () => `
        <div class="label-card">
          <div class="label-header">
            <span class="shop-title">DEVICIO</span>
            <span class="label-date">${dateFormatted}</span>
          </div>
          <div class="label-body">
            <div class="qr-col">
              <img src="${qrDataUrl}" alt="${variant.sku}" class="qr-img" />
            </div>
            <div class="info-col">
              <div class="prod-name">${variant.productName || 'Pièce détachée'}</div>
              <div class="sku-badge">SKU: <strong>${variant.sku}</strong></div>
              ${qualityTech ? `<div class="meta-line">${qualityTech}</div>` : ''}
              <div class="price-tag">${priceFormatted}</div>
            </div>
          </div>
        </div>
      `
      )
      .join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html lang="fr">
      <head>
        <meta charset="utf-8" />
        <title>Étiquette QR - ${variant.sku}</title>
        <style>
          @page {
            size: auto;
            margin: 10mm;
          }
          * {
            box-sizing: border-box;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
          }
          body {
            margin: 0;
            padding: 10px;
            background: #fff;
            color: #0f172a;
          }
          .labels-container {
            display: flex;
            flex-wrap: wrap;
            gap: 12px;
          }
          .label-card {
            width: 72mm;
            height: 42mm;
            border: 1px dashed #94a3b8;
            border-radius: 6px;
            padding: 6px 8px;
            page-break-inside: avoid;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            background: #ffffff;
          }
          .label-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 1px solid #e2e8f0;
            padding-bottom: 2px;
            font-size: 8px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            color: #64748b;
          }
          .shop-title {
            font-weight: 800;
            color: #4f46e5;
          }
          .label-body {
            display: flex;
            align-items: center;
            gap: 8px;
            flex: 1;
            padding-top: 4px;
          }
          .qr-col {
            flex-shrink: 0;
            width: 28mm;
            height: 28mm;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          .qr-img {
            width: 100%;
            height: 100%;
            object-fit: contain;
          }
          .info-col {
            flex: 1;
            min-width: 0;
            display: flex;
            flex-direction: column;
            justify-content: center;
          }
          .prod-name {
            font-size: 10px;
            font-weight: 700;
            line-height: 1.2;
            color: #0f172a;
            max-height: 24px;
            overflow: hidden;
            text-overflow: ellipsis;
          }
          .sku-badge {
            margin-top: 3px;
            font-size: 11px;
            font-family: monospace;
            color: #1e293b;
          }
          .meta-line {
            margin-top: 2px;
            font-size: 8px;
            color: #64748b;
            font-weight: 600;
          }
          .price-tag {
            margin-top: 4px;
            font-size: 12px;
            font-weight: 800;
            color: #0f172a;
          }
        </style>
      </head>
      <body>
        <div class="labels-container">
          ${labelsHtml}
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

  if (!isOpen || !variant) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh] animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-indigo-100 flex items-center justify-center text-indigo-600">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">QR Code de la Variante</h2>
              <p className="text-xs text-slate-500 font-mono">SKU: {variant.sku}</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          
          {/* Main QR Display Card */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row items-center gap-6">
            
            {/* QR Image Frame */}
            <div className="relative shrink-0 bg-white p-3 rounded-xl border border-slate-200 shadow-sm flex items-center justify-center w-48 h-48">
              {loading ? (
                <div className="text-xs text-slate-400 animate-pulse">Génération du QR...</div>
              ) : qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR Code ${variant.sku}`}
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="text-xs text-red-400">Erreur de rendu</div>
              )}
            </div>

            {/* Details Panel */}
            <div className="flex-1 w-full space-y-2.5 text-left">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                  Variante Produit
                </span>
                <h3 className="font-bold text-slate-900 text-base mt-1 line-clamp-2">
                  {variant.productName || 'Produit Inconnu'}
                </h3>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                <div className="bg-white p-2 rounded-lg border border-slate-200">
                  <div className="text-slate-400 font-medium">SKU</div>
                  <div className="font-mono font-bold text-slate-800 truncate">{variant.sku}</div>
                </div>

                <div className="bg-white p-2 rounded-lg border border-slate-200">
                  <div className="text-slate-400 font-medium">Prix Vente</div>
                  <div className="font-bold text-emerald-600">
                    {formatCurrency(variant.sellingPrice ?? variant.salePrice ?? 0)}
                  </div>
                </div>

                <div className="bg-white p-2 rounded-lg border border-slate-200">
                  <div className="text-slate-400 font-medium">Stock Réel</div>
                  <div className={cn(
                    "font-bold",
                    variant.currentStock <= variant.minimumStock ? "text-amber-600" : "text-slate-800"
                  )}>
                    {variant.currentStock} unités
                  </div>
                </div>

                <div className="bg-white p-2 rounded-lg border border-slate-200">
                  <div className="text-slate-400 font-medium">Qualité / Tech</div>
                  <div className="font-semibold text-slate-700 truncate">
                    {variant.qualityName || '-'} / {variant.technologyName || '-'}
                  </div>
                </div>
              </div>

              {/* Copy Payload Button */}
              <button
                type="button"
                onClick={handleCopyPayload}
                className="w-full mt-2 inline-flex items-center justify-center gap-1.5 text-xs text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 py-1.5 px-3 rounded-lg font-medium transition-colors"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-emerald-600">Données QR copiées !</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copier données QR</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Print Options Box */}
          <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                Impression d'étiquette de stock
              </span>
              <div className="flex items-center gap-2">
                <label className="text-xs text-slate-500">Exemplaires :</label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={printCopies}
                  onChange={(e) => setPrintCopies(Math.max(1, parseInt(e.target.value) || 1))}
                  className="w-16 px-2 py-1 text-xs border border-slate-300 rounded font-semibold text-center"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={handlePrint}
                className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs py-2.5 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-colors shadow-sm"
              >
                <Printer className="w-4 h-4" />
                Imprimer {printCopies > 1 ? `(${printCopies})` : 'l\'étiquette'}
              </button>

              <button
                type="button"
                onClick={handleDownloadPng}
                className="border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-xs py-2.5 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-colors"
                title="Télécharger l'image PNG du QR code"
              >
                <Download className="w-4 h-4" />
                PNG
              </button>

              <button
                type="button"
                onClick={handleDownloadSvg}
                className="border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-xs py-2.5 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-colors"
                title="Télécharger le fichier vectoriel SVG"
              >
                <Download className="w-4 h-4" />
                SVG
              </button>
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
          <span className="font-mono text-[11px] truncate max-w-[280px]">
            ID: {variant.id}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 font-semibold text-slate-700 hover:text-slate-900 border border-slate-300 rounded-lg bg-white hover:bg-slate-100 transition-colors"
          >
            Fermer
          </button>
        </div>

      </div>
    </div>
  );
}

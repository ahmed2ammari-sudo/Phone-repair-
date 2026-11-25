import { useState, useRef, useMemo, type ChangeEvent, type DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  X,
  Upload,
  FileSpreadsheet,
  Download,
  CheckCircle,
  AlertTriangle,
  XCircle,
  Loader2,
  ArrowLeft,
} from 'lucide-react';
import { useInventoryStore } from '../../store/inventoryStore';
import { createProduct } from '../../services/productService';
import {
  ParsedExcelRow,
  ValidatedExcelRow,
  ImportRowReportItem,
  downloadProductImportTemplate,
  parseProductExcelFile,
  validateParsedExcelRows,
  downloadImportErrorReport,
} from '../../services/excelProductImportService';
import { formatCurrency, cn } from '../../lib/utils';

interface ExcelProductImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportComplete?: (importedCount: number, failedCount: number, skippedCount: number) => void;
}

type ModalStep = 'upload' | 'preview' | 'importing' | 'report';
type PreviewFilter = 'all' | 'valid' | 'invalid';

function extractErrorMessage(err: unknown): string {
  if (!err) return 'Unknown error';
  const rawMessage = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(rawMessage);
    if (parsed && typeof parsed.error === 'string') {
      return parsed.error;
    }
  } catch {
    // Not JSON-formatted
  }
  return rawMessage || 'Unknown error';
}

export default function ExcelProductImportModal({
  isOpen,
  onClose,
  onImportComplete,
}: ExcelProductImportModalProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language?.startsWith('en') ? 'en' : 'fr';

  const categories = useInventoryStore((state) => state.categories);
  const brands = useInventoryStore((state) => state.brands);
  const qualities = useInventoryStore((state) => state.qualities);
  const technologies = useInventoryStore((state) => state.technologies);
  const variants = useInventoryStore((state) => state.variants);

  const [step, setStep] = useState<ModalStep>('upload');
  const [selectedFileName, setSelectedFileName] = useState('');
  const [parseError, setParseError] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [parsedRows, setParsedRows] = useState<ParsedExcelRow[]>([]);
  const [previewFilter, setPreviewFilter] = useState<PreviewFilter>('all');

  // Import progress state
  const [importProgress, setImportProgress] = useState({ current: 0, total: 0, currentLabel: '' });
  const [reportItems, setReportItems] = useState<ImportRowReportItem[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const importLockRef = useRef(false);

  // Live validation while in upload/preview step so catalog changes are immediately reflected
  const validatedRows: ValidatedExcelRow[] = useMemo(() => {
    if (parsedRows.length === 0) return [];
    return validateParsedExcelRows(
      parsedRows,
      {
        categories,
        brands,
        qualities,
        technologies,
        existingVariants: variants,
      },
      lang
    );
  }, [parsedRows, categories, brands, qualities, technologies, variants, lang]);

  const validRows = useMemo(() => validatedRows.filter((r) => r.isValid), [validatedRows]);
  const invalidRows = useMemo(() => validatedRows.filter((r) => !r.isValid), [validatedRows]);

  const filteredPreviewRows = useMemo(() => {
    if (previewFilter === 'valid') return validRows;
    if (previewFilter === 'invalid') return invalidRows;
    return validatedRows;
  }, [validatedRows, validRows, invalidRows, previewFilter]);

  const reportSummary = useMemo(() => {
    const total = reportItems.length;
    const imported = reportItems.filter((r) => r.status === 'IMPORTED').length;
    const failed = reportItems.filter((r) => r.status === 'FAILED').length;
    const skipped = reportItems.filter((r) => r.status === 'SKIPPED').length;
    const issueRows = reportItems.filter((r) => r.status !== 'IMPORTED');
    return { total, imported, failed, skipped, issueRows };
  }, [reportItems]);

  if (!isOpen) return null;

  const resetState = () => {
    setStep('upload');
    setSelectedFileName('');
    setParseError('');
    setIsParsing(false);
    setIsDragging(false);
    setParsedRows([]);
    setPreviewFilter('all');
    setImportProgress({ current: 0, total: 0, currentLabel: '' });
    setReportItems([]);
    importLockRef.current = false;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    if (step === 'importing' || importLockRef.current) return;
    resetState();
    onClose();
  };

  const handleDownloadTemplate = () => {
    downloadProductImportTemplate({
      categories,
      brands,
      qualities,
      technologies,
    });
  };

  const processSelectedFile = async (file: File) => {
    setParseError('');
    setIsParsing(true);
    try {
      const rows = await parseProductExcelFile(file, lang);
      setSelectedFileName(file.name);
      setParsedRows(rows);
      setPreviewFilter('all');
      setStep('preview');
    } catch (err) {
      setParseError(extractErrorMessage(err));
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processSelectedFile(file);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processSelectedFile(file);
    }
  };

  const handleConfirmImport = async () => {
    // Prevent duplicate submissions
    if (importLockRef.current || step !== 'preview') return;

    // Freeze current validated snapshot before starting writes
    const snapshotRows = [...validatedRows];
    const rowsToImport = snapshotRows.filter((r) => r.isValid);
    if (rowsToImport.length === 0) return;

    importLockRef.current = true;
    setStep('importing');
    setImportProgress({
      current: 0,
      total: rowsToImport.length,
      currentLabel: rowsToImport[0]?.normalized.name || '',
    });

    const resultsByRowNumber = new Map<number, ImportRowReportItem>();

    // Record invalid rows as skipped
    for (const row of snapshotRows) {
      if (!row.isValid) {
        resultsByRowNumber.set(row.rowNumber, {
          rowNumber: row.rowNumber,
          productName: row.raw.productName,
          sku: row.raw.sku,
          type: row.raw.type,
          category: row.raw.category,
          brand: row.raw.brand,
          quality: row.raw.quality,
          technology: row.raw.technology,
          purchasePrice: row.raw.purchasePrice,
          sellingPrice: row.raw.sellingPrice,
          minimumStock: row.raw.minimumStock,
          status: 'SKIPPED',
          errors: row.errors,
        });
      }
    }

    const processedSkusInRun = new Set<string>();
    let processedCount = 0;

    for (const row of rowsToImport) {
      setImportProgress({
        current: processedCount,
        total: rowsToImport.length,
        currentLabel: `${row.normalized.name} (${row.normalized.sku})`,
      });

      const reportBase: Omit<ImportRowReportItem, 'status' | 'errors'> = {
        rowNumber: row.rowNumber,
        productName: row.normalized.name,
        sku: row.normalized.sku,
        type: row.normalized.type,
        category: row.normalized.categoryName || row.raw.category,
        brand: row.normalized.brandName || row.raw.brand,
        quality: row.normalized.qualityName || row.raw.quality,
        technology: row.normalized.technologyName || row.raw.technology,
        purchasePrice: row.normalized.purchasePrice,
        sellingPrice: row.normalized.sellingPrice,
        minimumStock: row.normalized.minimumStock,
      };

      try {
        // Re-check latest store variants immediately before writing to prevent duplicates/overwrites
        const latestVariants = useInventoryStore.getState().variants;
        const alreadyExistsInCatalog = latestVariants.some(
          (v) => v.sku && v.sku.trim().toUpperCase() === row.normalized.sku
        );

        if (alreadyExistsInCatalog || processedSkusInRun.has(row.normalized.sku)) {
          resultsByRowNumber.set(row.rowNumber, {
            ...reportBase,
            status: 'FAILED',
            errors: [
              lang === 'en'
                ? `SKU "${row.normalized.sku}" already exists in the catalog.`
                : `Le SKU "${row.normalized.sku}" existe déjà dans le catalogue.`,
            ],
          });
        } else {
          await createProduct(
            {
              name: row.normalized.name,
              type: row.normalized.type,
              categoryId: row.normalized.categoryId || undefined,
              brandId: row.normalized.brandId || undefined,
              description: row.normalized.description,
              imageUrl: '',
            },
            {
              sku: row.normalized.sku,
              qualityId: row.normalized.qualityId || undefined,
              technologyId: row.normalized.technologyId || undefined,
              purchasePrice: row.normalized.purchasePrice,
              sellingPrice: row.normalized.sellingPrice,
              salePrice: row.normalized.sellingPrice,
              averageCost: 0,
              currentStock: 0,
              minimumStock: row.normalized.minimumStock,
            }
          );

          processedSkusInRun.add(row.normalized.sku);
          resultsByRowNumber.set(row.rowNumber, {
            ...reportBase,
            status: 'IMPORTED',
            errors: [],
          });
        }
      } catch (err) {
        resultsByRowNumber.set(row.rowNumber, {
          ...reportBase,
          status: 'FAILED',
          errors: [extractErrorMessage(err)],
        });
      }

      processedCount += 1;
      setImportProgress({
        current: processedCount,
        total: rowsToImport.length,
        currentLabel: `${row.normalized.name} (${row.normalized.sku})`,
      });
    }

    const orderedReport = snapshotRows
      .map((r) => resultsByRowNumber.get(r.rowNumber))
      .filter((item): item is ImportRowReportItem => !!item);

    setReportItems(orderedReport);
    setStep('report');
    importLockRef.current = false;

    if (onImportComplete) {
      const importedCount = orderedReport.filter((i) => i.status === 'IMPORTED').length;
      const failedCount = orderedReport.filter((i) => i.status === 'FAILED').length;
      const skippedCount = orderedReport.filter((i) => i.status === 'SKIPPED').length;
      onImportComplete(importedCount, failedCount, skippedCount);
    }
  };

  const progressPercentage =
    importProgress.total > 0
      ? Math.round((importProgress.current / importProgress.total) * 100)
      : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-6xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 shrink-0 bg-white">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {t('products.excelImport.modalTitle')}
              </h2>
              <p className="text-xs text-slate-500">
                {t('products.excelImport.modalSubtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={step === 'importing'}
            className="text-slate-400 hover:text-slate-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            aria-label={t('common.cancel')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step Indicator */}
        <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2 sm:gap-4 text-xs font-medium shrink-0">
          {(['upload', 'preview', 'importing', 'report'] as ModalStep[]).map((s, idx) => {
            const labels: Record<ModalStep, string> = {
              upload: t('products.excelImport.stepUpload'),
              preview: t('products.excelImport.stepPreview'),
              importing: t('products.excelImport.stepImporting'),
              report: t('products.excelImport.stepReport'),
            };
            const isActive = step === s;
            const stepOrder = ['upload', 'preview', 'importing', 'report'];
            const isDone = stepOrder.indexOf(step) > idx;

            return (
              <div
                key={s}
                className={cn(
                  'px-2.5 py-1 rounded-md transition-colors',
                  isActive
                    ? 'bg-indigo-600 text-white'
                    : isDone
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'text-slate-500'
                )}
              >
                {labels[s]}
              </div>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-5">
          {/* STEP 1: UPLOAD */}
          {step === 'upload' && (
            <div className="space-y-5">
              {parseError && (
                <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2.5 text-red-800 text-sm">
                  <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                  <span>{parseError}</span>
                </div>
              )}

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                }}
                onDrop={handleDrop}
                onClick={() => !isParsing && fileInputRef.current?.click()}
                className={cn(
                  'border-2 border-dashed rounded-xl p-8 sm:p-12 text-center cursor-pointer transition-colors',
                  isDragging
                    ? 'border-indigo-500 bg-indigo-50/70'
                    : 'border-slate-300 hover:border-indigo-400 hover:bg-slate-50'
                )}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <div className="mx-auto w-12 h-12 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center mb-3">
                  {isParsing ? (
                    <Loader2 className="w-6 h-6 animate-spin" />
                  ) : (
                    <Upload className="w-6 h-6" />
                  )}
                </div>
                <p className="text-base font-semibold text-slate-900">
                  {t('products.excelImport.uploadTitle')}
                </p>
                <p className="text-sm text-slate-500 mt-1">
                  {t('products.excelImport.uploadHint')}
                </p>
                <p className="text-xs text-slate-400 mt-2">.xlsx</p>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-sm text-slate-700">
                  <p className="font-semibold text-slate-900">
                    {t('products.excelImport.needTemplate')}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {lang === 'en'
                      ? 'The template contains the required headers and a second sheet with instructions, examples, and your existing references.'
                      : 'Le modèle inclut les colonnes exactes ainsi qu’une 2ème feuille avec les instructions, exemples et vos références actuelles.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="bg-white text-slate-700 border border-slate-300 px-3.5 py-2 rounded-md hover:bg-slate-100 transition-colors font-medium text-sm flex items-center gap-2 shrink-0 shadow-xs"
                >
                  <Download className="w-4 h-4 text-indigo-600" />
                  {t('products.excelImport.downloadTemplateBtn')}
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: PREVIEW & VALIDATION */}
          {step === 'preview' && (
            <div className="space-y-4">
              {/* Summary Bar */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium text-slate-700 bg-slate-100 px-3 py-1.5 rounded-md border border-slate-200 truncate max-w-xs">
                    {selectedFileName}
                  </span>
                  <span className="px-3 py-1.5 rounded-md bg-slate-100 text-slate-800 font-semibold border border-slate-200">
                    {t('products.excelImport.totalRows')}: {validatedRows.length}
                  </span>
                  <span className="px-3 py-1.5 rounded-md bg-emerald-50 text-emerald-800 font-semibold border border-emerald-200">
                    {t('products.excelImport.validRows')}: {validRows.length}
                  </span>
                  <span
                    className={cn(
                      'px-3 py-1.5 rounded-md font-semibold border',
                      invalidRows.length > 0
                        ? 'bg-rose-50 text-rose-800 border-rose-200'
                        : 'bg-slate-50 text-slate-500 border-slate-200'
                    )}
                  >
                    {t('products.excelImport.invalidRows')}: {invalidRows.length}
                  </span>
                </div>

                {/* Filter Tabs */}
                <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg self-start">
                  <button
                    type="button"
                    onClick={() => setPreviewFilter('all')}
                    className={cn(
                      'px-3 py-1 rounded-md text-xs font-semibold transition-colors',
                      previewFilter === 'all'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    )}
                  >
                    {t('products.excelImport.filterAll')} ({validatedRows.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewFilter('valid')}
                    className={cn(
                      'px-3 py-1 rounded-md text-xs font-semibold transition-colors',
                      previewFilter === 'valid'
                        ? 'bg-white text-emerald-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    )}
                  >
                    {t('products.excelImport.filterValid')} ({validRows.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewFilter('invalid')}
                    className={cn(
                      'px-3 py-1 rounded-md text-xs font-semibold transition-colors',
                      previewFilter === 'invalid'
                        ? 'bg-white text-rose-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    )}
                  >
                    {t('products.excelImport.filterInvalid')} ({invalidRows.length})
                  </button>
                </div>
              </div>

              {/* Preview Table */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="overflow-x-auto max-h-[46vh]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10">
                      <tr>
                        <th className="px-3 py-2.5 font-semibold text-slate-600 whitespace-nowrap">
                          {t('products.excelImport.colRow')}
                        </th>
                        <th className="px-3 py-2.5 font-semibold text-slate-600 whitespace-nowrap">
                          {t('products.excelImport.colName')}
                        </th>
                        <th className="px-3 py-2.5 font-semibold text-slate-600 whitespace-nowrap">
                          {t('products.excelImport.colType')}
                        </th>
                        <th className="px-3 py-2.5 font-semibold text-slate-600 whitespace-nowrap">
                          {t('products.excelImport.colSku')}
                        </th>
                        <th className="px-3 py-2.5 font-semibold text-slate-600 whitespace-nowrap">
                          {t('products.excelImport.colCategory')}
                        </th>
                        <th className="px-3 py-2.5 font-semibold text-slate-600 whitespace-nowrap">
                          {t('products.excelImport.colBrand')}
                        </th>
                        <th className="px-3 py-2.5 font-semibold text-slate-600 whitespace-nowrap">
                          {t('products.excelImport.colQuality')}
                        </th>
                        <th className="px-3 py-2.5 font-semibold text-slate-600 whitespace-nowrap">
                          {t('products.excelImport.colTech')}
                        </th>
                        <th className="px-3 py-2.5 font-semibold text-slate-600 text-right whitespace-nowrap">
                          {t('products.excelImport.colPurchasePrice')}
                        </th>
                        <th className="px-3 py-2.5 font-semibold text-slate-600 text-right whitespace-nowrap">
                          {t('products.excelImport.colSellingPrice')}
                        </th>
                        <th className="px-3 py-2.5 font-semibold text-slate-600 text-right whitespace-nowrap">
                          {t('products.excelImport.colMinStock')}
                        </th>
                        <th className="px-3 py-2.5 font-semibold text-slate-600 whitespace-nowrap min-w-[220px]">
                          {t('products.excelImport.colStatus')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {filteredPreviewRows.length === 0 ? (
                        <tr>
                          <td colSpan={12} className="px-4 py-8 text-center text-slate-500">
                            {t('products.excelImport.noValidRows')}
                          </td>
                        </tr>
                      ) : (
                        filteredPreviewRows.map((row) => (
                          <tr
                            key={row.rowNumber}
                            className={cn(
                              row.isValid ? 'hover:bg-slate-50' : 'bg-rose-50/40 hover:bg-rose-50/70'
                            )}
                          >
                            <td className="px-3 py-2.5 font-mono text-slate-500 whitespace-nowrap">
                              {row.rowNumber}
                            </td>
                            <td className="px-3 py-2.5 font-medium text-slate-900">
                              {row.raw.productName || <span className="text-slate-400 italic">-</span>}
                            </td>
                            <td className="px-3 py-2.5 text-slate-700 whitespace-nowrap">
                              {row.raw.type || '-'}
                            </td>
                            <td className="px-3 py-2.5 font-mono uppercase text-slate-900 whitespace-nowrap">
                              {row.raw.sku || '-'}
                            </td>
                            <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">
                              {row.normalized.categoryName || row.raw.category || '-'}
                            </td>
                            <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">
                              {row.normalized.brandName || row.raw.brand || '-'}
                            </td>
                            <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">
                              {row.normalized.qualityName || row.raw.quality || '-'}
                            </td>
                            <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">
                              {row.normalized.technologyName || row.raw.technology || '-'}
                            </td>
                            <td className="px-3 py-2.5 text-right text-slate-700 whitespace-nowrap">
                              {row.isValid
                                ? formatCurrency(row.normalized.purchasePrice)
                                : row.raw.purchasePrice || '0'}
                            </td>
                            <td className="px-3 py-2.5 text-right text-slate-900 font-medium whitespace-nowrap">
                              {row.isValid
                                ? formatCurrency(row.normalized.sellingPrice)
                                : row.raw.sellingPrice || '0'}
                            </td>
                            <td className="px-3 py-2.5 text-right text-slate-700 whitespace-nowrap">
                              {row.isValid
                                ? row.normalized.minimumStock
                                : row.raw.minimumStock || '0'}
                            </td>
                            <td className="px-3 py-2.5">
                              {row.isValid ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                                  <CheckCircle className="w-3.5 h-3.5" />
                                  {t('products.excelImport.statusValid')}
                                </span>
                              ) : (
                                <div className="space-y-1">
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-semibold">
                                    <XCircle className="w-3.5 h-3.5" />
                                    {t('products.excelImport.statusInvalid')}
                                  </span>
                                  <ul className="text-[11px] text-rose-700 list-disc pl-4 space-y-0.5">
                                    {row.errors.map((err, i) => (
                                      <li key={i}>{err}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Confirmation Notice */}
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2.5 text-amber-900 text-xs sm:text-sm">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>{t('products.excelImport.confirmNotice')}</span>
              </div>
            </div>
          )}

          {/* STEP 3: IMPORTING */}
          {step === 'importing' && (
            <div className="py-10 px-4 max-w-lg mx-auto text-center space-y-5">
              <div className="mx-auto w-14 h-14 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Loader2 className="w-7 h-7 animate-spin" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {t('products.excelImport.importingTitle')}
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  {t('products.excelImport.importingProgress', {
                    current: importProgress.current,
                    total: importProgress.total,
                  })}
                </p>
                {importProgress.currentLabel && (
                  <p className="text-xs font-mono text-indigo-600 mt-2 truncate">
                    {importProgress.currentLabel}
                  </p>
                )}
              </div>

              <div className="w-full bg-slate-200 rounded-full h-3 overflow-hidden">
                <div
                  className="bg-indigo-600 h-3 transition-all duration-200"
                  style={{ width: `${progressPercentage}%` }}
                />
              </div>

              <p className="text-xs text-slate-500">
                {t('products.excelImport.doNotClose')}
              </p>
            </div>
          )}

          {/* STEP 4: FINAL REPORT */}
          {step === 'report' && (
            <div className="space-y-5">
              {/* Status Banner */}
              <div
                className={cn(
                  'p-4 rounded-lg border flex items-start gap-3',
                  reportSummary.failed === 0 && reportSummary.skipped === 0 && reportSummary.imported > 0
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : reportSummary.imported > 0
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                )}
              >
                {reportSummary.failed === 0 &&
                reportSummary.skipped === 0 &&
                reportSummary.imported > 0 ? (
                  <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                ) : reportSummary.imported > 0 ? (
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                )}
                <div>
                  <p className="font-semibold text-sm">
                    {reportSummary.failed === 0 &&
                    reportSummary.skipped === 0 &&
                    reportSummary.imported > 0
                      ? t('products.excelImport.reportTitleSuccess')
                      : reportSummary.imported > 0
                      ? t('products.excelImport.reportTitlePartial')
                      : t('products.excelImport.reportTitleError')}
                  </p>
                </div>
              </div>

              {/* 4 Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-4 rounded-lg border border-slate-200 bg-slate-50">
                  <p className="text-xs font-medium text-slate-500">
                    {t('products.excelImport.summaryTotal')}
                  </p>
                  <p className="text-2xl font-bold text-slate-900 mt-1">{reportSummary.total}</p>
                </div>
                <div className="p-4 rounded-lg border border-emerald-200 bg-emerald-50">
                  <p className="text-xs font-medium text-emerald-700">
                    {t('products.excelImport.summaryImported')}
                  </p>
                  <p className="text-2xl font-bold text-emerald-900 mt-1">
                    {reportSummary.imported}
                  </p>
                </div>
                <div className="p-4 rounded-lg border border-rose-200 bg-rose-50">
                  <p className="text-xs font-medium text-rose-700">
                    {t('products.excelImport.summaryFailed')}
                  </p>
                  <p className="text-2xl font-bold text-rose-900 mt-1">{reportSummary.failed}</p>
                </div>
                <div className="p-4 rounded-lg border border-amber-200 bg-amber-50">
                  <p className="text-xs font-medium text-amber-700">
                    {t('products.excelImport.summarySkipped')}
                  </p>
                  <p className="text-2xl font-bold text-amber-900 mt-1">{reportSummary.skipped}</p>
                </div>
              </div>

              {/* Error Details Table */}
              {reportSummary.issueRows.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {t('products.excelImport.errorDetails', {
                        count: reportSummary.issueRows.length,
                      })}
                    </h3>
                    <button
                      type="button"
                      onClick={() => downloadImportErrorReport(reportItems)}
                      className="bg-white text-slate-700 border border-slate-300 px-3 py-1.5 rounded-md hover:bg-slate-50 transition-colors font-medium text-xs flex items-center gap-1.5 self-start sm:self-auto shadow-xs"
                    >
                      <Download className="w-3.5 h-3.5 text-indigo-600" />
                      {t('products.excelImport.downloadErrors')}
                    </button>
                  </div>

                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <div className="overflow-x-auto max-h-60">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                          <tr>
                            <th className="px-3 py-2 font-semibold text-slate-600">
                              {t('products.excelImport.colRow')}
                            </th>
                            <th className="px-3 py-2 font-semibold text-slate-600">Status</th>
                            <th className="px-3 py-2 font-semibold text-slate-600">
                              {t('products.excelImport.colSku')}
                            </th>
                            <th className="px-3 py-2 font-semibold text-slate-600">
                              {t('products.excelImport.colName')}
                            </th>
                            <th className="px-3 py-2 font-semibold text-slate-600">
                              {t('products.excelImport.colStatus')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 bg-white">
                          {reportSummary.issueRows.map((item) => (
                            <tr key={`${item.rowNumber}-${item.sku}`} className="hover:bg-slate-50">
                              <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                                {item.rowNumber}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap">
                                <span
                                  className={cn(
                                    'px-2 py-0.5 rounded font-semibold',
                                    item.status === 'FAILED'
                                      ? 'bg-rose-100 text-rose-800'
                                      : 'bg-amber-100 text-amber-800'
                                  )}
                                >
                                  {item.status}
                                </span>
                              </td>
                              <td className="px-3 py-2 font-mono uppercase text-slate-900 whitespace-nowrap">
                                {item.sku || '-'}
                              </td>
                              <td className="px-3 py-2 text-slate-800">
                                {item.productName || '-'}
                              </td>
                              <td className="px-3 py-2 text-rose-700">
                                {item.errors.join(' | ')}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
          {step === 'upload' && (
            <div className="ml-auto">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors text-sm font-medium"
              >
                {t('common.cancel')}
              </button>
            </div>
          )}

          {step === 'preview' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setParsedRows([]);
                  setSelectedFileName('');
                  setParseError('');
                  setStep('upload');
                }}
                className="px-3.5 py-2 text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors text-sm font-medium flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" />
                {t('products.excelImport.changeFile')}
              </button>

              <div className="flex items-center gap-2.5 ml-auto">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors text-sm font-medium"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  disabled={validRows.length === 0}
                  className="px-4 py-2 text-white bg-indigo-600 rounded-md hover:bg-indigo-700 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                >
                  {t('products.excelImport.confirmButton', { count: validRows.length })}
                </button>
              </div>
            </>
          )}

          {step === 'importing' && (
            <div className="ml-auto text-xs text-slate-500">
              {t('products.excelImport.doNotClose')}
            </div>
          )}

          {step === 'report' && (
            <div className="ml-auto">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 text-white bg-indigo-600 rounded-md hover:bg-indigo-700 transition-colors text-sm font-medium shadow-sm"
              >
                {t('products.excelImport.close')}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

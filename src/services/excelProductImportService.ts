import * as XLSX from 'xlsx';
import { Brand, Category, Product, ProductVariant, QualityGrade, Technology } from '../types';

export const EXCEL_TEMPLATE_HEADERS = [
  'Product Name',
  'Type',
  'Category',
  'Brand',
  'Description',
  'SKU',
  'Minimum Stock',
  'Purchase Price',
  'Selling Price',
  'Quality',
  'Technology',
] as const;

export interface ParsedExcelRow {
  rowNumber: number;
  productName: string;
  type: string;
  category: string;
  brand: string;
  description: string;
  sku: string;
  minimumStock: string;
  purchasePrice: string;
  sellingPrice: string;
  quality: string;
  technology: string;
}

export interface ValidatedExcelRow {
  rowNumber: number;
  raw: ParsedExcelRow;
  normalized: {
    name: string;
    type: Product['type'];
    categoryId?: string;
    categoryName: string;
    brandId?: string;
    brandName: string;
    description: string;
    sku: string;
    qualityId?: string;
    qualityName: string;
    technologyId?: string;
    technologyName: string;
    purchasePrice: number;
    sellingPrice: number;
    minimumStock: number;
  };
  isValid: boolean;
  errors: string[];
}

export interface ImportRowReportItem {
  rowNumber: number;
  productName: string;
  sku: string;
  type: string;
  category: string;
  brand: string;
  quality: string;
  technology: string;
  purchasePrice: string | number;
  sellingPrice: string | number;
  minimumStock: string | number;
  status: 'IMPORTED' | 'FAILED' | 'SKIPPED';
  errors: string[];
}

export interface ExcelReferenceData {
  categories: Category[];
  brands: Brand[];
  qualities: QualityGrade[];
  technologies: Technology[];
  existingVariants: ProductVariant[];
}

function normalizeText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function parseNonNegativeNumber(
  rawValue: string,
  fieldLabel: string,
  errors: string[],
  lang: string
): number {
  if (!rawValue) return 0;

  // Support both dot and comma decimal separators without altering valid integer/decimal strings
  const cleaned = rawValue.replace(/\s+/g, '').replace(',', '.');
  const parsed = Number(cleaned);

  if (!Number.isFinite(parsed) || isNaN(parsed)) {
    errors.push(
      lang === 'en'
        ? `${fieldLabel} must be a valid number (got "${rawValue}").`
        : `${fieldLabel} doit être un nombre valide (reçu "${rawValue}").`
    );
    return 0;
  }

  if (parsed < 0) {
    errors.push(
      lang === 'en'
        ? `${fieldLabel} cannot be negative (${parsed}).`
        : `${fieldLabel} ne peut pas être négatif (${parsed}).`
    );
    return 0;
  }

  return parsed;
}

function resolveReferenceByName<T extends { id: string; name: string; active?: boolean }>(
  rawName: string,
  list: T[],
  label: string,
  errors: string[],
  lang: string
): { id?: string; displayName: string } {
  if (!rawName) {
    return { id: undefined, displayName: '' };
  }

  const normalizedTarget = rawName.trim().toLowerCase().replace(/\s+/g, ' ');
  const activeMatch = list.find(
    (item) =>
      item.active !== false &&
      item.name.trim().toLowerCase().replace(/\s+/g, ' ') === normalizedTarget
  );

  if (activeMatch) {
    return { id: activeMatch.id, displayName: activeMatch.name };
  }

  const anyMatch = list.find(
    (item) => item.name.trim().toLowerCase().replace(/\s+/g, ' ') === normalizedTarget
  );

  if (anyMatch) {
    return { id: anyMatch.id, displayName: anyMatch.name };
  }

  errors.push(
    lang === 'en'
      ? `Unknown ${label}: "${rawName}". Please create it first or leave empty.`
      : `${label} introuvable : "${rawName}". Créez cette référence au préalable ou laissez vide.`
  );
  return { id: undefined, displayName: rawName };
}

/**
 * Generates and triggers download of the official Excel (.xlsx) import template.
 * Sheet 1 ("Products"): Exact import columns ready to fill.
 * Sheet 2 ("Instructions & Examples"): Column descriptions, valid examples, and existing reference names.
 */
export function downloadProductImportTemplate(
  refs?: Pick<ExcelReferenceData, 'categories' | 'brands' | 'qualities' | 'technologies'>
): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Products (headers only so user doesn't accidentally import sample rows)
  const productsSheetData: string[][] = [[...EXCEL_TEMPLATE_HEADERS]];
  const wsProducts = XLSX.utils.aoa_to_sheet(productsSheetData);
  wsProducts['!cols'] = [
    { wch: 28 }, // Product Name
    { wch: 15 }, // Type
    { wch: 18 }, // Category
    { wch: 16 }, // Brand
    { wch: 34 }, // Description
    { wch: 22 }, // SKU
    { wch: 15 }, // Minimum Stock
    { wch: 15 }, // Purchase Price
    { wch: 15 }, // Selling Price
    { wch: 16 }, // Quality
    { wch: 16 }, // Technology
  ];
  XLSX.utils.book_append_sheet(wb, wsProducts, 'Products');

  // Pick realistic existing reference names when available
  const sampleCategory1 = refs?.categories.find((c) => c.active !== false)?.name || 'Écrans';
  const sampleCategory2 =
    refs?.categories.find((c) => c.active !== false && c.name !== sampleCategory1)?.name ||
    sampleCategory1;
  const sampleBrand1 = refs?.brands.find((b) => b.active !== false)?.name || 'Apple';
  const sampleBrand2 =
    refs?.brands.find((b) => b.active !== false && b.name !== sampleBrand1)?.name || 'Samsung';
  const sampleQuality1 = refs?.qualities.find((q) => q.active !== false)?.name || 'Original';
  const sampleQuality2 =
    refs?.qualities.find((q) => q.active !== false && q.name !== sampleQuality1)?.name || 'OEM';
  const sampleTech1 = refs?.technologies.find((t) => t.active !== false)?.name || 'OLED';
  const sampleTech2 =
    refs?.technologies.find((t) => t.active !== false && t.name !== sampleTech1)?.name || 'AMOLED';

  // Sheet 2: Instructions & Examples
  const instructionsRows: (string | number)[][] = [
    ['DEVICIO — Instructions d’importation Excel / Bulk Import Instructions'],
    [''],
    ['1. RÈGLES GÉNÉRALES / GENERAL RULES'],
    ['- Remplissez uniquement la feuille "Products" (ne modifiez pas les en-têtes de la ligne 1).'],
    ['- Chaque ligne représente 1 produit et 1 variante (stock initial fixé à 0).'],
    ['- Les références (Category, Brand, Quality, Technology) doivent déjà exister dans votre compte.'],
    ['- Le SKU doit être unique dans le fichier et ne pas exister dans votre catalogue actuel.'],
    [''],
    ['2. DESCRIPTION DES COLONNES / COLUMN GUIDE'],
    ['Column', 'Required', 'Accepted Values / Format', 'Description'],
    ['Product Name', 'YES / OUI', 'Text', 'Nom du produit / Product name'],
    ['Type', 'YES / OUI', 'SPARE_PART or ACCESSORY', 'Type de produit (SPARE_PART ou ACCESSORY)'],
    ['Category', 'Optional', 'Existing category name', 'Nom exact d’une catégorie existante (ou vide)'],
    ['Brand', 'Optional', 'Existing brand name', 'Nom exact d’une marque existante (ou vide)'],
    ['Description', 'Optional', 'Text', 'Description du produit'],
    ['SKU', 'YES / OUI', 'Unique text code', 'Code SKU unique (converti en majuscules)'],
    ['Minimum Stock', 'Optional (default 0)', 'Number >= 0', 'Seuil de stock minimum'],
    ['Purchase Price', 'Optional (default 0)', 'Number >= 0', 'Prix d’achat catalogue'],
    ['Selling Price', 'Optional (default 0)', 'Number >= 0', 'Prix de vente normal'],
    ['Quality', 'Optional', 'Existing quality name', 'Nom exact d’une qualité existante (ou vide)'],
    ['Technology', 'Optional', 'Existing technology name', 'Nom exact d’une technologie existante (ou vide)'],
    [''],
    ['3. EXEMPLES VALIDES / VALID EXAMPLES (À COPIER DANS LA FEUILLE "Products")'],
    [...EXCEL_TEMPLATE_HEADERS],
    [
      'Écran iPhone 13 Pro',
      'SPARE_PART',
      sampleCategory1,
      sampleBrand1,
      'Écran complet haute luminosité',
      'IPH-13P-OLED-001',
      5,
      85.5,
      149.0,
      sampleQuality1,
      sampleTech1,
    ],
    [
      'Écran Galaxy S23 Ultra',
      'SPARE_PART',
      sampleCategory2,
      sampleBrand2,
      'Bloc écran avec châssis',
      'SAM-S23U-AMOLED-001',
      3,
      110.0,
      189.0,
      sampleQuality2,
      sampleTech2,
    ],
    [
      'Câble USB-C Rapide 1m',
      'ACCESSORY',
      '',
      sampleBrand1,
      'Câble charge rapide tressé',
      'ACC-USBC-1M-001',
      10,
      3.5,
      12.0,
      '',
      '',
    ],
  ];

  if (refs) {
    const activeCats = refs.categories.filter((c) => c.active !== false).map((c) => c.name);
    const activeBrands = refs.brands.filter((b) => b.active !== false).map((b) => b.name);
    const activeQuals = refs.qualities.filter((q) => q.active !== false).map((q) => q.name);
    const activeTechs = refs.technologies.filter((t) => t.active !== false).map((t) => t.name);

    instructionsRows.push(
      [''],
      ['4. VOS RÉFÉRENCES ACTUELLES / YOUR EXISTING REFERENCES'],
      ['Categories', activeCats.length > 0 ? activeCats.join(', ') : '(Aucune / None)'],
      ['Brands', activeBrands.length > 0 ? activeBrands.join(', ') : '(Aucune / None)'],
      ['Qualities', activeQuals.length > 0 ? activeQuals.join(', ') : '(Aucune / None)'],
      ['Technologies', activeTechs.length > 0 ? activeTechs.join(', ') : '(Aucune / None)']
    );
  }

  const wsInstructions = XLSX.utils.aoa_to_sheet(instructionsRows);
  wsInstructions['!cols'] = [
    { wch: 24 },
    { wch: 20 },
    { wch: 28 },
    { wch: 48 },
    { wch: 28 },
    { wch: 22 },
    { wch: 15 },
    { wch: 15 },
    { wch: 15 },
    { wch: 16 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(wb, wsInstructions, 'Instructions & Examples');

  XLSX.writeFile(wb, 'devicio-products-import-template.xlsx');
}

/**
 * Parses an uploaded .xlsx File into raw rows mapped by the template column headers.
 */
export async function parseProductExcelFile(
  file: File,
  lang: string = 'fr'
): Promise<ParsedExcelRow[]> {
  if (!file.name.toLowerCase().endsWith('.xlsx')) {
    throw new Error(
      lang === 'en'
        ? 'Only .xlsx Excel files are supported.'
        : 'Seuls les fichiers Excel au format .xlsx sont pris en charge.'
    );
  }

  const buffer = await file.arrayBuffer();
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, { type: 'array' });
  } catch {
    throw new Error(
      lang === 'en'
        ? 'Unable to read the Excel file. Please check that it is a valid .xlsx file.'
        : 'Impossible de lire le fichier Excel. Vérifiez qu’il s’agit d’un fichier .xlsx valide.'
    );
  }

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error(
      lang === 'en'
        ? 'The Excel workbook contains no sheets.'
        : 'Le classeur Excel ne contient aucune feuille.'
    );
  }

  // Prefer sheet named "Products" if present, otherwise take the first sheet
  const targetSheetName =
    workbook.SheetNames.find((s) => s.trim().toLowerCase() === 'products') ||
    workbook.SheetNames[0];
  const sheet = workbook.Sheets[targetSheetName];

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (!matrix || matrix.length === 0) {
    throw new Error(
      lang === 'en'
        ? 'The selected Excel sheet is empty.'
        : 'La feuille Excel sélectionnée est vide.'
    );
  }

  const headerRow = (matrix[0] || []).map((cell) => normalizeText(cell).toLowerCase());
  const findColIndex = (expectedHeader: string): number => {
    const normalized = expectedHeader.toLowerCase();
    return headerRow.findIndex((h) => h === normalized);
  };

  const colIdx = {
    productName: findColIndex('Product Name'),
    type: findColIndex('Type'),
    category: findColIndex('Category'),
    brand: findColIndex('Brand'),
    description: findColIndex('Description'),
    sku: findColIndex('SKU'),
    minimumStock: findColIndex('Minimum Stock'),
    purchasePrice: findColIndex('Purchase Price'),
    sellingPrice: findColIndex('Selling Price'),
    quality: findColIndex('Quality'),
    technology: findColIndex('Technology'),
  };

  const missingRequiredHeaders: string[] = [];
  if (colIdx.productName === -1) missingRequiredHeaders.push('Product Name');
  if (colIdx.type === -1) missingRequiredHeaders.push('Type');
  if (colIdx.sku === -1) missingRequiredHeaders.push('SKU');

  if (missingRequiredHeaders.length > 0) {
    throw new Error(
      lang === 'en'
        ? `Invalid template format. Missing required column(s): ${missingRequiredHeaders.join(', ')}. Please download and use the official Excel template.`
        : `Format de modèle invalide. Colonne(s) requise(s) manquante(s) : ${missingRequiredHeaders.join(', ')}. Veuillez utiliser le modèle Excel officiel.`
    );
  }

  // Use sheet range start row to report true 1-based Excel row numbers
  const range = sheet['!ref'] ? XLSX.utils.decode_range(sheet['!ref']) : { s: { r: 0 } };
  const startExcelRow = range.s.r + 1;

  // Map raw rows from matrix (skipping header row at index 0)
  // Note: blankrows: false may skip blank lines, so let's read with blankrows: true to preserve exact row numbers!
  const fullMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: true,
  });

  const parsedRows: ParsedExcelRow[] = [];

  for (let i = 1; i < fullMatrix.length; i++) {
    const row = fullMatrix[i] || [];
    const getCell = (idx: number) => (idx >= 0 && idx < row.length ? normalizeText(row[idx]) : '');

    const record: ParsedExcelRow = {
      rowNumber: startExcelRow + i,
      productName: getCell(colIdx.productName),
      type: getCell(colIdx.type),
      category: getCell(colIdx.category),
      brand: getCell(colIdx.brand),
      description: getCell(colIdx.description),
      sku: getCell(colIdx.sku),
      minimumStock: getCell(colIdx.minimumStock),
      purchasePrice: getCell(colIdx.purchasePrice),
      sellingPrice: getCell(colIdx.sellingPrice),
      quality: getCell(colIdx.quality),
      technology: getCell(colIdx.technology),
    };

    const hasAnyValue = Object.entries(record).some(
      ([key, val]) => key !== 'rowNumber' && String(val).trim() !== ''
    );

    if (hasAnyValue) {
      parsedRows.push(record);
    }
  }

  if (parsedRows.length === 0) {
    throw new Error(
      lang === 'en'
        ? 'No product rows found in the Excel file.'
        : 'Aucune ligne de produit trouvée dans le fichier Excel.'
    );
  }

  return parsedRows;
}

/**
 * Validates parsed rows against existing product variants, in-file SKU uniqueness,
 * type constraints, numeric constraints, and existing Firestore reference lists.
 */
export function validateParsedExcelRows(
  rows: ParsedExcelRow[],
  refs: ExcelReferenceData,
  lang: string = 'fr'
): ValidatedExcelRow[] {
  const existingSkuMap = new Map<string, ProductVariant>();
  for (const variant of refs.existingVariants) {
    if (variant.sku) {
      existingSkuMap.set(variant.sku.trim().toUpperCase(), variant);
    }
  }

  const seenFileSkus = new Map<string, number>();

  return rows.map((row) => {
    const errors: string[] = [];

    // 1. Product Name (required)
    const cleanName = row.productName.trim();
    if (!cleanName) {
      errors.push(
        lang === 'en' ? 'Product Name is required.' : 'Le nom du produit est requis.'
      );
    }

    // 2. Type (SPARE_PART or ACCESSORY)
    const normalizedType = row.type.trim().toUpperCase();
    let validType: Product['type'] = 'SPARE_PART';
    if (normalizedType === 'SPARE_PART' || normalizedType === 'ACCESSORY') {
      validType = normalizedType;
    } else {
      errors.push(
        lang === 'en'
          ? `Type must be SPARE_PART or ACCESSORY (got "${row.type || '(empty)'}").`
          : `Le type doit être SPARE_PART ou ACCESSORY (reçu "${row.type || '(vide)'}").`
      );
    }

    // 3. SKU (required, unique in file, not existing in DB)
    const cleanSku = row.sku.trim().toUpperCase();
    if (!cleanSku) {
      errors.push(lang === 'en' ? 'SKU is required.' : 'Le SKU est requis.');
    } else {
      if (existingSkuMap.has(cleanSku)) {
        errors.push(
          lang === 'en'
            ? `SKU "${cleanSku}" already exists in your catalog.`
            : `Le SKU "${cleanSku}" existe déjà dans votre catalogue.`
        );
      }

      const firstSeenRow = seenFileSkus.get(cleanSku);
      if (firstSeenRow !== undefined) {
        errors.push(
          lang === 'en'
            ? `Duplicate SKU "${cleanSku}" in file (already used at row ${firstSeenRow}).`
            : `SKU "${cleanSku}" en double dans le fichier (déjà utilisé à la ligne ${firstSeenRow}).`
        );
      } else {
        seenFileSkus.set(cleanSku, row.rowNumber);
      }
    }

    // 4. Numeric fields (Purchase Price, Selling Price, Minimum Stock)
    const purchasePrice = parseNonNegativeNumber(
      row.purchasePrice,
      lang === 'en' ? 'Purchase Price' : "Prix d'achat",
      errors,
      lang
    );
    const sellingPrice = parseNonNegativeNumber(
      row.sellingPrice,
      lang === 'en' ? 'Selling Price' : 'Prix de vente',
      errors,
      lang
    );
    const minimumStock = parseNonNegativeNumber(
      row.minimumStock,
      lang === 'en' ? 'Minimum Stock' : 'Stock minimum',
      errors,
      lang
    );

    // 5. Reference matching (must exist if provided; empty is allowed)
    const categoryMatch = resolveReferenceByName(
      row.category,
      refs.categories,
      lang === 'en' ? 'Category' : 'Catégorie',
      errors,
      lang
    );
    const brandMatch = resolveReferenceByName(
      row.brand,
      refs.brands,
      lang === 'en' ? 'Brand' : 'Marque',
      errors,
      lang
    );
    const qualityMatch = resolveReferenceByName(
      row.quality,
      refs.qualities,
      lang === 'en' ? 'Quality' : 'Qualité',
      errors,
      lang
    );
    const technologyMatch = resolveReferenceByName(
      row.technology,
      refs.technologies,
      lang === 'en' ? 'Technology' : 'Technologie',
      errors,
      lang
    );

    return {
      rowNumber: row.rowNumber,
      raw: row,
      normalized: {
        name: cleanName,
        type: validType,
        categoryId: categoryMatch.id,
        categoryName: categoryMatch.displayName,
        brandId: brandMatch.id,
        brandName: brandMatch.displayName,
        description: row.description.trim(),
        sku: cleanSku,
        qualityId: qualityMatch.id,
        qualityName: qualityMatch.displayName,
        technologyId: technologyMatch.id,
        technologyName: technologyMatch.displayName,
        purchasePrice,
        sellingPrice,
        minimumStock,
      },
      isValid: errors.length === 0,
      errors,
    };
  });
}

/**
 * Generates and downloads an Excel report of skipped/failed rows from an import run.
 */
export function downloadImportErrorReport(items: ImportRowReportItem[]): void {
  const issueItems = items.filter((item) => item.status !== 'IMPORTED');
  if (issueItems.length === 0) return;

  const headers = [
    'Row Number',
    'Status',
    'Product Name',
    'SKU',
    'Type',
    'Category',
    'Brand',
    'Quality',
    'Technology',
    'Purchase Price',
    'Selling Price',
    'Minimum Stock',
    'Error Details',
  ];

  const dataRows = issueItems.map((item) => [
    item.rowNumber,
    item.status,
    item.productName,
    item.sku,
    item.type,
    item.category,
    item.brand,
    item.quality,
    item.technology,
    item.purchasePrice,
    item.sellingPrice,
    item.minimumStock,
    item.errors.join(' | '),
  ]);

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
  ws['!cols'] = [
    { wch: 12 },
    { wch: 12 },
    { wch: 26 },
    { wch: 20 },
    { wch: 14 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 60 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Import Errors');

  const dateStamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `devicio-import-errors-${dateStamp}.xlsx`);
}

import { create } from 'zustand';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { Product, ProductVariant, Category, Brand, QualityGrade, Technology, DeviceModel, Supplier } from '../types';
import { ensureDefaultReferencesIfEmpty } from '../services/referenceService';

interface InventoryState {
  products: Product[];
  variants: ProductVariant[];
  categories: Category[];
  brands: Brand[];
  qualities: QualityGrade[];
  technologies: Technology[];
  deviceModels: DeviceModel[];
  suppliers: Supplier[];
  
  loading: boolean;
  initialized: boolean;
  currentUserId: string | null;
  error: string | null;
  
  unsubscribers: Array<() => void>;
  clear: () => void;
  initialize: (uid?: string) => void;
  getVariantBySku: (sku: string) => ProductVariant | undefined;
  getVariantById: (id: string) => ProductVariant | undefined;
  resolveVariantFromQr: (scannedText: string) => ProductVariant | undefined;
  getEnrichedVariants: (includeArchived?: boolean) => ProductVariant[];
}

export const useInventoryStore = create<InventoryState>((set, get) => ({
  products: [],
  variants: [],
  categories: [],
  brands: [],
  qualities: [],
  technologies: [],
  deviceModels: [],
  suppliers: [],
  loading: true,
  initialized: false,
  currentUserId: null,
  error: null,
  unsubscribers: [],
  
  clear: () => {
    get().unsubscribers.forEach(unsub => {
      try { unsub(); } catch (err) { console.error('Error unsubscribing:', err); }
    });
    set({
      products: [],
      variants: [],
      categories: [],
      brands: [],
      qualities: [],
      technologies: [],
      deviceModels: [],
      suppliers: [],
      loading: false,
      initialized: false,
      currentUserId: null,
      error: null,
      unsubscribers: []
    });
  },

  initialize: (uid?: string) => {
    const userId = uid || auth.currentUser?.uid;
    if (!userId) {
      get().clear();
      set({ error: 'User not authenticated' });
      return;
    }

    if (get().initialized && get().currentUserId === userId) {
      return;
    }

    // Clean up previous listeners and reset data before initializing for this user
    get().clear();
    
    set({ loading: true, error: null, currentUserId: userId });
    
    const handleError = (error: any, collectionName: string) => {
      console.error(`Firestore Error [${collectionName}]:`, error);
      set({ error: `Failed to load ${collectionName}: ${error.message}` });
    };

    const unsubs: Array<() => void> = [];

    unsubs.push(onSnapshot(query(collection(db, 'products'), where('userId', '==', userId)), 
      (snap) => set({ products: snap.docs.map(d => ({ id: d.id, ...d.data() } as Product)) }),
      (err) => handleError(err, 'products')
    ));
    
    unsubs.push(onSnapshot(query(collection(db, 'productVariants'), where('userId', '==', userId)), 
      (snap) => {
        set({ variants: snap.docs.map(d => ({ id: d.id, ...d.data() } as ProductVariant)) });
        set({ loading: false, initialized: true });
      },
      (err) => handleError(err, 'productVariants')
    ));
    
    unsubs.push(onSnapshot(query(collection(db, 'categories'), where('userId', '==', userId)), 
      (snap) => set({ categories: snap.docs.map(d => ({ id: d.id, ...d.data() } as Category)) }),
      (err) => handleError(err, 'categories')
    ));

    unsubs.push(onSnapshot(query(collection(db, 'brands'), where('userId', '==', userId)), 
      (snap) => set({ brands: snap.docs.map(d => ({ id: d.id, ...d.data() } as Brand)) }),
      (err) => handleError(err, 'brands')
    ));

    unsubs.push(onSnapshot(query(collection(db, 'qualityGrades'), where('userId', '==', userId)), 
      (snap) => set({ qualities: snap.docs.map(d => ({ id: d.id, ...d.data() } as QualityGrade)) }),
      (err) => handleError(err, 'qualityGrades')
    ));

    unsubs.push(onSnapshot(query(collection(db, 'technologies'), where('userId', '==', userId)), 
      (snap) => set({ technologies: snap.docs.map(d => ({ id: d.id, ...d.data() } as Technology)) }),
      (err) => handleError(err, 'technologies')
    ));
    
    unsubs.push(onSnapshot(query(collection(db, 'suppliers'), where('userId', '==', userId), where('active', '==', true)), 
      (snap) => set({ suppliers: snap.docs.map(d => ({ id: d.id, ...d.data() } as Supplier)) }),
      (err) => handleError(err, 'suppliers')
    ));

    set({ unsubscribers: unsubs });

    // Safely auto-seed standard references if the user's reference collections are empty
    ensureDefaultReferencesIfEmpty(userId).catch((err) => {
      console.warn('Could not auto-seed default references:', err);
    });
  },

  getVariantBySku: (sku: string) => {
    const variants = get().variants;
    return variants.find(v => v.active !== false && v.sku.toLowerCase() === sku.toLowerCase());
  },

  getVariantById: (id: string) => {
    const variants = get().variants;
    return variants.find(v => v.id === id && v.active !== false);
  },

  resolveVariantFromQr: (scannedText: string) => {
    if (!scannedText || typeof scannedText !== 'string') return undefined;
    const text = scannedText.trim();
    const { variants } = get();

    // 1. Try parsing JSON payload (e.g. {"type":"DEVICIO_VARIANT","variantId":"...","sku":"..."})
    if (text.startsWith('{') && text.endsWith('}')) {
      try {
        const parsed = JSON.parse(text);
        if (parsed.variantId) {
          const found = variants.find(v => v.id === parsed.variantId && v.active !== false);
          if (found) return found;
        }
        if (parsed.sku) {
          const found = variants.find(v => v.active !== false && v.sku.toLowerCase() === String(parsed.sku).toLowerCase());
          if (found) return found;
        }
      } catch {
        // Fall through to regular lookup
      }
    }

    // 2. Try URL / URI scheme (e.g. devicio://variant/[id] or https://.../variants/[id])
    if (text.includes('/variant/')) {
      const parts = text.split('/variant/');
      const extractedId = parts[parts.length - 1].split('?')[0].split('#')[0].trim();
      const found = variants.find(v => v.id === extractedId && v.active !== false);
      if (found) return found;
    }

    // 3. Try exact variant document ID match
    const byId = variants.find(v => v.id === text && v.active !== false);
    if (byId) return byId;

    // 4. Try exact SKU match (case-insensitive)
    const bySku = variants.find(v => v.active !== false && v.sku.toLowerCase() === text.toLowerCase());
    if (bySku) return bySku;

    return undefined;
  },

  getEnrichedVariants: (includeArchived: boolean = false) => {
    const { variants, products, qualities, technologies } = get();
    
    return variants
      .filter(v => includeArchived ? true : (v.active !== false))
      .map(v => {
        const p = products.find(prod => prod.id === v.productId);
        const q = qualities.find(qual => qual.id === v.qualityId);
        const t = technologies.find(tech => tech.id === v.technologyId);
        
        return {
          ...v,
          productName: p?.name,
          qualityName: q?.name,
          technologyName: t?.name,
        };
      });
  }
}));

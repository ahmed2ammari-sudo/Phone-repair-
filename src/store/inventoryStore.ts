import { create } from 'zustand';
import { collection, onSnapshot, query, where, type Query } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { Product, ProductVariant, Category, Brand, QualityGrade, Technology, DeviceModel, Supplier } from '../types';
import { ensureDefaultReferencesIfEmpty } from '../services/referenceService';
import { isDesktopRuntime, persistDesktopCollection, readDesktopCollection } from '../services/desktopCacheService';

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

type CachedRecord = { id: string; [key: string]: unknown };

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
      unsubscribers: [],
    });
  },

  initialize: (uid?: string) => {
    const userId = uid || auth.currentUser?.uid;
    if (!userId) {
      get().clear();
      set({ error: 'User not authenticated' });
      return;
    }

    if (get().initialized && get().currentUserId === userId) return;

    get().clear();
    set({ loading: true, error: null, currentUserId: userId });

    const handleError = (error: unknown, collectionName: string) => {
      console.error(`Firestore Error [${collectionName}]:`, error);
      const message = error instanceof Error ? error.message : String(error);
      set({ error: isDesktopRuntime()
        ? `Unable to refresh ${collectionName}; saved local data may be shown. ${message}`
        : `Failed to load ${collectionName}: ${message}` });
    };

    const hydrateLocalCache = async () => {
      if (isDesktopRuntime()) {
        const names = [
          'products', 'productVariants', 'categories', 'brands',
          'qualityGrades', 'technologies', 'deviceModels', 'suppliers',
        ] as const;
        try {
          const cached = await Promise.all(names.map(name => readDesktopCollection(userId, name)));
          if (get().currentUserId !== userId) return;

          const records = (index: number) => cached[index].map(item => ({
            id: item.documentId,
            ...(item.payload as Record<string, unknown>),
          }));

          set({
            products: records(0) as Product[],
            variants: records(1) as ProductVariant[],
            categories: records(2) as Category[],
            brands: records(3) as Brand[],
            qualities: records(4) as QualityGrade[],
            technologies: records(5) as Technology[],
            deviceModels: records(6) as DeviceModel[],
            suppliers: records(7) as Supplier[],
            loading: false,
            initialized: true,
          });
        } catch (error) {
          handleError(error, 'local cache');
          if (get().currentUserId === userId) set({ loading: false, initialized: true });
        }
      } else {
        set({ loading: false, initialized: true });
      }

      if (get().currentUserId !== userId) return;

      const subscriptions: Array<() => void> = [];
      const subscribe = <T extends CachedRecord>(
        collectionName: string,
        firestoreQuery: Query,
        apply: (items: T[]) => void,
      ) => {
        subscriptions.push(onSnapshot(
          firestoreQuery,
          async snapshot => {
            // Do not let an empty SDK memory cache overwrite a previously saved SQLite snapshot.
            // Only a server-confirmed snapshot is persisted and used to replace the local view.
            if (snapshot.metadata.fromCache) return;
            const documents = snapshot.docs.map(document => ({
              id: document.id,
              ...document.data(),
            })) as T[];

            try {
              await persistDesktopCollection(userId, collectionName, documents);
            } catch (error) {
              console.error(`Could not persist ${collectionName} to SQLite:`, error);
            }

            if (get().currentUserId !== userId) return;
            apply(documents);
            if (collectionName === 'productVariants') {
              set({ loading: false, initialized: true, error: null });
            }
          },
          error => handleError(error, collectionName),
        ));
      };

      subscribe<Product>('products',
        query(collection(db, 'products'), where('userId', '==', userId)),
        items => set({ products: items }));
      subscribe<ProductVariant>('productVariants',
        query(collection(db, 'productVariants'), where('userId', '==', userId)),
        items => set({ variants: items }));
      subscribe<Category>('categories',
        query(collection(db, 'categories'), where('userId', '==', userId)),
        items => set({ categories: items }));
      subscribe<Brand>('brands',
        query(collection(db, 'brands'), where('userId', '==', userId)),
        items => set({ brands: items }));
      subscribe<QualityGrade>('qualityGrades',
        query(collection(db, 'qualityGrades'), where('userId', '==', userId)),
        items => set({ qualities: items }));
      subscribe<Technology>('technologies',
        query(collection(db, 'technologies'), where('userId', '==', userId)),
        items => set({ technologies: items }));
      subscribe<DeviceModel>('deviceModels',
        query(collection(db, 'deviceModels'), where('userId', '==', userId)),
        items => set({ deviceModels: items }));
      subscribe<Supplier>('suppliers',
        query(collection(db, 'suppliers'), where('userId', '==', userId), where('active', '==', true)),
        items => set({ suppliers: items }));

      if (get().currentUserId !== userId) {
        subscriptions.forEach(unsubscribe => unsubscribe());
        return;
      }
      set({ unsubscribers: subscriptions });

      if (typeof navigator !== 'undefined' && navigator.onLine) {
        ensureDefaultReferencesIfEmpty(userId).catch(err => {
          console.warn('Could not auto-seed default references:', err);
        });
      }
    };

    void hydrateLocalCache();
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
        // Fall through to regular lookup.
      }
    }

    if (text.includes('/variant/')) {
      const parts = text.split('/variant/');
      const extractedId = parts[parts.length - 1].split('?')[0].split('#')[0].trim();
      const found = variants.find(v => v.id === extractedId && v.active !== false);
      if (found) return found;
    }

    const byId = variants.find(v => v.id === text && v.active !== false);
    if (byId) return byId;

    return variants.find(v => v.active !== false && v.sku.toLowerCase() === text.toLowerCase());
  },

  getEnrichedVariants: (includeArchived: boolean = false) => {
    const { variants, products, qualities, technologies } = get();
    return variants
      .filter(v => includeArchived ? true : (v.active !== false))
      .map(v => {
        const product = products.find(item => item.id === v.productId);
        const quality = qualities.find(item => item.id === v.qualityId);
        const technology = technologies.find(item => item.id === v.technologyId);
        return {
          ...v,
          productName: product?.name,
          qualityName: quality?.name,
          technologyName: technology?.name,
        };
      });
  },
}));

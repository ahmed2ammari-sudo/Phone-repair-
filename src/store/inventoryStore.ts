import { create } from 'zustand';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Product, ProductVariant, Category, Brand, QualityGrade, Technology, DeviceModel, Supplier } from '../types';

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
  error: string | null;
  
  initialize: () => void;
  getVariantBySku: (sku: string) => ProductVariant | undefined;
  getEnrichedVariants: () => ProductVariant[];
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
  error: null,
  initialize: () => {
    if (get().initialized) return;
    set({ loading: true, error: null });
    
    const handleError = (error: any, collectionName: string) => {
      console.error(`Firestore Error [${collectionName}]:`, error);
      set({ error: `Failed to load ${collectionName}: ${error.message}` });
    };

    // Subscribe to multiple collections
    const unsubProducts = onSnapshot(query(collection(db, 'products'), where('active', '==', true)), 
      (snap) => set({ products: snap.docs.map(d => ({ id: d.id, ...d.data() } as Product)) }),
      (err) => handleError(err, 'products')
    );
    
    const unsubVariants = onSnapshot(query(collection(db, 'productVariants'), where('active', '==', true)), 
      (snap) => {
        set({ variants: snap.docs.map(d => ({ id: d.id, ...d.data() } as ProductVariant)) });
        set({ loading: false, initialized: true });
      },
      (err) => handleError(err, 'productVariants')
    );
    
    const unsubCategories = onSnapshot(collection(db, 'categories'), 
      (snap) => set({ categories: snap.docs.map(d => ({ id: d.id, ...d.data() } as Category)) }),
      (err) => handleError(err, 'categories')
    );

    const unsubBrands = onSnapshot(collection(db, 'brands'), 
      (snap) => set({ brands: snap.docs.map(d => ({ id: d.id, ...d.data() } as Brand)) }),
      (err) => handleError(err, 'brands')
    );

    const unsubQualities = onSnapshot(collection(db, 'qualityGrades'), 
      (snap) => set({ qualities: snap.docs.map(d => ({ id: d.id, ...d.data() } as QualityGrade)) }),
      (err) => handleError(err, 'qualityGrades')
    );

    const unsubTechnologies = onSnapshot(collection(db, 'technologies'), 
      (snap) => set({ technologies: snap.docs.map(d => ({ id: d.id, ...d.data() } as Technology)) }),
      (err) => handleError(err, 'technologies')
    );
    
    const unsubSuppliers = onSnapshot(query(collection(db, 'suppliers'), where('active', '==', true)), 
      (snap) => set({ suppliers: snap.docs.map(d => ({ id: d.id, ...d.data() } as Supplier)) }),
      (err) => handleError(err, 'suppliers')
    );

    // Note: in a real app we'd return a cleanup function, but for a global store it stays alive.
  },

  getVariantBySku: (sku: string) => {
    const variants = get().variants;
    return variants.find(v => v.sku.toLowerCase() === sku.toLowerCase());
  },

  getEnrichedVariants: () => {
    const { variants, products, qualities, technologies } = get();
    return variants.map(v => {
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

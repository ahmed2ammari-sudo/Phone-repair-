import { doc, collection, writeBatch, serverTimestamp, getDoc, getDocs, query, where, limit } from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../lib/firebase';
import { Product, ProductVariant } from '../types';

export interface ReferenceCheckResult {
  hasReferences: boolean;
  reason?: string;
  variantCount: number;
  productName: string;
  hasStock: boolean;
  stockCount: number;
  hasMovements: boolean;
  hasCostHistory: boolean;
}

export const createProduct = async (
  productData: Omit<Product, 'id' | 'createdAt' | 'updatedAt' | 'active'>,
  variantData: Omit<ProductVariant, 'id' | 'productId' | 'createdAt' | 'updatedAt' | 'active'>
) => {
  try {
    if (!auth.currentUser) {
      throw new Error('User must be authenticated to create a product.');
    }

    const batch = writeBatch(db);

    // 1. Create Product
    const productRef = doc(collection(db, 'products'));
    batch.set(productRef, {
      name: productData.name,
      type: productData.type,
      userId: auth.currentUser.uid,
      categoryId: productData.categoryId || null,
      brandId: productData.brandId || null,
      description: productData.description || '',
      imageUrl: productData.imageUrl || '',
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 2. Create Variant
    const purchasePrice = Number(variantData.purchasePrice) || 0;
    const sellingPrice = Number(variantData.sellingPrice ?? variantData.salePrice) || 0;

    const variantRef = doc(collection(db, 'productVariants'));
    batch.set(variantRef, {
      productId: productRef.id,
      sku: variantData.sku,
      userId: auth.currentUser.uid,
      qualityId: variantData.qualityId || null,
      technologyId: variantData.technologyId || null,
      purchasePrice,
      sellingPrice,
      salePrice: sellingPrice,
      averageCost: variantData.averageCost,
      currentStock: variantData.currentStock,
      minimumStock: variantData.minimumStock,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    return { productId: productRef.id, variantId: variantRef.id };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'products/variants');
    throw error;
  }
};

export const updateProduct = async (
  productId: string,
  variantId: string,
  productData: {
    name: string;
    type: Product['type'];
    categoryId?: string;
    brandId?: string;
    description?: string;
  },
  variantData: {
    qualityId?: string;
    technologyId?: string;
    purchasePrice: number;
    sellingPrice: number;
    minimumStock: number;
  }
) => {
  try {
    if (!auth.currentUser) {
      throw new Error('User must be authenticated to update a product.');
    }

    const batch = writeBatch(db);

    const productRef = doc(db, 'products', productId);
    batch.update(productRef, {
      name: productData.name,
      type: productData.type,
      categoryId: productData.categoryId || null,
      brandId: productData.brandId || null,
      description: productData.description || '',
      updatedAt: serverTimestamp(),
    });

    const purchasePrice = Number(variantData.purchasePrice) || 0;
    const sellingPrice = Number(variantData.sellingPrice) || 0;

    const variantRef = doc(db, 'productVariants', variantId);
    batch.update(variantRef, {
      qualityId: variantData.qualityId || null,
      technologyId: variantData.technologyId || null,
      purchasePrice,
      sellingPrice,
      salePrice: sellingPrice,
      minimumStock: variantData.minimumStock,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'products/variants');
    throw error;
  }
};

/**
 * Checks whether a product or any of its variants has historical references:
 * - Current stock on hand (> 0)
 * - Historical stock movements (purchases, sales, repair usage, adjustments)
 * - Average cost / cost history (> 0 or lastMovementId)
 * - Audit logs referencing any variant
 */
export const checkProductHistoricalReferences = async (
  productId: string
): Promise<ReferenceCheckResult> => {
  const user = auth.currentUser;
  if (!user) throw new Error('User must be authenticated to check product references.');

  // 1. Fetch product
  const productRef = doc(db, 'products', productId);
  const productDoc = await getDoc(productRef);
  if (!productDoc.exists()) {
    throw new Error('Produit introuvable.');
  }
  const productData = productDoc.data();
  if (productData.userId !== user.uid) {
    throw new Error('Accès non autorisé à ce produit.');
  }

  // 2. Fetch all variants belonging to this product
  const variantsQuery = query(
    collection(db, 'productVariants'),
    where('userId', '==', user.uid),
    where('productId', '==', productId)
  );
  const variantsSnap = await getDocs(variantsQuery);
  const variants = variantsSnap.docs.map(d => ({ id: d.id, ...d.data() } as ProductVariant));

  let totalStock = 0;
  let hasStock = false;
  let hasCostHistory = false;
  let hasMovements = false;

  for (const variant of variants) {
    const stock = Number(variant.currentStock) || 0;
    if (stock > 0) {
      hasStock = true;
      totalStock += stock;
    }
    if ((Number(variant.averageCost) || 0) > 0 || (variant as any).lastMovementId) {
      hasCostHistory = true;
    }

    // Check stock movements
    const movQuery = query(
      collection(db, 'stockMovements'),
      where('userId', '==', user.uid),
      where('variantId', '==', variant.id),
      limit(1)
    );
    const movSnap = await getDocs(movQuery);
    if (!movSnap.empty) {
      hasMovements = true;
    }

    // Check audit logs
    const auditQuery = query(
      collection(db, 'auditLogs'),
      where('userId', '==', user.uid),
      where('entityId', '==', variant.id),
      limit(1)
    );
    const auditSnap = await getDocs(auditQuery);
    if (!auditSnap.empty) {
      hasMovements = true;
    }
  }

  const hasReferences = hasStock || hasCostHistory || hasMovements;
  let reason = '';

  if (hasStock) {
    reason = `Ce produit possède encore du stock en magasin (${totalStock} unité(s)).`;
  } else if (hasMovements) {
    reason = `Ce produit possède des mouvements de stock enregistrés dans l'historique (achats, ventes, réparations ou ajustements).`;
  } else if (hasCostHistory) {
    reason = `Ce produit possède un historique de valorisation et de coût moyen.`;
  }

  return {
    hasReferences,
    reason,
    variantCount: variants.length,
    productName: productData.name || 'Produit sans nom',
    hasStock,
    stockCount: totalStock,
    hasMovements,
    hasCostHistory
  };
};

/**
 * Safely archives a product and all of its variants.
 * Sets active: false on the product and all associated variants.
 * Preserves all historical records, purchases, sales, stock movements, and reports.
 */
export const archiveProduct = async (productId: string) => {
  const user = auth.currentUser;
  if (!user) throw new Error('User must be authenticated.');

  const productRef = doc(db, 'products', productId);
  const productDoc = await getDoc(productRef);
  if (!productDoc.exists()) throw new Error('Produit introuvable.');
  const productData = productDoc.data();
  if (productData.userId !== user.uid) throw new Error('Accès non autorisé.');

  const variantsQuery = query(
    collection(db, 'productVariants'),
    where('userId', '==', user.uid),
    where('productId', '==', productId)
  );
  const variantsSnap = await getDocs(variantsQuery);

  const batch = writeBatch(db);

  // Archive product document
  batch.update(productRef, {
    active: false,
    updatedAt: serverTimestamp()
  });

  // Archive all associated variants
  variantsSnap.docs.forEach(vDoc => {
    batch.update(vDoc.ref, {
      active: false,
      updatedAt: serverTimestamp()
    });
  });

  // Traceable audit log
  const auditRef = doc(collection(db, 'auditLogs'));
  batch.set(auditRef, {
    action: 'PRODUCT_ARCHIVE',
    entityType: 'product',
    entityId: productId,
    details: `Archivé: ${productData.name} (${variantsSnap.size} variante(s)) pour préserver l'historique`,
    userId: user.uid,
    createdAt: serverTimestamp()
  });

  await batch.commit();
};

/**
 * Reactivates an archived product and all of its variants.
 */
export const reactivateProduct = async (productId: string) => {
  const user = auth.currentUser;
  if (!user) throw new Error('User must be authenticated.');

  const productRef = doc(db, 'products', productId);
  const productDoc = await getDoc(productRef);
  if (!productDoc.exists()) throw new Error('Produit introuvable.');
  const productData = productDoc.data();
  if (productData.userId !== user.uid) throw new Error('Accès non autorisé.');

  const variantsQuery = query(
    collection(db, 'productVariants'),
    where('userId', '==', user.uid),
    where('productId', '==', productId)
  );
  const variantsSnap = await getDocs(variantsQuery);

  const batch = writeBatch(db);

  // Reactivate product
  batch.update(productRef, {
    active: true,
    updatedAt: serverTimestamp()
  });

  // Reactivate variants
  variantsSnap.docs.forEach(vDoc => {
    batch.update(vDoc.ref, {
      active: true,
      updatedAt: serverTimestamp()
    });
  });

  // Traceable audit log
  const auditRef = doc(collection(db, 'auditLogs'));
  batch.set(auditRef, {
    action: 'PRODUCT_REACTIVATE',
    entityType: 'product',
    entityId: productId,
    details: `Réactivé: ${productData.name} (${variantsSnap.size} variante(s))`,
    userId: user.uid,
    createdAt: serverTimestamp()
  });

  await batch.commit();
};

/**
 * Permanently deletes a product and all of its variants ONLY IF
 * there are NO historical references (no stock movements, no stock, no cost history).
 */
export const deleteProductPermanently = async (productId: string) => {
  const user = auth.currentUser;
  if (!user) throw new Error('User must be authenticated.');

  // Pre-check safety
  const check = await checkProductHistoricalReferences(productId);
  if (check.hasReferences) {
    throw new Error(
      `Ce produit ne peut pas être supprimé définitivement car il possède des références historiques (${check.reason}). Il doit être archivé.`
    );
  }

  const productRef = doc(db, 'products', productId);
  const productDoc = await getDoc(productRef);
  if (!productDoc.exists()) throw new Error('Produit introuvable.');
  const productData = productDoc.data();
  if (productData.userId !== user.uid) throw new Error('Accès non autorisé.');

  const variantsQuery = query(
    collection(db, 'productVariants'),
    where('userId', '==', user.uid),
    where('productId', '==', productId)
  );
  const variantsSnap = await getDocs(variantsQuery);

  const batch = writeBatch(db);

  // Delete product
  batch.delete(productRef);

  // Delete all variants
  variantsSnap.docs.forEach(vDoc => {
    batch.delete(vDoc.ref);
  });

  // Traceable audit log
  const auditRef = doc(collection(db, 'auditLogs'));
  batch.set(auditRef, {
    action: 'PRODUCT_DELETE',
    entityType: 'product',
    entityId: productId,
    details: `Supprimé définitivement: ${productData.name} (${variantsSnap.size} variante(s)) sans historique`,
    userId: user.uid,
    createdAt: serverTimestamp()
  });

  await batch.commit();
};

import { doc, collection, writeBatch, serverTimestamp } from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../lib/firebase';
import { Product, ProductVariant } from '../types';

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
      categoryId: productData.categoryId || null,
      brandId: productData.brandId || null,
      description: productData.description || '',
      imageUrl: productData.imageUrl || '',
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 2. Create Variant
    const variantRef = doc(collection(db, 'productVariants'));
    batch.set(variantRef, {
      productId: productRef.id,
      sku: variantData.sku,
      qualityId: variantData.qualityId || null,
      technologyId: variantData.technologyId || null,
      salePrice: variantData.salePrice,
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

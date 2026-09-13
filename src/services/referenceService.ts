import {
  collection,
  doc,
  setDoc,
  getDocs,
  query,
  where,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../lib/firebase';

export type ReferenceType = 'category' | 'brand' | 'quality' | 'technology';

export const REFERENCE_COLLECTIONS: Record<ReferenceType, string> = {
  category: 'categories',
  brand: 'brands',
  quality: 'qualityGrades',
  technology: 'technologies',
};

export const REFERENCE_LABELS: Record<
  ReferenceType,
  { singular: string; article: string; pronoun: string; placeholder: string }
> = {
  category: {
    singular: 'catégorie',
    article: 'une',
    pronoun: 'Cette catégorie',
    placeholder: 'Ex: Écrans, Connecteurs de charge, Batteries...',
  },
  brand: {
    singular: 'marque',
    article: 'une',
    pronoun: 'Cette marque',
    placeholder: 'Ex: Apple, Samsung, Xiaomi, Huawei...',
  },
  quality: {
    singular: 'qualité',
    article: 'une',
    pronoun: 'Cette qualité',
    placeholder: 'Ex: Original, OEM, Premium, Reconditionné...',
  },
  technology: {
    singular: 'technologie',
    article: 'une',
    pronoun: 'Cette technologie',
    placeholder: 'Ex: OLED, AMOLED, Incell, TFT, LCD...',
  },
};

// Default reference data sets
export const DEFAULT_CATEGORIES = ['Écrans', 'Batteries', 'Connecteurs', 'Caméras', 'Boutons', 'Nappes'];
export const DEFAULT_BRANDS = ['Apple', 'Samsung', 'Xiaomi', 'Huawei', 'Oppo', 'OnePlus'];
export const DEFAULT_QUALITIES = ['Original', 'Premium', 'OEM', 'Standard', 'Compatible'];
export const DEFAULT_TECHNOLOGIES = ['OLED', 'AMOLED', 'Incell', 'TFT', 'LCD'];

/**
 * Creates a new user-isolated reference option (category, brand, quality, technology).
 * Enforces:
 * - Current authenticated user ownership (userId: auth.currentUser.uid)
 * - Non-empty trimmed name
 * - Case-insensitive and whitespace-normalized duplicate check within the user's data
 */
export async function createReferenceOption(type: ReferenceType, rawName: string): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Utilisateur non authentifié.');
  }

  const trimmedName = rawName.trim().replace(/\s+/g, ' ');
  if (!trimmedName) {
    throw new Error('Le nom est requis et ne peut pas être vide.');
  }

  const colName = REFERENCE_COLLECTIONS[type];
  const meta = REFERENCE_LABELS[type];

  try {
    // 1. Check for duplicates in the current user's documents (case-insensitive)
    const q = query(collection(db, colName), where('userId', '==', user.uid));
    const snap = await getDocs(q);

    const duplicate = snap.docs.find((d) => {
      const existingName = (d.data().name || '').trim().replace(/\s+/g, ' ');
      return existingName.toLowerCase() === trimmedName.toLowerCase();
    });

    if (duplicate) {
      throw new Error(`${meta.pronoun} « ${duplicate.data().name} » existe déjà pour votre compte.`);
    }

    // 2. Create the document strictly isolated to this user
    const newDocRef = doc(collection(db, colName));
    await setDoc(newDocRef, {
      userId: user.uid,
      name: trimmedName,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return newDocRef.id;
  } catch (err: any) {
    // If it's already a formatted error, rethrow directly
    if (
      err.message &&
      (err.message.includes('existe déjà') ||
        err.message.includes('non authentifié') ||
        err.message.includes('requis'))
    ) {
      throw err;
    }
    console.error(`Error creating reference option in ${colName}:`, err);
    try {
      handleFirestoreError(err, OperationType.CREATE, colName);
    } catch {
      throw new Error(`Impossible de créer ${meta.article} ${meta.singular}. Veuillez réessayer.`);
    }
    throw err;
  }
}

/**
 * Seeds default reference data for an authenticated user if their lists are empty.
 * Ensures the user is never stuck with empty dropdowns.
 */
export async function ensureDefaultReferencesIfEmpty(userId: string): Promise<boolean> {
  if (!userId) return false;

  try {
    const catQuery = query(collection(db, 'categories'), where('userId', '==', userId));
    const brandQuery = query(collection(db, 'brands'), where('userId', '==', userId));
    const qualQuery = query(collection(db, 'qualityGrades'), where('userId', '==', userId));
    const techQuery = query(collection(db, 'technologies'), where('userId', '==', userId));

    const [catSnap, brandSnap, qualSnap, techSnap] = await Promise.all([
      getDocs(catQuery),
      getDocs(brandQuery),
      getDocs(qualQuery),
      getDocs(techQuery),
    ]);

    // If all collections already have data, nothing to seed
    if (!catSnap.empty && !brandSnap.empty && !qualSnap.empty && !techSnap.empty) {
      return false;
    }

    const batch = writeBatch(db);
    let itemsToAdd = 0;

    if (catSnap.empty) {
      DEFAULT_CATEGORIES.forEach((name) => {
        const ref = doc(collection(db, 'categories'));
        batch.set(ref, {
          userId,
          name,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        itemsToAdd++;
      });
    }

    if (brandSnap.empty) {
      DEFAULT_BRANDS.forEach((name) => {
        const ref = doc(collection(db, 'brands'));
        batch.set(ref, {
          userId,
          name,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        itemsToAdd++;
      });
    }

    if (qualSnap.empty) {
      DEFAULT_QUALITIES.forEach((name) => {
        const ref = doc(collection(db, 'qualityGrades'));
        batch.set(ref, {
          userId,
          name,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        itemsToAdd++;
      });
    }

    if (techSnap.empty) {
      DEFAULT_TECHNOLOGIES.forEach((name) => {
        const ref = doc(collection(db, 'technologies'));
        batch.set(ref, {
          userId,
          name,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        itemsToAdd++;
      });
    }

    if (itemsToAdd > 0) {
      await batch.commit();
      return true;
    }

    return false;
  } catch (err) {
    console.error('Failed to auto-seed default references:', err);
    return false;
  }
}

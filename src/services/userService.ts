import { db } from '../lib/firebase';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';

export interface UserProfile {
  uid: string;
  email: string | null;
  onboardingCompleted: boolean;
  fullName?: string;
  phone?: string;
  storeName?: string;
  storeAddress?: string;
  storeCity?: string;
  storeCountry?: string;
  currency?: string;
  timezone?: string;
  createdAt: any;
  updatedAt: any;
}

/**
 * Returns null only when Firestore confirms the profile document does not exist.
 * Network/permission failures are propagated so callers cannot mistake them for
 * a new user and silently create or approve a profile.
 */
export const getUserProfile = async (uid: string): Promise<UserProfile | null> => {
  const docRef = doc(db, 'users', uid);
  const docSnap = await getDoc(docRef);
  return docSnap.exists() ? (docSnap.data() as UserProfile) : null;
};

export const createUserProfile = async (uid: string, data: Partial<UserProfile>): Promise<void> => {
  const docRef = doc(db, 'users', uid);
  await setDoc(docRef, {
    ...data,
    uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }, { merge: true });
};

export const updateUserProfile = async (uid: string, data: Partial<UserProfile>): Promise<void> => {
  const docRef = doc(db, 'users', uid);
  await setDoc(docRef, {
    ...data,
    updatedAt: serverTimestamp(),
  }, { merge: true });
};

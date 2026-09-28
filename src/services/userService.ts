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

export const getUserProfile = async (uid: string): Promise<UserProfile | null> => {
  try {
    const docRef = doc(db, 'users', uid);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return docSnap.data() as UserProfile;
    }
    return null;
  } catch (error: any) {
    console.warn(`Firestore profile read warning for ${uid}:`, error?.message || error);
    return null;
  }
};

export const createUserProfile = async (uid: string, data: Partial<UserProfile>): Promise<void> => {
  try {
    const docRef = doc(db, 'users', uid);
    await setDoc(docRef, {
      ...data,
      uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }, { merge: true });
  } catch (error: any) {
    console.warn(`Firestore profile create warning for ${uid}:`, error?.message || error);
  }
};

export const updateUserProfile = async (uid: string, data: Partial<UserProfile>): Promise<void> => {
  try {
    const docRef = doc(db, 'users', uid);
    await setDoc(docRef, {
      ...data,
      updatedAt: serverTimestamp(),
    }, { merge: true });
  } catch (error: any) {
    console.warn(`Firestore profile update warning for ${uid}:`, error?.message || error);
  }
};

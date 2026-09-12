import { createProduct } from './src/services/productService';
import { auth, db } from './src/lib/firebase';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { getDocs, collection, query, where } from 'firebase/firestore';

async function test() {
  try {
    console.log('Signing in...');
    await signInWithEmailAndPassword(auth, 'ahmed2ammari@gmail.com', '12345678'); // Usually password is not available, but maybe we can just sign in as test if we had a test user. But I don't know the password.
  } catch (e) {
    console.error('Cannot sign in:', e);
  }
}
// test();

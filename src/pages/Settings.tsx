import { useTranslation } from 'react-i18next';
import { collection, doc, writeBatch, serverTimestamp } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { useState } from 'react';

export default function Settings() {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  const seedData = async () => {
    setLoading(true);
    setMessage('');
    try {
      const batch = writeBatch(db);

      // Product
      const productRef = doc(collection(db, 'products'));
      const userId = auth.currentUser?.uid;
      if (!userId) throw new Error('Not authenticated');

      batch.set(productRef, {
        userId,
        name: 'Samsung A52 Screen',
        type: 'SPARE_PART',
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Variants
      const variants = [
        { sku: 'SCR-A52-ORI', quality: 'Original', tech: 'AMOLED', cost: 3500, price: 6000 },
        { sku: 'SCR-A52-OEM', quality: 'OEM', tech: 'OLED', cost: 2000, price: 4000 },
        { sku: 'SCR-A52-PREM', quality: 'Premium', tech: 'OLED', cost: 1500, price: 3000 },
        { sku: 'SCR-A52-STD', quality: 'Standard', tech: 'Incell', cost: 800, price: 2000 },
      ];

      variants.forEach(v => {
        const variantRef = doc(collection(db, 'productVariants'));
        batch.set(variantRef, {
          userId,
          productId: productRef.id,
          sku: v.sku,
          purchasePrice: v.cost,
          sellingPrice: v.price,
          salePrice: v.price,
          averageCost: v.cost,
          currentStock: 10,
          minimumStock: 2,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      await batch.commit();
      setMessage('Données de démonstration générées avec succès !');
    } catch (err: any) {
      setMessage(`Erreur: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const seedReferenceData = async () => {
    setLoading(true);
    setMessage('');
    try {
      const userId = auth.currentUser?.uid;
      if (!userId) throw new Error('Not authenticated');

      const batch = writeBatch(db);

      const categories = ['Écrans', 'Batteries', 'Connecteurs', 'Caméras', 'Boutons', 'Nappes'];
      categories.forEach(name => {
        batch.set(doc(collection(db, 'categories')), { name, userId, active: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      });

      const brands = ['Apple', 'Samsung', 'Xiaomi', 'Huawei', 'Oppo', 'OnePlus'];
      brands.forEach(name => {
        batch.set(doc(collection(db, 'brands')), { name, userId, active: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      });

      const qualities = ['Original', 'Premium', 'OEM', 'Standard', 'Compatible'];
      qualities.forEach(name => {
        batch.set(doc(collection(db, 'qualityGrades')), { name, userId, active: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      });

      const technologies = ['OLED', 'AMOLED', 'Incell', 'TFT', 'LCD'];
      technologies.forEach(name => {
        batch.set(doc(collection(db, 'technologies')), { name, userId, active: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      });

      await batch.commit();
      setMessage('Données de référence générées avec succès !');
    } catch (err: any) {
      setMessage(`Erreur: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">{t('nav.settings')}</h1>
      
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
        <h2 className="text-lg font-bold text-slate-900 mb-4">Initialisation du Système</h2>
        <p className="text-sm text-slate-600 mb-4">
          Générer les listes de référence (Catégories, Marques, Qualités, Technologies) nécessaires pour la création de produits.
        </p>
        <button
          onClick={seedReferenceData}
          disabled={loading}
          className="bg-indigo-600 text-white px-4 py-2 rounded-md hover:bg-indigo-700 disabled:opacity-50 transition-colors mr-4"
        >
          {loading ? 'Génération...' : 'Initialiser Références'}
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
        <h2 className="text-lg font-bold text-slate-900 mb-4">Développement</h2>
        <p className="text-sm text-slate-600 mb-4">
          Générer des données de test (Produits et variantes avec stock) pour tester le système.
        </p>
        <button
          onClick={seedData}
          disabled={loading}
          className="bg-indigo-600 text-white px-4 py-2 rounded-md hover:bg-indigo-700 disabled:opacity-50 transition-colors"
        >
          {loading ? 'Génération...' : 'Générer données de test'}
        </button>
        {message && <p className="mt-4 text-sm font-medium text-slate-800">{message}</p>}
      </div>
    </div>
  );
}

for file in src/pages/sales/Sales.tsx src/pages/purchases/Purchases.tsx src/pages/repairs/Repairs.tsx src/pages/inventory/StockMovements.tsx; do
  sed -i "s/import { collection, query, orderBy, getDocs/import { collection, query, orderBy, getDocs, where/" $file
  sed -i "s/import { db } from/import { db, auth } from/" $file
  sed -i "s/const q = query(collection(db, '\([^']*\)'), orderBy('createdAt'/const userId = auth.currentUser?.uid;\n        if (!userId) return;\n        const q = query(collection(db, '\1'), where('userId', '==', userId), orderBy('createdAt'/" $file
done

# Fix Dashboard.tsx
sed -i "s/import { collection, query, getDocs } from/import { collection, query, getDocs, where } from/" src/pages/Dashboard.tsx
sed -i "s/import { db } from/import { db, auth } from/" src/pages/Dashboard.tsx
sed -i "s/getDocs(query(collection(db, 'repairs')))/getDocs(query(collection(db, 'repairs'), where('userId', '==', auth.currentUser?.uid)))/" src/pages/Dashboard.tsx
sed -i "s/getDocs(query(collection(db, 'sales')))/getDocs(query(collection(db, 'sales'), where('userId', '==', auth.currentUser?.uid)))/" src/pages/Dashboard.tsx

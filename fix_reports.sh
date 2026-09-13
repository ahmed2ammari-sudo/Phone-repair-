sed -i "s/import { db } from/import { db, auth } from/" src/services/reportService.ts

sed -i "s/const salesSnap = await getDocs(query(collection(db, 'sales'), where('status', '==', 'CONFIRMED')));/const userId = auth.currentUser?.uid;\n  if (!userId) throw new Error('Not authenticated');\n  const salesSnap = await getDocs(query(collection(db, 'sales'), where('userId', '==', userId), where('status', '==', 'CONFIRMED')));/" src/services/reportService.ts

sed -i "s/const repairsSnap = await getDocs(collection(db, 'repairs'));/const userId = auth.currentUser?.uid;\n  if (!userId) throw new Error('Not authenticated');\n  const repairsSnap = await getDocs(query(collection(db, 'repairs'), where('userId', '==', userId)));/" src/services/reportService.ts

sed -i "s/const variantsSnap = await getDocs(query(collection(db, 'productVariants'), where('active', '==', true)));/const userId = auth.currentUser?.uid;\n  if (!userId) throw new Error('Not authenticated');\n  const variantsSnap = await getDocs(query(collection(db, 'productVariants'), where('userId', '==', userId), where('active', '==', true)));/" src/services/reportService.ts

sed -i "s/const purchasesSnap = await getDocs(query(collection(db, 'purchases'), where('status', '==', 'CONFIRMED')));/const userId = auth.currentUser?.uid;\n  if (!userId) throw new Error('Not authenticated');\n  const purchasesSnap = await getDocs(query(collection(db, 'purchases'), where('userId', '==', userId), where('status', '==', 'CONFIRMED')));/" src/services/reportService.ts

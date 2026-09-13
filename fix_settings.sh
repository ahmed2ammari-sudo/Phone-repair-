sed -i "s/import { db } from/import { db, auth } from/" src/pages/Settings.tsx
sed -i "s/batch.set(productRef, {/const userId = auth.currentUser?.uid;\n      if (!userId) throw new Error('Not authenticated');\n\n      batch.set(productRef, {\n        userId,/" src/pages/Settings.tsx
sed -i "s/batch.set(variantRef, {/batch.set(variantRef, {\n          userId,/" src/pages/Settings.tsx
sed -i "s/{ name, active: true, createdAt: serverTimestamp()/{ name, userId, active: true, createdAt: serverTimestamp()/g" src/pages/Settings.tsx

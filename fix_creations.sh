sed -i "s/type: productData.type,/type: productData.type,\n      userId: auth.currentUser.uid,/" src/services/productService.ts
sed -i "s/sku: variantData.sku,/sku: variantData.sku,\n      userId: auth.currentUser.uid,/" src/services/productService.ts

sed -i "s/const newSupplierRef = await addDoc(collection(db, 'suppliers'), {/const newSupplierRef = await addDoc(collection(db, 'suppliers'), {\n          userId: auth.currentUser?.uid,/" src/pages/purchases/NewPurchase.tsx


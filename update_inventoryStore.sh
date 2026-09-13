cat src/store/inventoryStore.ts | \
sed -e "s/import { db } from '..\/lib\/firebase';/import { db, auth } from '..\/lib\/firebase';/" \
-e "s/initialize: () => void;/unsubscribers: Array<() => void>;\n  clear: () => void;\n  initialize: () => void;/" \
-e "s/error: null,/error: null,\n  unsubscribers: [],\n  clear: () => {\n    get().unsubscribers.forEach(unsub => unsub());\n    set({\n      products: [],\n      variants: [],\n      categories: [],\n      brands: [],\n      qualities: [],\n      technologies: [],\n      deviceModels: [],\n      suppliers: [],\n      loading: true,\n      initialized: false,\n      error: null,\n      unsubscribers: []\n    });\n  },/" \
-e "s/if (get().initialized) return;/if (get().initialized) return;\n    const userId = auth.currentUser?.uid;\n    if (!userId) { set({ error: 'Not authenticated' }); return; }/" \
-e "s/where('active'/where('userId', '==', userId), where('active'/g" \
-e "s/collection(db, 'categories')/query(collection(db, 'categories'), where('userId', '==', userId))/" \
-e "s/collection(db, 'brands')/query(collection(db, 'brands'), where('userId', '==', userId))/" \
-e "s/collection(db, 'qualityGrades')/query(collection(db, 'qualityGrades'), where('userId', '==', userId))/" \
-e "s/collection(db, 'technologies')/query(collection(db, 'technologies'), where('userId', '==', userId))/" \
-e "s/const unsubProducts =/const unsubs = [];\n    unsubs.push(/" \
-e "s/    );        const unsubVariants =/    ));\n    unsubs.push(/" \
-e "s/    );        const unsubCategories =/    ));\n    unsubs.push(/" \
-e "s/    );    const unsubBrands =/    ));\n    unsubs.push(/" \
-e "s/    );    const unsubQualities =/    ));\n    unsubs.push(/" \
-e "s/    );    const unsubTechnologies =/    ));\n    unsubs.push(/" \
-e "s/    );        const unsubSuppliers =/    ));\n    unsubs.push(/" \
-e "s/    );    \/\/ Note: in a real app/    ));\n    set({ unsubscribers: unsubs });\n    \/\/ Note: in a real app/" \
> src/store/inventoryStore_new.ts

import { doc, runTransaction, collection, serverTimestamp, getDocs } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';

export interface PurchaseData {
  supplierId: string;
  referenceNumber: string;
  notes?: string;
  subtotal: number;
  total: number;
}

export interface PurchaseItemData {
  variantId: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
}

export async function cancelPurchase(purchaseId: string, reason: string = 'Annulation d\'achat') {
  if (!auth.currentUser) throw new Error('Not authenticated');
  const userId = auth.currentUser.uid;

  // 1. Fetch items outside transaction
  const itemsSnap = await getDocs(collection(db, `purchases/${purchaseId}/items`));
  const items = itemsSnap.docs.map(d => ({ id: d.id, ...d.data() } as PurchaseItemData & { id: string }));

  await runTransaction(db, async (transaction) => {
    // 2. Read Purchase
    const purchaseRef = doc(db, 'purchases', purchaseId);
    const purchaseDoc = await transaction.get(purchaseRef);
    if (!purchaseDoc.exists()) throw new Error('Purchase not found');
    const purchaseData = purchaseDoc.data()!;

    if (purchaseData.status === 'CANCELLED') {
      throw new Error('Purchase is already cancelled');
    }

    // 3. Read Variants
    const variantRefs = items.map(item => doc(db, 'productVariants', item.variantId));
    const variantDocs = await Promise.all(variantRefs.map(ref => transaction.get(ref)));

    // 4. Process Reversals
    for (let i = 0; i < items.length; i++) {
      const item = items[i] as any;
      const variantDoc = variantDocs[i];
      
      if (!variantDoc.exists()) continue; 
      
      const variantData = variantDoc.data()!;
      const currentStock = variantData.currentStock || 0;
      const restoredStock = currentStock - item.quantity;
      
      if (restoredStock < 0) {
        throw new Error(`Cannot cancel purchase: Stock for ${item.variantId} would become negative.`);
      }

      // Restore WAC
      const totalCurrentValue = currentStock * (variantData.averageCost || 0);
      const reversedValue = item.quantity * item.unitCost;
      const newAverageCost = restoredStock > 0 ? (totalCurrentValue - reversedValue) / restoredStock : 0;

      // Create Reversal Movement
      const movementRef = doc(collection(db, 'stockMovements'));
      
      transaction.update(variantDoc.ref, {
        currentStock: restoredStock,
        averageCost: newAverageCost >= 0 ? newAverageCost : 0,
        updatedAt: serverTimestamp(),
        lastMovementId: movementRef.id
      });

      transaction.set(movementRef, {
        variantId: item.variantId,
        movementType: 'REVERSAL',
        quantity: -item.quantity,
        unitCost: item.unitCost, 
        referenceType: 'PURCHASE_CANCEL',
        referenceId: purchaseId,
        reason: reason,
        createdAt: serverTimestamp(),
        userId
      });
      
      // Create Audit Log
      const auditRef = doc(collection(db, 'auditLogs'));
      transaction.set(auditRef, {
        action: 'STOCK_PURCHASE_REVERSAL',
        entityType: 'productVariant',
        entityId: item.variantId,
        details: `Stock -${item.quantity} via Purchase Cancellation ${purchaseData.purchaseNumber}`,
        createdAt: serverTimestamp(),
        userId
      });
    }

    // 5. Update Purchase Status
    transaction.update(purchaseRef, {
      status: 'CANCELLED',
      updatedAt: serverTimestamp(),
      cancelReason: reason
    });
  });
}

export async function confirmPurchase(purchaseData: PurchaseData, items: PurchaseItemData[]) {
  if (!auth.currentUser) throw new Error('Not authenticated');
  const userId = auth.currentUser.uid;

  await runTransaction(db, async (transaction) => {
    // 1. Generate Purchase ID
    const purchaseRef = doc(collection(db, 'purchases'));
    const purchaseId = purchaseRef.id;

    // We need to read all variants to get their current stock and average cost
    const variantRefs = items.map(item => doc(db, 'productVariants', item.variantId));
    const variantDocs = await Promise.all(variantRefs.map(ref => transaction.get(ref)));

    // Ensure all variants exist
    variantDocs.forEach((doc, index) => {
      if (!doc.exists()) {
        throw new Error(`Variant ${items[index].variantId} does not exist.`);
      }
    });

    // 2. Create Purchase Document
    const purchaseNumber = `PUR-${Date.now()}`;
    transaction.set(purchaseRef, {
      ...purchaseData,
      purchaseNumber,
      purchaseDate: serverTimestamp(),
      status: 'CONFIRMED',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      userId,
    });

    // 3. Process Items & Update Stock
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const variantDoc = variantDocs[i];
      const variantData = variantDoc.data()!;

      // Create Purchase Item
      const itemRef = doc(collection(db, `purchases/${purchaseId}/items`));
      transaction.set(itemRef, {
        ...item,
        purchaseId
      });

      const currentStock = variantData.currentStock || 0;
      const currentAverageCost = variantData.averageCost || 0;

      // Calculate new weighted average cost
      const totalCurrentValue = currentStock * currentAverageCost;
      const newPurchaseValue = item.quantity * item.unitCost;
      const newStock = currentStock + item.quantity;
      const newAverageCost = newStock > 0 ? (totalCurrentValue + newPurchaseValue) / newStock : 0;

      // Create Stock Movement
      const movementRef = doc(collection(db, 'stockMovements'));

      // Update Variant
      transaction.update(variantDoc.ref, {
        currentStock: newStock,
        averageCost: newAverageCost,
        updatedAt: serverTimestamp(),
        lastMovementId: movementRef.id
      });

      transaction.set(movementRef, {
        variantId: item.variantId,
        movementType: 'PURCHASE',
        quantity: item.quantity,
        unitCost: item.unitCost,
        referenceType: 'PURCHASE',
        referenceId: purchaseId,
        reason: 'Purchase Receipt',
        createdAt: serverTimestamp(),
        userId
      });
      
      // Create Audit Log
      const auditRef = doc(collection(db, 'auditLogs'));
      transaction.set(auditRef, {
        action: 'STOCK_PURCHASE',
        entityType: 'productVariant',
        entityId: item.variantId,
        details: `Stock +${item.quantity} via Purchase ${purchaseNumber}`,
        createdAt: serverTimestamp(),
        userId
      });
    }
  });
}

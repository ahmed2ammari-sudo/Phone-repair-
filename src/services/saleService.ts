import { doc, runTransaction, collection, serverTimestamp, getDocs } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';

export interface SaleData {
  notes?: string;
  subtotal: number;
  total: number;
}

export interface SaleItemData {
  variantId: string;
  quantity: number;
  unitPrice: number;
}

export async function cancelSale(saleId: string, reason: string = 'Annulation de vente') {
  if (!auth.currentUser) throw new Error('Not authenticated');
  const userId = auth.currentUser.uid;

  // 1. Fetch items outside transaction
  const itemsSnap = await getDocs(collection(db, `sales/${saleId}/items`));
  const items = itemsSnap.docs.map(d => ({ id: d.id, ...d.data() } as SaleItemData & { id: string; unitCost: number }));

  await runTransaction(db, async (transaction) => {
    // 2. Read Sale
    const saleRef = doc(db, 'sales', saleId);
    const saleDoc = await transaction.get(saleRef);
    if (!saleDoc.exists()) throw new Error('Sale not found');
    const saleData = saleDoc.data()!;

    if (saleData.status === 'CANCELLED') {
      throw new Error('Sale is already cancelled');
    }

    // 3. Read Variants
    const variantRefs = items.map(item => doc(db, 'productVariants', item.variantId));
    const variantDocs = await Promise.all(variantRefs.map(ref => transaction.get(ref)));

    // 4. Process Reversals
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const variantDoc = variantDocs[i];
      
      if (!variantDoc.exists()) continue; // If variant was somehow deleted, skip or handle
      
      const variantData = variantDoc.data()!;
      const currentStock = variantData.currentStock || 0;
      const restoredStock = currentStock + item.quantity;

      // Restore Stock (Do not change averageCost on sale reversal, as the items were removed at the WAC of that time. 
      // Re-entering them should ideally re-enter at that historical cost to balance, or just use current WAC. 
      // Standard practice: reversing a sale puts it back at current WAC or historical. We will just restore stock quantity. 
      // To strictly balance inventory value, we should recalculate WAC by adding the historical cost back.
      const totalCurrentValue = currentStock * (variantData.averageCost || 0);
      const restoredValue = item.quantity * item.unitCost; // historical cost
      const newAverageCost = restoredStock > 0 ? (totalCurrentValue + restoredValue) / restoredStock : 0;

      // Create Reversal Movement
      const movementRef = doc(collection(db, 'stockMovements'));

      transaction.update(variantDoc.ref, {
        currentStock: restoredStock,
        averageCost: newAverageCost,
        updatedAt: serverTimestamp(),
        lastMovementId: movementRef.id
      });

      transaction.set(movementRef, {
        variantId: item.variantId,
        movementType: 'REVERSAL',
        quantity: item.quantity,
        unitCost: item.unitCost, // Historical cost
        referenceType: 'SALE_CANCEL',
        referenceId: saleId,
        reason: reason,
        createdAt: serverTimestamp(),
        userId
      });
      
      // Create Audit Log
      const auditRef = doc(collection(db, 'auditLogs'));
      transaction.set(auditRef, {
        action: 'STOCK_SALE_REVERSAL',
        entityType: 'productVariant',
        entityId: item.variantId,
        details: `Stock +${item.quantity} via Sale Cancellation ${saleData.saleNumber}`,
        createdAt: serverTimestamp(),
        userId
      });
    }

    // 5. Update Sale Status
    transaction.update(saleRef, {
      status: 'CANCELLED',
      updatedAt: serverTimestamp(),
      cancelReason: reason
    });
  });
}

export async function confirmSale(saleData: SaleData, items: SaleItemData[]) {
  if (!auth.currentUser) throw new Error('Not authenticated');
  const userId = auth.currentUser.uid;

  await runTransaction(db, async (transaction) => {
    // 1. Read current stock and costs
    const variantRefs = items.map(item => doc(db, 'productVariants', item.variantId));
    const variantDocs = await Promise.all(variantRefs.map(ref => transaction.get(ref)));

    let totalCost = 0;
    let totalProfit = 0;

    const itemsWithCostAndProfit = items.map((item, index) => {
      const variantDoc = variantDocs[index];
      if (!variantDoc.exists()) {
        throw new Error(`Variant ${item.variantId} not found.`);
      }
      
      const variantData = variantDoc.data()!;
      const currentStock = variantData.currentStock || 0;
      
      if (currentStock < item.quantity) {
        throw new Error(`Stock insuffisant. Variant ${variantData.sku} has only ${currentStock} in stock, tried to sell ${item.quantity}.`);
      }

      const unitCost = variantData.averageCost || 0;
      const totalItemCost = unitCost * item.quantity;
      const totalItemRevenue = item.unitPrice * item.quantity;
      const itemProfit = totalItemRevenue - totalItemCost;

      totalCost += totalItemCost;
      totalProfit += itemProfit;

      return {
        ...item,
        unitCost,
        total: totalItemRevenue,
        profit: itemProfit,
        newStock: currentStock - item.quantity,
        sku: variantData.sku
      };
    });

    // 2. Generate Sale ID
    const saleRef = doc(collection(db, 'sales'));
    const saleId = saleRef.id;
    const saleNumber = `SALE-${Date.now()}`;

    // 3. Create Sale Document
    transaction.set(saleRef, {
      ...saleData,
      saleNumber,
      saleDate: serverTimestamp(),
      status: 'CONFIRMED',
      totalCost,
      totalProfit,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      userId,
    });

    // 4. Process Items & Update Stock
    for (let i = 0; i < itemsWithCostAndProfit.length; i++) {
      const item = itemsWithCostAndProfit[i];
      const variantRef = variantDocs[i].ref;

      // Create Sale Item
      const itemRef = doc(collection(db, `sales/${saleId}/items`));
      transaction.set(itemRef, {
        saleId,
        variantId: item.variantId,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        unitCost: item.unitCost,
        total: item.total,
        profit: item.profit
      });

      // Create Stock Movement
      const movementRef = doc(collection(db, 'stockMovements'));
      
      // Update Variant Stock
      transaction.update(variantRef, {
        currentStock: item.newStock,
        updatedAt: serverTimestamp(),
        lastMovementId: movementRef.id
      });

      transaction.set(movementRef, {
        variantId: item.variantId,
        movementType: 'SALE',
        quantity: -item.quantity,
        unitCost: item.unitCost, // Snapshot historical cost
        referenceType: 'SALE',
        referenceId: saleId,
        reason: 'Sale',
        createdAt: serverTimestamp(),
        userId
      });
      
      // Create Audit Log
      const auditRef = doc(collection(db, 'auditLogs'));
      transaction.set(auditRef, {
        action: 'STOCK_SALE',
        entityType: 'productVariant',
        entityId: item.variantId,
        details: `Stock -${item.quantity} via Sale ${saleNumber} for SKU ${item.sku}`,
        createdAt: serverTimestamp(),
        userId
      });
    }
  });
}

import { doc, runTransaction, collection, serverTimestamp } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';

export interface RepairData {
  deviceBrand: string;
  deviceModel: string;
  imei?: string;
  serialNumber?: string;
  deviceCondition?: string;
  accessoriesReceived?: string;
  problemReported: string;
  diagnosis?: string;
  workPerformed?: string;
  notes?: string;
  repairPrice: number;
}

export interface RepairPartUsage {
  variantId: string;
  quantity: number;
}

export async function createNewRepair(repairData: RepairData) {
  if (!auth.currentUser) throw new Error('Not authenticated');
  const userId = auth.currentUser.uid;

  const repairRef = doc(collection(db, 'repairs'));
  const repairNumber = `REP-${Date.now()}`;

  // In a real scenario, this might just be a setDoc instead of transaction if no parts are used at creation
  await runTransaction(db, async (transaction) => {
    transaction.set(repairRef, {
      ...repairData,
      repairNumber,
      status: 'NEW',
      partsCost: 0,
      profit: repairData.repairPrice,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      userId
    });
  });
  
  return repairRef.id;
}

export async function consumeRepairPart(repairId: string, partUsage: RepairPartUsage) {
  if (!auth.currentUser) throw new Error('Not authenticated');
  const userId = auth.currentUser.uid;

  await runTransaction(db, async (transaction) => {
    // 1. Read the Repair
    const repairRef = doc(db, 'repairs', repairId);
    const repairDoc = await transaction.get(repairRef);
    if (!repairDoc.exists()) throw new Error('Repair not found');
    const repairData = repairDoc.data()!;

    // 2. Read the Variant
    const variantRef = doc(db, 'productVariants', partUsage.variantId);
    const variantDoc = await transaction.get(variantRef);
    if (!variantDoc.exists()) throw new Error('Variant not found');
    
    const variantData = variantDoc.data()!;
    const currentStock = variantData.currentStock || 0;
    
    if (currentStock < partUsage.quantity) {
      throw new Error(`Stock insuffisant. Variant ${variantData.sku} has only ${currentStock} in stock.`);
    }

    // 3. Snapshot cost
    const unitCost = variantData.averageCost || 0;
    const totalCost = unitCost * partUsage.quantity;
    
    const newStock = currentStock - partUsage.quantity;
    const newRepairPartsCost = (repairData.partsCost || 0) + totalCost;
    const newRepairProfit = (repairData.repairPrice || 0) - newRepairPartsCost;

    // 4. Update Repair financials
    transaction.update(repairRef, {
      partsCost: newRepairPartsCost,
      profit: newRepairProfit,
      updatedAt: serverTimestamp(),
    });

    // 5. Create Repair Part record
    const repairPartRef = doc(collection(db, `repairs/${repairId}/parts`));
    transaction.set(repairPartRef, {
      repairId,
      variantId: partUsage.variantId,
      quantity: partUsage.quantity,
      unitCost,
      totalCost
    });

    // 7. Create Stock Movement
    const movementRef = doc(collection(db, 'stockMovements'));
    
    // 6. Update Variant Stock
    transaction.update(variantRef, {
      currentStock: newStock,
      updatedAt: serverTimestamp(),
      lastMovementId: movementRef.id
    });

    transaction.set(movementRef, {
      variantId: partUsage.variantId,
      movementType: 'REPAIR_USAGE',
      quantity: -partUsage.quantity,
      unitCost,
      referenceType: 'REPAIR',
      referenceId: repairId,
      reason: 'Part consumed for repair',
      createdAt: serverTimestamp(),
      userId
    });
    
    // 8. Create Audit Log
    const auditRef = doc(collection(db, 'auditLogs'));
    transaction.set(auditRef, {
      action: 'STOCK_REPAIR_USAGE',
      entityType: 'productVariant',
      entityId: partUsage.variantId,
      details: `Stock -${partUsage.quantity} via Repair ${repairData.repairNumber}`,
      createdAt: serverTimestamp(),
      userId
    });
  });
}

import { collection, getDocs, query, where, orderBy } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { useInventoryStore } from '../store/inventoryStore';

export async function generateSalesReport() {
  const userId = auth.currentUser?.uid;
  if (!userId) throw new Error('Not authenticated');
  const salesSnap = await getDocs(query(collection(db, 'sales'), where('userId', '==', userId), where('status', '==', 'CONFIRMED')));
  let totalRevenue = 0;
  let totalCost = 0;
  let totalProfit = 0;
  const count = salesSnap.size;

  salesSnap.forEach(doc => {
    const data = doc.data();
    totalRevenue += data.total || 0;
    totalCost += data.totalCost || 0;
    totalProfit += data.totalProfit || 0;
  });

  return { totalRevenue, totalCost, totalProfit, count };
}

export async function generateRepairsReport() {
  const userId = auth.currentUser?.uid;
  if (!userId) throw new Error('Not authenticated');
  const repairsSnap = await getDocs(query(collection(db, 'repairs'), where('userId', '==', userId)));
  let totalRevenue = 0;
  let totalPartsCost = 0;
  let totalProfit = 0;
  
  let newCount = 0;
  let inProgressCount = 0;
  let deliveredCount = 0;

  repairsSnap.forEach(doc => {
    const data = doc.data();
    totalRevenue += data.repairPrice || 0;
    totalPartsCost += data.partsCost || 0;
    totalProfit += data.profit || 0;
    
    if (data.status === 'NEW') newCount++;
    else if (data.status === 'DELIVERED') deliveredCount++;
    else inProgressCount++;
  });

  return { totalRevenue, totalPartsCost, totalProfit, count: repairsSnap.size, statusCounts: { NEW: newCount, IN_PROGRESS: inProgressCount, DELIVERED: deliveredCount } };
}

export async function generateInventoryReport() {
  const userId = auth.currentUser?.uid;
  if (!userId) throw new Error('Not authenticated');
  const variantsSnap = await getDocs(query(collection(db, 'productVariants'), where('userId', '==', userId), where('active', '==', true)));
  let totalStockValue = 0;
  let totalItems = 0;
  let outOfStockCount = 0;
  let lowStockCount = 0;

  variantsSnap.forEach(doc => {
    const data = doc.data();
    const stock = data.currentStock || 0;
    const cost = data.averageCost || 0;
    const minStock = data.minimumStock || 0;
    
    totalStockValue += (stock * cost);
    totalItems += stock;
    
    if (stock <= 0) outOfStockCount++;
    else if (stock <= minStock) lowStockCount++;
  });

  return { totalStockValue, totalItems, outOfStockCount, lowStockCount, count: variantsSnap.size };
}

export async function generateProfitReport() {
  const sales = await generateSalesReport();
  const repairs = await generateRepairsReport();
  
  const userId = auth.currentUser?.uid;
  if (!userId) throw new Error('Not authenticated');
  const purchasesSnap = await getDocs(query(collection(db, 'purchases'), where('userId', '==', userId), where('status', '==', 'CONFIRMED')));
  let totalPurchases = 0;
  purchasesSnap.forEach(d => {
    totalPurchases += d.data().total || 0;
  });

  const overallRevenue = sales.totalRevenue + repairs.totalRevenue;
  const overallCost = sales.totalCost + repairs.totalPartsCost;
  const overallProfit = sales.totalProfit + repairs.totalProfit;

  return { overallRevenue, overallCost, overallProfit, totalPurchases };
}

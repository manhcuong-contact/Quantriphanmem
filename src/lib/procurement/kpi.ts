import type { SeedDataset } from '@/data/seed';
import { calculateReorder } from './inventory-math';
import { getExpiringBatchesAlert } from './fefo';
import { calculateDrinkIngredientCost, type DrinkCostBreakdown } from './recipes';

export interface KpiSummary {
  belowReorderPointCount: number;
  belowReorderSkus: string[];
  budgetUtilizationPct: number;
  avgProposalToApprovalHours: number;
  onTimeDeliveryPct: number;
  threeWayMatchPassPct: number;
  aiFirstPassApprovalPct: number;
  wasteAndExpiryPct: number;
  avgDaysOfInventory: number;
  stockoutCount: number;
  avgIngredientCostPerCupVnd: number;
  drinkCosts: DrinkCostBreakdown[];
  dailyConsumptionSeries: { date: string; totalQty: number }[];
  departmentBudgets: {
    departmentId: string;
    departmentName: string;
    allocatedVnd: number;
    reservedVnd: number;
    spentVnd: number;
    availableVnd: number;
  }[];
  expiringSoonCount: number;
  expiredCount: number;
}

/**
 * Tính toán đầy đủ 10 KPI quản trị chuỗi cung ứng của MC Coffe.
 */
export function computeKpiSummary(seed: SeedDataset): KpiSummary {
  const belowReorderSkus: string[] = [];
  let totalDaysOfInventory = 0;
  let countedProductsForDays = 0;

  for (const product of seed.products) {
    const inv = seed.inventory.find((i) => i.productId === product.id);
    const sp =
      seed.supplierProducts.find(
        (s) => s.productId === product.id && s.supplierId === product.defaultSupplierId
      ) ?? seed.supplierProducts.find((s) => s.productId === product.id);

    if (!inv || !sp) continue;

    const calc = calculateReorder({
      product,
      qtyOnHand: inv.qtyOnHand,
      qtyOnOrder: inv.qtyOnOrder,
      salesHistory: seed.salesHistory,
      referenceDate: seed.referenceDate,
      leadTimeDays: sp.leadTimeDays,
      moq: sp.moq,
      unitPriceVnd: sp.unitPriceVnd,
    });

    if (calc.shouldOrder) {
      belowReorderSkus.push(product.sku);
    }

    if (calc.baseDailyMean > 0) {
      totalDaysOfInventory += inv.qtyOnHand / calc.baseDailyMean;
      countedProductsForDays++;
    }
  }

  // 2. Tỷ lệ sử dụng ngân sách tháng hiện tại
  const currentBudgets = seed.budgets.filter((b) => b.fiscalMonth === seed.currentMonth);
  const totalAllocated = currentBudgets.reduce((s, b) => s + b.allocatedVnd, 0);
  const totalCommitted = currentBudgets.reduce((s, b) => s + b.reservedVnd + b.spentVnd, 0);
  const budgetUtilizationPct =
    totalAllocated > 0 ? Number(((totalCommitted / totalAllocated) * 100).toFixed(1)) : 0;

  // 3. Thời gian trung bình từ đề xuất đến duyệt (giờ)
  const approvedPOs = seed.purchaseOrders.filter((p) => p.approvedAt && p.createdAt);
  let avgProposalToApprovalHours = 0;
  if (approvedPOs.length > 0) {
    const totalHours = approvedPOs.reduce((sum, po) => {
      const ms = new Date(po.approvedAt!).getTime() - new Date(po.createdAt).getTime();
      return sum + Math.max(0, ms / 3_600_000);
    }, 0);
    avgProposalToApprovalHours = Number((totalHours / approvedPOs.length).toFixed(1));
  }

  // 4. Tỷ lệ giao đúng hạn (%)
  const activeSuppliers = seed.suppliers.filter((s) => s.isActive);
  const onTimeDeliveryPct =
    activeSuppliers.length > 0
      ? Number(
          (
            (activeSuppliers.reduce((s, sup) => s + sup.onTimeRate, 0) /
              activeSuppliers.length) *
            100
          ).toFixed(1)
        )
      : 0;

  // 5. Tỷ lệ đơn khớp 3 bên (%)
  const totalInvoices = seed.invoices.length;
  const matchedInvoices = seed.invoices.filter(
    (inv) => inv.status === 'matched' || inv.status === 'approved_for_payment' || inv.status === 'paid'
  ).length;
  const threeWayMatchPassPct =
    totalInvoices > 0 ? Number(((matchedInvoices / totalInvoices) * 100).toFixed(1)) : 100;

  // 6. Tỷ lệ đề xuất AI được duyệt không cần sửa (%)
  const aiApprovedOrActive = seed.purchaseOrders.filter(
    (p) =>
      p.isAiGenerated &&
      ['approved', 'sent', 'partially_received', 'received', 'reconciled', 'paid'].includes(
        p.status
      )
  );
  const aiTotal = seed.purchaseOrders.filter((p) => p.isAiGenerated).length;
  const aiWithoutEdit = aiApprovedOrActive.filter((p) => !p.aiModifiedByHuman).length;
  const aiFirstPassApprovalPct =
    aiTotal > 0 ? Number(((aiWithoutEdit / aiTotal) * 100).toFixed(1)) : 100;

  // 7. Tỷ lệ hao hụt và hết hạn (%)
  const totalWastedQty = seed.wasteLogs.reduce((s, w) => s + w.qtyWasted, 0);
  const totalReceiptQty = seed.stockMovements
    .filter((m) => m.movementType === 'receipt' && m.qtyDelta > 0)
    .reduce((s, m) => s + m.qtyDelta, 0);
  const wasteAndExpiryPct =
    totalReceiptQty > 0 ? Number(((totalWastedQty / totalReceiptQty) * 100).toFixed(2)) : 0;

  // 8. Số ngày tồn kho trung bình
  const avgDaysOfInventory =
    countedProductsForDays > 0
      ? Number((totalDaysOfInventory / countedProductsForDays).toFixed(1))
      : 0;

  // 9. Số lần hết hàng (tồn kho = 0)
  const stockoutCount = seed.inventory.filter((i) => i.qtyOnHand <= 0).length;

  // 10. Giá vốn nguyên liệu mỗi ly
  const drinkCosts = calculateDrinkIngredientCost(
    seed.recipes,
    seed.products,
    seed.supplierProducts
  );
  const avgIngredientCostPerCupVnd =
    drinkCosts.length > 0
      ? Math.round(
          drinkCosts.reduce((s, d) => s + d.ingredientCostVnd, 0) / drinkCosts.length
        )
      : 0;

  // Chuỗi tiêu thụ 14 ngày gần nhất cho biểu đồ SVG
  const byDate = new Map<string, number>();
  for (const row of seed.salesHistory) {
    byDate.set(row.saleDate, (byDate.get(row.saleDate) ?? 0) + row.qtyConsumed);
  }
  const dailyConsumptionSeries = Array.from(byDate.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-14)
    .map(([date, totalQty]) => ({ date, totalQty: Number(totalQty.toFixed(1)) }));

  const departmentBudgets = currentBudgets.map((b) => {
    const dept = seed.departments.find((d) => d.id === b.departmentId);
    return {
      departmentId: b.departmentId,
      departmentName: dept?.name ?? b.departmentId,
      allocatedVnd: b.allocatedVnd,
      reservedVnd: b.reservedVnd,
      spentVnd: b.spentVnd,
      availableVnd: b.allocatedVnd - b.reservedVnd - b.spentVnd,
    };
  });

  const alerts = getExpiringBatchesAlert(seed.productBatches, seed.referenceDate, 7);

  return {
    belowReorderPointCount: belowReorderSkus.length,
    belowReorderSkus,
    budgetUtilizationPct,
    avgProposalToApprovalHours,
    onTimeDeliveryPct,
    threeWayMatchPassPct,
    aiFirstPassApprovalPct,
    wasteAndExpiryPct,
    avgDaysOfInventory,
    stockoutCount,
    avgIngredientCostPerCupVnd,
    drinkCosts,
    dailyConsumptionSeries,
    departmentBudgets,
    expiringSoonCount: alerts.filter((a) => a.severity === 'expiring_soon').length,
    expiredCount: alerts.filter((a) => a.severity === 'expired').length,
  };
}

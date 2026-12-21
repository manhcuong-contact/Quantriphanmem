import { describe, expect, it } from 'vitest';
import { buildSeedDataset, SCENARIO_CATALOG } from '@/data/seed';
import { addDaysVN } from '@/lib/timezone';

describe('Giai đoạn 1: Toàn vẹn dữ liệu mẫu MC Coffe', () => {
  const seed = buildSeedDataset(new Date('2026-12-15T03:00:00Z')); // 10:00 Asia/Ho_Chi_Minh

  it('có đủ 2 phòng ban, 6 vai trò người dùng, 6 cửa hàng, 6 nhà cung cấp, 20 mặt hàng', () => {
    expect(seed.departments).toHaveLength(2);
    expect(seed.users.map((u) => u.role).sort()).toEqual([
      'accountant',
      'admin',
      'buyer',
      'director',
      'operator',
      'warehouse',
    ]);
    expect(seed.stores).toHaveLength(6);
    expect(seed.suppliers).toHaveLength(6);
    expect(seed.products).toHaveLength(20);
    expect(seed.inventory).toHaveLength(20);
  });

  it('mọi số tiền VND đều là số nguyên dương/không âm và ngân sách có đủ 2 tháng x 2 phòng ban', () => {
    expect(seed.budgets).toHaveLength(4);
    for (const b of seed.budgets) {
      expect(Number.isInteger(b.allocatedVnd)).toBe(true);
      expect(Number.isInteger(b.reservedVnd)).toBe(true);
      expect(Number.isInteger(b.spentVnd)).toBe(true);
      expect(b.allocatedVnd - b.reservedVnd - b.spentVnd).toBeGreaterThanOrEqual(0);
    }
    for (const sp of seed.supplierProducts) {
      expect(Number.isInteger(sp.unitPriceVnd)).toBe(true);
      expect(sp.unitPriceVnd).toBeGreaterThan(0);
    }
  });

  it('tổng stock_movements khởi tạo khớp chính xác tồn kho inventory', () => {
    for (const inv of seed.inventory) {
      const sumDelta = seed.stockMovements
        .filter((m) => m.productId === inv.productId)
        .reduce((acc, m) => acc + m.qtyDelta, 0);
      expect(sumDelta).toBe(inv.qtyOnHand);
    }
  });

  it('có lô hàng sắp hết hạn trong vòng 7 ngày để cảnh báo FEFO', () => {
    const sevenDaysLater = addDaysVN(seed.referenceDate, 7);
    const expiringSoon = seed.productBatches.filter(
      (b) => b.expiryDate <= sevenDaysLater && b.qtyRemaining > 0
    );
    expect(expiringSoon.length).toBeGreaterThanOrEqual(2);
  });

  it('có 90 ngày lịch sử bán cho sản phẩm chuẩn và < 14 ngày cho sản phẩm mới (Tình huống 4)', () => {
    const matcha = seed.products.find((p) => p.sku === 'PW-MAT-09')!;
    const syrupTet = seed.products.find((p) => p.sku === 'SY-TET-08')!;

    const matchaDates = new Set(
      seed.salesHistory.filter((s) => s.productId === matcha.id).map((s) => s.saleDate)
    );
    const syrupTetDates = new Set(
      seed.salesHistory.filter((s) => s.productId === syrupTet.id).map((s) => s.saleDate)
    );

    expect(matchaDates.size).toBe(90);
    expect(syrupTetDates.size).toBeLessThan(14);
    expect(syrupTetDates.size).toBeGreaterThan(0);
  });

  it('phủ đủ 7 tình huống nghiệp vụ bắt buộc', () => {
    expect(SCENARIO_CATALOG).toHaveLength(7);

    // Tình huống 3: Matcha chỉ có 1 nhà cung cấp
    const matcha = seed.products.find((p) => p.sku === 'PW-MAT-09')!;
    const matchaSuppliers = seed.supplierProducts.filter((sp) => sp.productId === matcha.id);
    expect(matchaSuppliers).toHaveLength(1);

    // Tình huống 5: Có ngày khuyến mãi Noel làm tăng hệ số
    const promoSales = seed.salesHistory.filter((s) => s.isPromo);
    expect(promoSales.length).toBeGreaterThan(0);
    expect(promoSales.some((s) => s.seasonalFactor > 1.5)).toBe(true);

    // Tình huống 2: Đơn vượt ngân sách
    const overBudgetPO = seed.purchaseOrders.find(
      (po) => po.scenarioTag === 'SCENARIO_2_OVER_BUDGET'
    )!;
    const mktBudget = seed.budgets.find(
      (b) => b.departmentId === overBudgetPO.departmentId && b.fiscalMonth === overBudgetPO.budgetMonth
    )!;
    const available = mktBudget.allocatedVnd - mktBudget.reservedVnd - mktBudget.spentVnd;
    expect(overBudgetPO.totalAmountVnd).toBeGreaterThan(available);

    // Tình huống 6: Giao thiếu hàng
    const shortPO = seed.purchaseOrders.find(
      (po) => po.scenarioTag === 'SCENARIO_6_SHORT_DELIVERY'
    )!;
    const shortReceipt = seed.goodsReceipts.find((gr) => gr.poId === shortPO.id)!;
    expect(shortReceipt.status).toBe('partial');
    expect(shortReceipt.items[0].discrepancyQty).toBeLessThan(0);

    // Tình huống 7: Hóa đơn lệch giá
    const diffPO = seed.purchaseOrders.find(
      (po) => po.scenarioTag === 'SCENARIO_7_INVOICE_PRICE_VARIANCE'
    )!;
    const diffInvoice = seed.invoices.find((inv) => inv.poId === diffPO.id)!;
    expect(diffInvoice.status).toBe('discrepancy');
    expect(diffInvoice.totalAmountVnd).toBeGreaterThan(diffPO.totalAmountVnd);
  });
});

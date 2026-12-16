import { describe, expect, it } from 'vitest';
import { buildSeedDataset } from '@/data/seed';
import { addDaysVN } from '@/lib/timezone';
import {
  allocateFEFO,
  approvePOWithBudgetCheck,
  assertValidPOTransition,
  calculateAvailableBudget,
  calculateDrinkIngredientCost,
  calculateReorder,
  canTransitionPOStatus,
  cancelPOWithBudgetRelease,
  checkBudgetForAmount,
  convertCupsToIngredientDemand,
  estimateSeasonalFactors,
  getExpiringBatchesAlert,
  recalculateForSupplier,
  reviseSubmittedPO,
  roundUpToPackAndMoq,
  scoreSuppliersForProduct,
} from '@/lib/procurement';
import type { ProductBatch, PurchaseOrder, SalesHistoryRecord } from '@/types/domain';

describe('Giai đoạn 2: Công thức tồn kho, ROP, SS, Q, MOQ, HSD', () => {
  const seed = buildSeedDataset(new Date('2026-12-15T03:00:00Z'));
  const refDate = seed.referenceDate;

  it('tính chính xác d, σ, SS, ROP, Q và làm tròn quy cách + MOQ', () => {
    // Tạo 30 ngày nhu cầu cố định xen kẽ 4 và 6 -> mean d = 5, stdDev σ = 1
    const productId = 'test-prod-1';
    const syntheticHistory: SalesHistoryRecord[] = Array.from({ length: 30 }, (_, i) => ({
      id: `s-${i}`,
      storeId: 'store-1',
      productId,
      saleDate: addDaysVN(refDate, -(30 - i)),
      qtyConsumed: i % 2 === 0 ? 4 : 6,
      cupsSold: 50,
      isWeekend: false,
      isRainy: false,
      isPromo: false,
      promoName: null,
      seasonalFactor: 1,
      revenueVnd: 1000000,
    }));

    const res = calculateReorder({
      product: {
        id: productId,
        sku: 'TEST-01',
        name: 'Cà phê test',
        packUnit: 'túi 1kg',
        packSize: 1000,
        shelfLifeDays: 180,
        reorderCycleDays: 7,
      },
      qtyOnHand: 10,
      qtyOnOrder: 5, // inventoryPosition = 15
      salesHistory: syntheticHistory,
      referenceDate: refDate,
      leadTimeDays: 4, // √4 = 2 => SS = 1.65 * 1 * 2 = 3.3
      moq: 10,
      unitPriceVnd: 200000,
    });

    expect(res.needsHuman).toBe(false);
    expect(res.baseDailyMean).toBe(5);
    expect(res.dailyStdDev).toBe(1);
    expect(res.safetyStock).toBe(3.3);
    // ROP = 5 * 4 + 3.3 = 23.3; inventoryPosition = 15 <= 23.3 => shouldOrder = true
    expect(res.reorderPoint).toBe(23.3);
    expect(res.shouldOrder).toBe(true);
    // Q = 5 * (4 + 7) + 3.3 - 15 = 55 + 3.3 - 15 = 43.3 => ceil = 44
    expect(res.rawOrderQty).toBe(43.3);
    expect(res.finalOrderQty).toBe(44);
    expect(res.estimatedTotalVnd).toBe(44 * 200000);
  });

  it('làm tròn lên theo bội số đóng gói và nâng lên MOQ khi nhỏ hơn MOQ', () => {
    expect(roundUpToPackAndMoq(4.2, 10, 1)).toEqual({ qty: 10, moqApplied: true });
    expect(roundUpToPackAndMoq(11.1, 10, 5)).toEqual({ qty: 15, moqApplied: false });
    expect(roundUpToPackAndMoq(1, 10, 6)).toEqual({ qty: 12, moqApplied: true });
    expect(roundUpToPackAndMoq(0, 10, 5)).toEqual({ qty: 0, moqApplied: false });
  });

  it('không đề xuất đặt hàng khi không có nhu cầu, dù độ lệch tồn kho bằng 0', () => {
    const productId = 'zero-demand-product';
    const noDemandHistory: SalesHistoryRecord[] = Array.from({ length: 30 }, (_, i) => ({
      id: `zero-${i}`,
      storeId: 'store-1',
      productId,
      saleDate: addDaysVN(refDate, -(30 - i)),
      qtyConsumed: 0,
      cupsSold: 0,
      isWeekend: false,
      isRainy: false,
      isPromo: false,
      promoName: null,
      seasonalFactor: 1,
      revenueVnd: 0,
    }));

    const result = calculateReorder({
      product: {
        id: productId,
        sku: 'ZERO-01',
        name: 'Sản phẩm không phát sinh nhu cầu',
        packUnit: 'thùng',
        packSize: 1,
        shelfLifeDays: 180,
        reorderCycleDays: 7,
      },
      qtyOnHand: 0,
      qtyOnOrder: 0,
      salesHistory: noDemandHistory,
      referenceDate: refDate,
      leadTimeDays: 4,
      moq: 10,
      unitPriceVnd: 1000,
    });

    expect(result.shouldOrder).toBe(false);
    expect(result.finalOrderQty).toBe(0);
  });

  it('tính lại SS, ROP, Q khi chọn nhà cung cấp mới có thời gian giao (L) và MOQ khác', () => {
    const robusta = seed.products.find((p) => p.sku === 'CF-ROB-01')!;
    const slowSup = seed.supplierProducts.find(
      (sp) => sp.productId === robusta.id && sp.leadTimeDays === 6
    )!;
    const fastSup = seed.supplierProducts.find(
      (sp) => sp.productId === robusta.id && sp.leadTimeDays === 1
    )!;

    const baseInput = {
      product: robusta,
      qtyOnHand: 18,
      qtyOnOrder: 0,
      salesHistory: seed.salesHistory,
      referenceDate: refDate,
    };

    const calcSlow = recalculateForSupplier(baseInput, slowSup);
    const calcFast = recalculateForSupplier(baseInput, fastSup);

    expect(calcSlow.leadTimeDays).toBe(6);
    expect(calcFast.leadTimeDays).toBe(1);
    expect(calcSlow.safetyStock).toBeGreaterThan(calcFast.safetyStock);
    expect(calcSlow.reorderPoint).toBeGreaterThan(calcFast.reorderPoint);
    expect(calcSlow.finalOrderQty).toBeGreaterThan(calcFast.finalOrderQty);
  });

  it('chuyển người quyết định khi sản phẩm mới có dưới 14 ngày dữ liệu (Tình huống 4)', () => {
    const syrupTet = seed.products.find((p) => p.sku === 'SY-TET-08')!;
    const sp = seed.supplierProducts.find((s) => s.productId === syrupTet.id)!;

    const res = calculateReorder({
      product: syrupTet,
      qtyOnHand: 4,
      qtyOnOrder: 0,
      salesHistory: seed.salesHistory,
      referenceDate: refDate,
      leadTimeDays: sp.leadTimeDays,
      moq: sp.moq,
      unitPriceVnd: sp.unitPriceVnd,
    });

    expect(res.historyDays).toBeLessThan(14);
    expect(res.needsHuman).toBe(true);
    expect(res.shouldOrder).toBe(false);
    expect(res.finalOrderQty).toBe(0);
  });

  it('cắt giảm Q nếu vượt lượng dự kiến dùng hết trước khi hết hạn và nêu rõ lý do', () => {
    const milk = seed.products.find((p) => p.sku === 'MK-FRS-04')!;
    const sp = seed.supplierProducts.find((s) => s.productId === milk.id && s.isPreferred)!;

    // Lô mới còn 3 ngày hạn sử dụng: bị cắt giảm so với nhu cầu chu kỳ L+R, nhưng vẫn đạt MOQ
    const res3Days = calculateReorder({
      product: milk,
      qtyOnHand: 2,
      qtyOnOrder: 0,
      salesHistory: seed.salesHistory,
      referenceDate: refDate,
      leadTimeDays: 6,
      moq: sp.moq, // 20
      unitPriceVnd: sp.unitPriceVnd,
      incomingRemainingShelfLifeDays: 3,
    });

    expect(res3Days.shelfLifeCapped).toBe(true);
    expect(res3Days.finalOrderQty).toBeLessThan(res3Days.roundedOrderQty);
    expect(res3Days.shelfLifeCapReason).toContain('hết hạn');
    expect(res3Days.belowMoqDueToExpiry).toBe(false);

    // Lô mới chỉ còn 1 ngày hạn sử dụng: lượng tối đa dùng được < MOQ (20) -> cần người xử lý
    const res1Day = calculateReorder({
      product: milk,
      qtyOnHand: 2,
      qtyOnOrder: 0,
      salesHistory: seed.salesHistory,
      referenceDate: refDate,
      leadTimeDays: 6,
      moq: sp.moq, // 20
      unitPriceVnd: sp.unitPriceVnd,
      incomingRemainingShelfLifeDays: 1,
    });

    expect(res1Day.shelfLifeCapped).toBe(true);
    expect(res1Day.finalOrderQty).toBeLessThan(sp.moq);
    expect(res1Day.belowMoqDueToExpiry).toBe(true);
    expect(res1Day.needsHuman).toBe(true);
  });

  it('ước lượng hệ số mùa vụ 90 ngày và fallback về 1.0 kèm ghi chú khi thiếu dữ liệu', () => {
    const cup = seed.products.find((p) => p.sku === 'PK-CUP-15')!;
    const factorsFull = estimateSeasonalFactors(seed.salesHistory, cup.id, refDate);
    expect(factorsFull.weekendFactor).toBeGreaterThan(1.1);
    expect(factorsFull.promoFactor).toBeGreaterThan(1.3);

    // Dữ liệu chỉ có ngày thường, không có ngày mưa/cuối tuần/KM -> fallback 1.0
    const flatHistory: SalesHistoryRecord[] = Array.from({ length: 20 }, (_, i) => ({
      id: `flat-${i}`,
      storeId: 'store-1',
      productId: 'flat-prod',
      saleDate: addDaysVN(refDate, -(20 - i)),
      qtyConsumed: 10,
      cupsSold: 100,
      isWeekend: false,
      isRainy: false,
      isPromo: false,
      promoName: null,
      seasonalFactor: 1,
      revenueVnd: 2000000,
    }));
    const factorsFallback = estimateSeasonalFactors(flatHistory, 'flat-prod', refDate);
    expect(factorsFallback.weekendFactor).toBe(1.0);
    expect(factorsFallback.rainyFactor).toBe(1.0);
    expect(factorsFallback.promoFactor).toBe(1.0);
    expect(factorsFallback.notes.length).toBeGreaterThanOrEqual(3);
  });
});

describe('Giai đoạn 2: FEFO, Công thức pha chế & Chấm điểm NCC', () => {
  const seed = buildSeedDataset(new Date('2026-12-15T03:00:00Z'));
  const refDate = seed.referenceDate;

  it('xuất kho theo FEFO (ưu tiên lô sắp hết hạn trước) và chặn lô đã quá hạn', () => {
    const batches: ProductBatch[] = [
      {
        id: 'b-expired',
        productId: 'p1',
        batchCode: 'LOT-OLD-EXP',
        receivedAt: refDate,
        expiryDate: addDaysVN(refDate, -1), // đã quá hạn
        qtyInitial: 5,
        qtyRemaining: 5,
        unitCostVnd: 100000,
        status: 'expired',
      },
      {
        id: 'b-soon',
        productId: 'p1',
        batchCode: 'LOT-SOON',
        receivedAt: refDate,
        expiryDate: addDaysVN(refDate, 4),
        qtyInitial: 10,
        qtyRemaining: 6,
        unitCostVnd: 100000,
        status: 'expiring_soon',
      },
      {
        id: 'b-fresh',
        productId: 'p1',
        batchCode: 'LOT-FRESH',
        receivedAt: refDate,
        expiryDate: addDaysVN(refDate, 18),
        qtyInitial: 10,
        qtyRemaining: 10,
        unitCostVnd: 100000,
        status: 'active',
      },
    ];

    const issue = allocateFEFO(batches, 9, refDate);
    expect(issue.skippedExpiredBatches).toHaveLength(1);
    expect(issue.allocatedQty).toBe(9);
    expect(issue.allocations).toEqual([
      {
        batchId: 'b-soon',
        batchCode: 'LOT-SOON',
        expiryDate: addDaysVN(refDate, 4),
        qtyAllocated: 6,
        remainingAfterIssue: 0,
      },
      {
        batchId: 'b-fresh',
        batchCode: 'LOT-FRESH',
        expiryDate: addDaysVN(refDate, 18),
        qtyAllocated: 3,
        remainingAfterIssue: 7,
      },
    ]);

    const alerts = getExpiringBatchesAlert(seed.productBatches, refDate, 7);
    expect(alerts.length).toBeGreaterThanOrEqual(2);
    expect(alerts.every((a) => a.daysLeft <= 7)).toBe(true);
  });

  it('quy đổi số ly bán dự kiến thành lượng nguyên liệu theo đơn vị nhập hàng & tính giá vốn mỗi ly', () => {
    const demand = convertCupsToIngredientDemand(
      [{ drinkSku: 'DRK-LAT', projectedCups: 200 }], // 200 ly Latte: 200*18g Arabica = 3.6kg, 200*180ml Sữa = 36L
      seed.recipes,
      seed.products
    );

    const arabicaLine = demand.find((d) => d.sku === 'CF-ARA-02')!;
    const milkLine = demand.find((d) => d.sku === 'MK-FRS-04')!;
    expect(arabicaLine.packsNeededExact).toBe(3.6);
    expect(arabicaLine.packsNeededRounded).toBe(4); // 4 túi 1kg
    expect(milkLine.packsNeededExact).toBe(3); // 36000ml / 12000ml = 3 thùng 12L
    expect(milkLine.packsNeededRounded).toBe(3);

    const costs = calculateDrinkIngredientCost(
      seed.recipes,
      seed.products,
      seed.supplierProducts
    );
    const latteCost = costs.find((c) => c.drinkSku === 'DRK-LAT')!;
    expect(latteCost.ingredientCostVnd).toBeGreaterThan(5000);
    expect(latteCost.ingredientCostVnd).toBeLessThan(latteCost.sellingPriceVnd);
  });

  it('chấm điểm nhà cung cấp theo 50/30/20, hỗ trợ trọng số tùy chỉnh và phát hiện NCC duy nhất', () => {
    const robusta = seed.products.find((p) => p.sku === 'CF-ROB-01')!;
    const matcha = seed.products.find((p) => p.sku === 'PW-MAT-09')!;

    // Mặc định (50% giá, 30% giao nhanh, 20% đúng hạn): Bến Thành giao 1 ngày vs Tây Nguyên 6 ngày
    const evalDefault = scoreSuppliersForProduct(
      robusta.id,
      seed.supplierProducts,
      seed.suppliers
    );
    expect(evalDefault.rankedOffers).toHaveLength(2);
    expect(evalDefault.singleSupplier).toBe(false);

    // Khi ưu tiên giá 90%, giao nhanh 5%, đúng hạn 5%: Tây Nguyên (195k) phải thắng tuyệt đối
    const evalPriceHeavy = scoreSuppliersForProduct(
      robusta.id,
      seed.supplierProducts,
      seed.suppliers,
      { price: 0.9, leadTime: 0.05, onTime: 0.05 }
    );
    expect(evalPriceHeavy.selected?.supplierCode).toBe('NCC-TAYNGUYEN');
    expect(evalPriceHeavy.backup?.supplierCode).toBe('NCC-TONGHOP');

    // Tình huống 3: Matcha chỉ có 1 NCC
    const evalMatcha = scoreSuppliersForProduct(
      matcha.id,
      seed.supplierProducts,
      seed.suppliers
    );
    expect(evalMatcha.singleSupplier).toBe(true);
    expect(evalMatcha.backup).toBeNull();
    expect(evalMatcha.note).toContain('Chỉ có 1 nhà cung cấp');
  });
});

describe('Giai đoạn 2: Ngân sách, Phân quyền phê duyệt & Trạng thái PO', () => {
  const seed = buildSeedDataset(new Date('2026-12-15T03:00:00Z'));
  const buyer = seed.users.find((u) => u.role === 'buyer')!;
  const director = seed.users.find((u) => u.role === 'director')!;
  const opsBudget = { ...seed.budgets.find((b) => b.fiscalMonth === seed.currentMonth)! };

  const samplePO: PurchaseOrder = {
    id: 'po-test-1',
    poNumber: 'PO-TEST-01',
    status: 'pending_approval',
    departmentId: opsBudget.departmentId,
    supplierId: seed.suppliers[0].id,
    budgetMonth: opsBudget.fiscalMonth,
    totalAmountVnd: 10000000, // 10 triệu (ngân sách khả dụng đang là 18 triệu)
    expectedDeliveryDate: addDaysVN(seed.referenceDate, 4),
    idempotencyKey: 'k-1',
    isAiGenerated: true,
    aiModifiedByHuman: false,
    scenarioTag: null,
    notes: 'Đơn test',
    createdBy: buyer.id,
    submittedBy: buyer.id,
    approvedBy: null,
    approvedAt: null,
    createdAt: seed.referenceDate,
  };

  it('tính đúng ngân sách khả dụng và phát hiện vượt ngân sách', () => {
    expect(calculateAvailableBudget(opsBudget)).toBe(18000000);
    const ok = checkBudgetForAmount(opsBudget, 15000000);
    expect(ok.passed).toBe(true);
    expect(ok.shortfallVnd).toBe(0);

    const over = checkBudgetForAmount(opsBudget, 20000000);
    expect(over.passed).toBe(false);
    expect(over.shortfallVnd).toBe(2000000);
  });

  it('chặn người tạo tự duyệt, chặn bấm duyệt 2 lần và xử lý 2 đơn tranh cùng ngân sách', () => {
    // 1. Cấm người tạo tự duyệt (kể cả gán nhầm role hoặc kiểm tra ID)
    expect(() =>
      approvePOWithBudgetCheck(samplePO, opsBudget, buyer.id, 'director')
    ).toThrow(/không được tự duyệt/);

    // 2. Chặn vai trò không phải Giám đốc/Quản trị
    expect(() =>
      approvePOWithBudgetCheck(samplePO, opsBudget, director.id, 'accountant')
    ).toThrow(/Chỉ Giám đốc/);

    // 3. Duyệt lần 1 thành công và giữ 10 triệu
    const first = approvePOWithBudgetCheck(samplePO, opsBudget, director.id, 'director');
    expect(first.po.status).toBe('approved');
    expect(calculateAvailableBudget(first.budget)).toBe(8000000);

    // 4. Bấm duyệt lần 2 vào cùng PO -> lỗi, không trừ thêm ngân sách
    expect(() =>
      approvePOWithBudgetCheck(first.po, first.budget, director.id, 'director')
    ).toThrow(/không thể duyệt lại/);

    // 5. Đơn thứ 2 trị giá 10 triệu tranh cùng ngân sách (chỉ còn 8 triệu khả dụng) -> lỗi vượt ngân sách
    const competingPO: PurchaseOrder = {
      ...samplePO,
      id: 'po-test-2',
      poNumber: 'PO-TEST-02',
    };
    expect(() =>
      approvePOWithBudgetCheck(competingPO, first.budget, director.id, 'director')
    ).toThrow(/Vượt ngân sách/);

    // 6. Hủy đơn đã duyệt -> hoàn trả 10 triệu ngân sách đã giữ
    const cancelled = cancelPOWithBudgetRelease(first.po, first.budget);
    expect(cancelled.po.status).toBe('cancelled');
    expect(calculateAvailableBudget(cancelled.budget)).toBe(18000000);
  });

  it('kiểm soát chuyển trạng thái PO hợp lệ và bắt buộc kiểm ngân sách lại khi sửa đơn đã gửi duyệt', () => {
    expect(canTransitionPOStatus('draft', 'pending_budget_check')).toBe(true);
    expect(canTransitionPOStatus('draft', 'paid')).toBe(false);
    expect(() => assertValidPOTransition('draft', 'approved')).toThrow();

    const approvedResult = approvePOWithBudgetCheck(
      samplePO,
      opsBudget,
      director.id,
      'director'
    );
    const revised = reviseSubmittedPO(
      approvedResult.po,
      approvedResult.budget,
      12000000
    );
    expect(revised.po.status).toBe('pending_budget_check');
    expect(revised.po.approvedBy).toBeNull();
    expect(revised.po.aiModifiedByHuman).toBe(true);
    expect(calculateAvailableBudget(revised.budget)).toBe(18000000);
  });
});

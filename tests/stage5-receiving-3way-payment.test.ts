import { describe, expect, it } from 'vitest';
import { buildSeedDataset } from '@/data/seed';
import { ForbiddenError } from '@/lib/auth/permissions';
import { ErpStore } from '@/lib/store/erp-store';
import { addDaysVN } from '@/lib/timezone';

describe('Giai đoạn 5: Kho FEFO, Hao hụt, Nhận hàng, Đối chiếu 3 bên & Thanh toán giả lập', () => {
  const setup = () => {
    const seed = buildSeedDataset(new Date('2026-12-15T03:00:00Z'));
    const store = new ErpStore(seed);
    const warehouse = seed.users.find((u) => u.role === 'warehouse')!;
    const buyer = seed.users.find((u) => u.role === 'buyer')!;
    const accountant = seed.users.find((u) => u.role === 'accountant')!;
    const director = seed.users.find((u) => u.role === 'director')!;
    return { seed, store, warehouse, buyer, accountant, director };
  };

  it('xuất kho FEFO ưu tiên lô sắp hết hạn và chỉ cho phép Nhân viên kho / Quản trị thực hiện', () => {
    const { seed, store, warehouse, buyer } = setup();
    const milk = seed.products.find((p) => p.sku === 'MK-FRS-04')!;
    const storeQ1 = seed.stores[0];

    expect(() =>
      store.issueStockFEFO(buyer, {
        productId: milk.id,
        qtyToIssue: 5,
        storeId: storeQ1.id,
      })
    ).toThrow(ForbiddenError);

    // Sữa tươi đang có lô A (6 thùng, +5 ngày) và lô B (10 thùng, +18 ngày) -> xuất 8 thùng sẽ lấy hết 6 lô A + 2 lô B
    const res = store.issueStockFEFO(warehouse, {
      productId: milk.id,
      qtyToIssue: 8,
      storeId: storeQ1.id,
    });

    expect(res.allocation.allocations[0].batchCode).toBe('LOT-MK-FRS-04-A');
    expect(res.allocation.allocations[0].qtyAllocated).toBe(6);
    expect(res.allocation.allocations[1].batchCode).toBe('LOT-MK-FRS-04-B');
    expect(res.allocation.allocations[1].qtyAllocated).toBe(2);

    const invAfter = store
      .listInventorySnapshot(warehouse)
      .inventory.find((i) => i.productId === milk.id)!;
    expect(invAfter.qtyOnHand).toBe(8);
  });

  it('ghi nhận hao hụt qua stock_movements và lưu waste_logs', () => {
    const { seed, store, warehouse } = setup();
    const boba = seed.products.find((p) => p.sku === 'TP-BOP-13')!;
    const bobaBatch = seed.productBatches.find((b) => b.productId === boba.id)!;

    const waste = store.recordWaste(warehouse, {
      productId: boba.id,
      batchId: bobaBatch.id,
      qtyWasted: 2,
      reason: 'expired',
    });

    expect(waste.estimatedLossVnd).toBe(2 * 420000);
    const invAfter = store
      .listInventorySnapshot(warehouse)
      .inventory.find((i) => i.productId === boba.id)!;
    expect(invAfter.qtyOnHand).toBe(7);
  });

  it('hủy PO đã gửi sẽ giải phóng lượng hàng đang về', () => {
    const { seed, store, buyer, director, warehouse } = setup();
    const sugar = seed.products.find((p) => p.sku === 'SG-WHT-14')!;
    const supplier = seed.suppliers.find((s) => s.code === 'NCC-BAOBI')!;
    const department = seed.departments.find((d) => d.code === 'DEPT-OPS')!;
    const initialOnOrder = seed.inventory.find((i) => i.productId === sugar.id)!.qtyOnOrder;

    const order = store.createOrder(buyer, {
      departmentId: department.id,
      supplierId: supplier.id,
      expectedDeliveryDate: null,
      isAiGenerated: false,
      notes: 'Kiểm tra hủy đơn đã gửi',
      submitForApproval: true,
      items: [{ productId: sugar.id, qtyOrdered: 4, unitPriceVnd: 225000 }],
    });
    store.approveOrder(director, order.po.id);
    store.markOrderSent(buyer, order.po.id);
    expect(
      store
        .listInventorySnapshot(warehouse)
        .inventory.find((i) => i.productId === sugar.id)!.qtyOnOrder
    ).toBe(initialOnOrder + 4);

    store.cancelOrder(buyer, order.po.id, 'Nhà cung cấp không xác nhận');
    expect(
      store
        .listInventorySnapshot(warehouse)
        .inventory.find((i) => i.productId === sugar.id)!.qtyOnOrder
    ).toBe(initialOnOrder);
  });

  it('xác thực toàn bộ phiếu nhận trước khi thay đổi tồn kho hoặc lô hàng', () => {
    const { seed, store, buyer, director, warehouse } = setup();
    const sugar = seed.products.find((p) => p.sku === 'SG-WHT-14')!;
    const tea = seed.products.find((p) => p.sku === 'TP-BOP-13')!;
    const supplier = seed.suppliers.find((s) => s.code === 'NCC-BAOBI')!;
    const department = seed.departments.find((d) => d.code === 'DEPT-OPS')!;

    const order = store.createOrder(buyer, {
      departmentId: department.id,
      supplierId: supplier.id,
      expectedDeliveryDate: null,
      isAiGenerated: false,
      notes: 'Kiểm tra nhận hàng nguyên tử',
      submitForApproval: true,
      items: [
        { productId: sugar.id, qtyOrdered: 1, unitPriceVnd: 225000 },
        { productId: tea.id, qtyOrdered: 1, unitPriceVnd: 420000 },
      ],
    });
    store.approveOrder(director, order.po.id);
    store.markOrderSent(buyer, order.po.id);
    const sugarOnHand = seed.inventory.find((i) => i.productId === sugar.id)!.qtyOnHand;
    const batchCount = seed.productBatches.length;

    expect(() =>
      store.receiveGoods(warehouse, {
        poId: order.po.id,
        items: [
          {
            productId: sugar.id,
            qtyReceived: 1,
            batchCode: 'TEST-SUGAR-ATOMIC',
            expiryDate: addDaysVN(seed.referenceDate, 60),
          },
          {
            productId: tea.id,
            qtyReceived: 1,
            batchCode: 'TEST-TEA-ATOMIC',
            expiryDate: addDaysVN(seed.referenceDate, -1),
          },
        ],
      })
    ).toThrow(/Hạn sử dụng/);

    expect(seed.inventory.find((i) => i.productId === sugar.id)!.qtyOnHand).toBe(sugarOnHand);
    expect(seed.productBatches).toHaveLength(batchCount);
    expect(store.getOrderDetail(buyer, order.po.id)?.po.status).toBe('sent');
  });

  it('Tình huống 7: Đối chiếu 3 bên phát hiện hóa đơn lệch giá, chặn prompt injection và khóa thanh toán', () => {
    const { seed, store, accountant } = setup();
    const invDiff = seed.invoices.find((i) => i.invoiceNumber === 'INV-TN-2026-889')!;

    const match = store.runThreeWayMatch(accountant, invDiff.id);
    expect(match.status).toBe('price_discrepancy');
    expect(match.passed).toBe(false);
    expect(match.promptInjectionDetected).toBe(true);
    expect(match.skillsUsed[0].skillName).toBe('three-way-match');

    // Không cho phép thanh toán khi hóa đơn đang sai lệch
    expect(() => store.executeSimulatedPayment(accountant, invDiff.id)).toThrow(
      /Không thể thanh toán/
    );
  });

  it('khóa thanh toán khi hóa đơn có mặt hàng không nằm trong PO', () => {
    const { seed, store, warehouse, buyer, accountant, director } = setup();
    const sugar = seed.products.find((p) => p.sku === 'SG-WHT-14')!;
    const rogueProduct = seed.products.find((p) => p.id !== sugar.id)!;
    const supplier = seed.suppliers.find((s) => s.code === 'NCC-BAOBI')!;
    const department = seed.departments.find((d) => d.code === 'DEPT-OPS')!;

    const order = store.createOrder(buyer, {
      departmentId: department.id,
      supplierId: supplier.id,
      expectedDeliveryDate: null,
      isAiGenerated: false,
      notes: 'Kiểm tra mặt hàng ngoài PO',
      submitForApproval: true,
      items: [{ productId: sugar.id, qtyOrdered: 1, unitPriceVnd: 225000 }],
    });
    store.approveOrder(director, order.po.id);
    store.markOrderSent(buyer, order.po.id);
    store.receiveGoods(warehouse, {
      poId: order.po.id,
      items: [
        {
          productId: sugar.id,
          qtyReceived: 1,
          batchCode: 'TEST-SUGAR-INVOICE',
          expiryDate: addDaysVN(seed.referenceDate, 60),
        },
      ],
    });

    const invoice = store.createInvoice(accountant, {
      poId: order.po.id,
      invoiceNumber: 'INV-UNEXPECTED-PRODUCT',
      items: [
        { productId: sugar.id, qtyInvoiced: 1, unitPriceVnd: 225000 },
        { productId: rogueProduct.id, qtyInvoiced: 1, unitPriceVnd: 1000 },
      ],
    });
    const match = store.runThreeWayMatch(accountant, invoice.id);

    expect(match.passed).toBe(false);
    expect(match.status).toBe('qty_discrepancy');
    expect(match.lineDiffs.some((line) => line.productId === rogueProduct.id)).toBe(true);
    expect(() => store.executeSimulatedPayment(accountant, invoice.id)).toThrow(
      /Không thể thanh toán/
    );
  });

  it('Tình huống 6 & luồng khép kín: Tạo đơn -> Duyệt -> Gửi -> Nhận thiếu -> Nhận bù -> Đối chiếu -> Thanh toán', () => {
    const { seed, store, warehouse, buyer, accountant, director } = setup();
    const sugar = seed.products.find((p) => p.sku === 'SG-WHT-14')!;
    const supBaobi = seed.suppliers.find((s) => s.code === 'NCC-BAOBI')!;
    const deptOps = seed.departments.find((d) => d.code === 'DEPT-OPS')!;

    // 1. Tạo & gửi duyệt đơn 10 bao đường (2.250.000 đ)
    const created = store.createOrder(buyer, {
      departmentId: deptOps.id,
      supplierId: supBaobi.id,
      expectedDeliveryDate: addDaysVN(seed.referenceDate, 4),
      isAiGenerated: true,
      notes: 'Nhập đường định kỳ',
      submitForApproval: true,
      items: [{ productId: sugar.id, qtyOrdered: 10, unitPriceVnd: 225000 }],
    });

    // 2. Giám đốc duyệt -> giữ ngân sách 2.250.000đ
    store.approveOrder(director, created.po.id);
    store.markOrderSent(buyer, created.po.id);

    // 3. Kho nhận thiếu lần 1: nhận 7/10 bao
    const grn1 = store.receiveGoods(warehouse, {
      poId: created.po.id,
      items: [
        {
          productId: sugar.id,
          qtyReceived: 7,
          batchCode: 'LOT-SG-PART1',
          expiryDate: addDaysVN(seed.referenceDate, 365),
        },
      ],
    });
    expect(grn1.status).toBe('partial');
    expect(store.getOrderDetail(buyer, created.po.id)?.po.status).toBe('partially_received');

    // 4. Kho nhận bù 3 bao còn lại -> received
    const grn2 = store.receiveGoods(warehouse, {
      poId: created.po.id,
      items: [
        {
          productId: sugar.id,
          qtyReceived: 3,
          batchCode: 'LOT-SG-PART2',
          expiryDate: addDaysVN(seed.referenceDate, 365),
        },
      ],
    });
    expect(grn2.status).toBe('complete');
    expect(store.getOrderDetail(buyer, created.po.id)?.po.status).toBe('received');

    // 5. Kế toán nhập hóa đơn khớp 10 bao x 225.000đ & đối chiếu 3 bên
    const inv = store.createInvoice(accountant, {
      poId: created.po.id,
      invoiceNumber: 'INV-BB-2026-009',
      items: [{ productId: sugar.id, qtyInvoiced: 10, unitPriceVnd: 225000 }],
    });
    const match = store.runThreeWayMatch(accountant, inv.id);
    expect(match.passed).toBe(true);
    expect(store.getOrderDetail(accountant, created.po.id)?.po.status).toBe('reconciled');

    // 6. Thanh toán giả lập -> PO thành paid, ngân sách chuyển từ reservedVnd sang spentVnd
    const budgetBefore = store
      .listBudgets(accountant)
      .find((b) => b.departmentId === deptOps.id && b.fiscalMonth === seed.currentMonth)!;
    const payRes = store.executeSimulatedPayment(accountant, inv.id, 'VCB-SIM-001');

    expect(payRes.payment.status).toBe('completed');
    expect(payRes.budget.reservedVnd).toBe(budgetBefore.reservedVnd - 2250000);
    expect(payRes.budget.spentVnd).toBe(budgetBefore.spentVnd + 2250000);
    expect(store.getOrderDetail(accountant, created.po.id)?.po.status).toBe('paid');

    // Không cho thanh toán trùng lần 2
    expect(() => store.executeSimulatedPayment(accountant, inv.id)).toThrow(
      /đã được thanh toán/
    );
  });
});

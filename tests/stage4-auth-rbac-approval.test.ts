import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { buildSeedDataset } from '@/data/seed';
import {
  ForbiddenError,
  UnauthorizedError,
  assertPermission,
} from '@/lib/auth/permissions';
import { createSessionToken, verifySessionToken } from '@/lib/auth/session';
import { approveOrderAsAIDirector } from '@/lib/agents/ai-director';
import { calculateAvailableBudget } from '@/lib/procurement/budget-and-po';
import { ErpStore } from '@/lib/store/erp-store';

describe('Giai đoạn 4: Session Token, RBAC & Phân quyền Server', () => {
  const seed = buildSeedDataset(new Date('2026-12-15T03:00:00Z'));
  const warehouse = seed.users.find((u) => u.role === 'warehouse')!;
  const buyer = seed.users.find((u) => u.role === 'buyer')!;
  const accountant = seed.users.find((u) => u.role === 'accountant')!;
  const director = seed.users.find((u) => u.role === 'director')!;
  const admin = seed.users.find((u) => u.role === 'admin')!;

  it('ký và xác thực session token HMAC, chặn token bị sửa hoặc hết hạn', () => {
    const now = Date.UTC(2026, 11, 15, 10, 0, 0);
    const token = createSessionToken(buyer, now);
    const verified = verifySessionToken(token, now + 1000);
    expect(verified?.userId).toBe(buyer.id);
    expect(verified?.role).toBe('buyer');

    // Giả mạo chữ ký
    const tampered = `${token.slice(0, -4)}aaaa`;
    expect(verifySessionToken(tampered, now + 1000)).toBeNull();

    // Hết hạn sau > 12h
    expect(verifySessionToken(token, now + 13 * 3600 * 1000)).toBeNull();
  });

  it('chặn người chưa đăng nhập (401) và kiểm tra chặt quyền từng vai trò (403)', () => {
    expect(() => assertPermission(null, 'view_orders')).toThrow(UnauthorizedError);
    expect(() => assertPermission(director, 'run_agents')).not.toThrow();

    expect(() => assertPermission(warehouse, 'run_agents')).toThrow(ForbiddenError);
    expect(() => assertPermission(warehouse, 'approve_reject_po')).toThrow(ForbiddenError);

    expect(() => assertPermission(buyer, 'approve_reject_po')).toThrow(ForbiddenError);
    expect(() => assertPermission(buyer, 'manage_budgets')).toThrow(ForbiddenError);
    expect(() => assertPermission(buyer, 'reset_demo_data')).toThrow(ForbiddenError);

    expect(() => assertPermission(accountant, 'approve_reject_po')).toThrow(ForbiddenError);
    expect(() => assertPermission(director, 'manage_budgets')).toThrow(ForbiddenError);
    expect(() => assertPermission(director, 'create_edit_po')).toThrow(ForbiddenError);

    expect(() => assertPermission(admin, 'reset_demo_data')).not.toThrow();
  });
});

describe('Giai đoạn 4: Idempotency, Chống tự duyệt, Duyệt 2 lần & Tranh chấp ngân sách', () => {
  const createFresh = () => {
    const seed = buildSeedDataset(new Date('2026-12-15T03:00:00Z'));
    const store = new ErpStore(seed);
    const buyer = seed.users.find((u) => u.role === 'buyer')!;
    const accountant = seed.users.find((u) => u.role === 'accountant')!;
    const director = seed.users.find((u) => u.role === 'director')!;
    const admin = seed.users.find((u) => u.role === 'admin')!;
    const deptOps = seed.departments.find((d) => d.code === 'DEPT-OPS')!;
    const sup = seed.suppliers[0];
    const prod = seed.products[0];
    return { seed, store, buyer, accountant, director, admin, deptOps, sup, prod };
  };

  it('chống tạo đơn trùng theo idempotencyKey và chặn người tạo tự duyệt đơn của mình', () => {
    const { store, buyer, director, deptOps, sup, prod } = createFresh();
    const initialCount = store.listOrders(buyer).length;

    const first = store.createOrder(buyer, {
      departmentId: deptOps.id,
      supplierId: sup.id,
      expectedDeliveryDate: null,
      idempotencyKey: 'idem-run-1',
      isAiGenerated: true,
      notes: 'Đơn từ AI',
      submitForApproval: true,
      items: [{ productId: prod.id, qtyOrdered: 10, unitPriceVnd: 195000 }],
    });

    const dup = store.createOrder(buyer, {
      departmentId: deptOps.id,
      supplierId: sup.id,
      expectedDeliveryDate: null,
      idempotencyKey: 'idem-run-1',
      isAiGenerated: true,
      notes: 'Đơn từ AI lần 2',
      submitForApproval: true,
      items: [{ productId: prod.id, qtyOrdered: 10, unitPriceVnd: 195000 }],
    });

    expect(dup.po.id).toBe(first.po.id);
    expect(store.listOrders(buyer).length).toBe(initialCount + 1);

    // Nếu người tạo tự duyệt (giả lập quyền director) -> phải bị chặn
    const buyerAsDirector = { ...buyer, role: 'director' as const };
    expect(() => store.approveOrder(buyerAsDirector, first.po.id)).toThrow(
      /không được tự duyệt/
    );

    // Giám đốc thật duyệt thành công -> duyệt lần 2 báo lỗi
    const approved = store.approveOrder(director, first.po.id, 'Duyệt lần 1');
    expect(approved.po.status).toBe('approved');
    expect(() => store.approveOrder(director, first.po.id, 'Duyệt lần 2')).toThrow(
      /không thể duyệt lại/
    );
  });

  it('AI Giám đốc tự duyệt đơn đạt ngân sách nhưng không bỏ qua đơn cần sửa', () => {
    const { store, buyer, director, deptOps, sup, prod } = createFresh();
    const normalOrder = store.createOrder(buyer, {
      departmentId: deptOps.id,
      supplierId: sup.id,
      expectedDeliveryDate: null,
      isAiGenerated: true,
      notes: 'Đề xuất nằm trong ngân sách',
      submitForApproval: true,
      items: [{ productId: prod.id, qtyOrdered: 10, unitPriceVnd: 195000 }],
    });

    const approved = approveOrderAsAIDirector(
      store,
      normalOrder.po.id,
      'Auditor xác nhận ngân sách khả dụng.'
    );
    expect(approved.po.status).toBe('approved');
    expect(approved.po.approvedBy).toBe(director.id);
    expect(approved.approvals[0].comment).toContain('AI Giám đốc Lan Anh');

    const overBudgetOrder = store.createOrder(buyer, {
      departmentId: deptOps.id,
      supplierId: sup.id,
      expectedDeliveryDate: null,
      isAiGenerated: true,
      notes: 'Đề xuất vượt ngân sách',
      submitForApproval: true,
      items: [{ productId: prod.id, qtyOrdered: 1000, unitPriceVnd: 195000 }],
    });
    expect(overBudgetOrder.po.status).toBe('needs_revision');
    expect(() =>
      approveOrderAsAIDirector(store, overBudgetOrder.po.id, 'Tự động duyệt')
    ).toThrow(/chỉ duyệt đơn đang chờ duyệt/);
  });

  it('xử lý 2 đơn tranh cùng ngân sách, sửa đơn sau duyệt và đặt lại demo', () => {
    const { store, buyer, accountant, director, admin, deptOps, sup, prod, seed } = createFresh();
    // Ngân sách DEPT-OPS tháng hiện tại còn khả dụng 18.000.000đ
    const orderA = store.createOrder(buyer, {
      departmentId: deptOps.id,
      supplierId: sup.id,
      expectedDeliveryDate: null,
      isAiGenerated: false,
      notes: 'Đơn A 12 triệu',
      submitForApproval: true,
      items: [{ productId: prod.id, qtyOrdered: 12, unitPriceVnd: 1000000 }],
    });
    const orderB = store.createOrder(buyer, {
      departmentId: deptOps.id,
      supplierId: sup.id,
      expectedDeliveryDate: null,
      isAiGenerated: false,
      notes: 'Đơn B 10 triệu',
      submitForApproval: true,
      items: [{ productId: prod.id, qtyOrdered: 10, unitPriceVnd: 1000000 }],
    });

    store.approveOrder(director, orderA.po.id);
    const opsBudgetAfterA = store
      .listBudgets(accountant)
      .find((b) => b.departmentId === deptOps.id && b.fiscalMonth === seed.currentMonth)!;
    expect(calculateAvailableBudget(opsBudgetAfterA)).toBe(6000000);

    // Đơn B (10tr) tranh cùng ngân sách chỉ còn 6tr -> phải bị chặn
    expect(() => store.approveOrder(director, orderB.po.id)).toThrow(/Vượt ngân sách/);

    // Sửa đơn A sau khi đã duyệt -> hoàn trả 12tr đã giữ và quay về chờ duyệt lại
    const revisedA = store.reviseAndSubmitOrder(buyer, orderA.po.id, {
      items: [{ productId: prod.id, qtyOrdered: 5, unitPriceVnd: 1000000 }],
    });
    expect(revisedA.po.status).toBe('pending_approval');
    const opsBudgetAfterRevise = store
      .listBudgets(accountant)
      .find((b) => b.departmentId === deptOps.id && b.fiscalMonth === seed.currentMonth)!;
    expect(calculateAvailableBudget(opsBudgetAfterRevise)).toBe(18000000);

    // Kế toán tăng ngân sách, không cho giảm thấp hơn đã giữ + đã chi
    expect(() =>
      store.adjustBudgetAllocation(accountant, opsBudgetAfterRevise.id, 50000000)
    ).toThrow(/không được nhỏ hơn/);
    const updatedBudget = store.adjustBudgetAllocation(
      accountant,
      opsBudgetAfterRevise.id,
      140000000
    );
    expect(updatedBudget.allocatedVnd).toBe(140000000);

    // Nhật ký kiểm toán ghi nhận đủ hành động
    const logs = store.listAuditLogs(director);
    expect(logs.some((l) => l.action === 'PO_APPROVED')).toBe(true);
    expect(logs.some((l) => l.action === 'BUDGET_UPDATED')).toBe(true);

    // Quản trị đặt lại dữ liệu demo
    store.resetDemoData(admin);
    expect(store.listOrders(admin)).toHaveLength(3);
  });
});

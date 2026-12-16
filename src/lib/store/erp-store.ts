import crypto from 'node:crypto';
import { buildSeedDataset, type SeedDataset } from '@/data/seed';
import { assertPermission } from '@/lib/auth/permissions';
import {
  approvePOWithBudgetCheck,
  cancelPOWithBudgetRelease,
  checkBudgetForAmount,
  reviseSubmittedPO,
} from '@/lib/procurement/budget-and-po';
import { allocateFEFO, getExpiringBatchesAlert } from '@/lib/procurement/fefo';
import {
  evaluateThreeWayMatch,
  type ThreeWayMatchResult,
  type ThreeWayMatchTolerance,
} from '@/lib/procurement/three-way-match';
import type {
  AgentRun,
  ApprovalRecord,
  AuditLog,
  Budget,
  GoodsReceipt,
  Invoice,
  MovementType,
  POItem,
  Payment,
  PurchaseOrder,
  StockMovement,
  User,
  WasteLog,
  WasteReason,
} from '@/types/domain';

export interface OrderWithDetails {
  po: PurchaseOrder;
  items: POItem[];
  approvals: ApprovalRecord[];
  agentRuns: AgentRun[];
}

export interface ErpStoreState {
  version: 1;
  data: SeedDataset;
  approvals: ApprovalRecord[];
  agentRuns: AgentRun[];
  payments: Payment[];
  matchResults: Array<[string, ThreeWayMatchResult]>;
}

function assertUniqueProductLines(
  items: readonly { productId: string }[],
  context: string
): void {
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.productId)) {
      throw new Error(`Sản phẩm ${item.productId} bị lặp trong ${context}.`);
    }
    seen.add(item.productId);
  }
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export class ErpStore {
  private data: SeedDataset;
  private approvals: ApprovalRecord[] = [];
  private agentRuns: AgentRun[] = [];
  private payments: Payment[] = [];
  private matchResults = new Map<string, ThreeWayMatchResult>();

  constructor(seed: SeedDataset = buildSeedDataset()) {
    this.data = seed;
  }

  serialize(): ErpStoreState {
    return {
      version: 1,
      data: this.data,
      approvals: this.approvals,
      agentRuns: this.agentRuns,
      payments: this.payments,
      matchResults: [...this.matchResults.entries()],
    };
  }

  static fromState(state: ErpStoreState): ErpStore {
    const store = new ErpStore(state.data);
    store.approvals = state.approvals;
    store.agentRuns = state.agentRuns;
    store.payments = state.payments;
    store.matchResults = new Map(state.matchResults);
    return store;
  }

  resetDemoData(actor: User): { resetAt: string } {
    assertPermission(actor, 'reset_demo_data');
    this.data = buildSeedDataset();
    this.approvals = [];
    this.agentRuns = [];
    this.payments = [];
    this.matchResults.clear();
    const nowIso = new Date().toISOString();
    this.appendAudit(actor, 'DEMO_DATA_RESET', 'system', 'suong-mai-coffee', null, {
      resetAt: nowIso,
    });
    return { resetAt: nowIso };
  }

  /**
   * Bất biến tồn kho: mọi thay đổi inventory.qtyOnHand và productBatches.qtyRemaining
   * chỉ đi qua hàm này (tương đương trigger apply_stock_movement trong PostgreSQL).
   */
  private applyStockMovement(params: {
    actor: User;
    productId: string;
    batchId: string | null;
    movementType: MovementType;
    qtyDelta: number;
    referenceType: string | null;
    referenceId: string | null;
    storeId: string | null;
    note: string;
  }): StockMovement {
    const invIdx = this.data.inventory.findIndex((i) => i.productId === params.productId);
    if (invIdx === -1) {
      throw new Error('Không tìm thấy bản ghi tồn kho cho sản phẩm.');
    }
    if (!Number.isFinite(params.qtyDelta) || params.qtyDelta === 0) {
      throw new Error('Biến động tồn kho phải là số hữu hạn khác 0.');
    }

    const currentInv = this.data.inventory[invIdx];
    const nextQty = Number((currentInv.qtyOnHand + params.qtyDelta).toFixed(3));
    if (nextQty < 0) {
      throw new Error('Tồn kho không đủ để xuất (không thể âm).');
    }

    const batchIdx = params.batchId
      ? this.data.productBatches.findIndex((b) => b.id === params.batchId)
      : -1;
    let nextBatchQty: number | null = null;
    if (params.batchId) {
      if (batchIdx === -1) {
        throw new Error('Không tìm thấy lô hàng cần cập nhật.');
      }
      const batch = this.data.productBatches[batchIdx];
      if (batch.productId !== params.productId) {
        throw new Error('Lô hàng không thuộc sản phẩm cần cập nhật.');
      }
      nextBatchQty = Number((batch.qtyRemaining + params.qtyDelta).toFixed(3));
      if (nextBatchQty < 0) {
        throw new Error(`Số lượng lô ${batch.batchCode} không đủ.`);
      }
    }

    const nowIso = new Date().toISOString();
    this.data.inventory[invIdx] = {
      ...currentInv,
      qtyOnHand: nextQty,
      updatedAt: nowIso,
    };

    if (batchIdx !== -1 && nextBatchQty !== null) {
      const batch = this.data.productBatches[batchIdx];
      this.data.productBatches[batchIdx] = {
        ...batch,
        qtyRemaining: nextBatchQty,
        status: nextBatchQty <= 0 ? 'depleted' : batch.status,
      };
    }

    const mv: StockMovement = {
      id: crypto.randomUUID(),
      productId: params.productId,
      batchId: params.batchId,
      movementType: params.movementType,
      qtyDelta: params.qtyDelta,
      referenceType: params.referenceType,
      referenceId: params.referenceId,
      storeId: params.storeId,
      note: params.note,
      createdBy: params.actor.id,
      createdAt: nowIso,
    };
    this.data.stockMovements.unshift(mv);
    return mv;
  }

  private appendAudit(
    actor: User,
    action: string,
    entityType: string,
    entityId: string,
    oldData: Record<string, unknown> | null,
    newData: Record<string, unknown> | null
  ): void {
    this.data.auditLogs.unshift({
      id: crypto.randomUUID(),
      actorId: actor.id,
      actorRole: actor.role,
      action,
      entityType,
      entityId,
      oldData,
      newData,
      createdAt: new Date().toISOString(),
    });
  }

  getSnapshot(): SeedDataset {
    return this.data;
  }

  listOrders(actor: User): OrderWithDetails[] {
    assertPermission(actor, 'view_orders');
    return this.data.purchaseOrders
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((po) => ({
        po,
        items: this.data.poItems.filter((i) => i.poId === po.id),
        approvals: this.approvals.filter((a) => a.poId === po.id),
        agentRuns: this.agentRuns.filter((r) => r.poId === po.id),
      }));
  }

  getOrderDetail(actor: User, poId: string): OrderWithDetails | null {
    assertPermission(actor, 'view_orders');
    const po = this.data.purchaseOrders.find((p) => p.id === poId || p.poNumber === poId);
    if (!po) return null;
    return {
      po,
      items: this.data.poItems.filter((i) => i.poId === po.id),
      approvals: this.approvals.filter((a) => a.poId === po.id),
      agentRuns: this.agentRuns.filter((r) => r.poId === po.id),
    };
  }

  listBudgets(actor: User): Budget[] {
    assertPermission(actor, 'view_budgets');
    return this.data.budgets.slice();
  }

  listAuditLogs(actor: User): AuditLog[] {
    assertPermission(actor, 'view_audit');
    return this.data.auditLogs.slice();
  }

  /**
   * Tạo đơn hàng mới từ luồng AI hoặc thủ công (idempotencyKey chống tạo đơn trùng).
   */
  createOrder(
    actor: User,
    input: {
      departmentId: string;
      supplierId: string;
      budgetMonth?: string;
      expectedDeliveryDate: string | null;
      idempotencyKey?: string;
      isAiGenerated: boolean;
      notes: string;
      submitForApproval?: boolean;
      items: { productId: string; qtyOrdered: number; unitPriceVnd: number; notes?: string }[];
      agentRuns?: AgentRun[];
    }
  ): OrderWithDetails {
    assertPermission(actor, 'create_edit_po');

    if (input.idempotencyKey) {
      const existing = this.data.purchaseOrders.find(
        (p) => p.idempotencyKey === input.idempotencyKey
      );
      if (existing) {
        return this.getOrderDetail(actor, existing.id)!;
      }
    }

    if (input.items.length === 0) {
      throw new Error('Đơn hàng phải có ít nhất một dòng hàng.');
    }
    assertUniqueProductLines(input.items, 'đơn hàng');
    for (const item of input.items) {
      if (
        !this.data.products.some((product) => product.id === item.productId) ||
        !Number.isFinite(item.qtyOrdered) ||
        item.qtyOrdered <= 0 ||
        !Number.isFinite(item.unitPriceVnd) ||
        item.unitPriceVnd <= 0
      ) {
        throw new Error('Dòng hàng trong đơn không hợp lệ.');
      }
    }
    const normalizedItems = input.items.map((item) => ({
      ...item,
      qtyOrdered: Math.round(item.qtyOrdered),
      unitPriceVnd: Math.round(item.unitPriceVnd),
    }));
    if (normalizedItems.some((item) => item.qtyOrdered <= 0 || item.unitPriceVnd <= 0)) {
      throw new Error('Dòng hàng trong đơn không hợp lệ.');
    }

    const budgetMonth = input.budgetMonth || this.data.currentMonth;
    const totalAmountVnd = normalizedItems.reduce(
      (sum, item) => sum + item.qtyOrdered * item.unitPriceVnd,
      0
    );

    const budget = this.data.budgets.find(
      (b) => b.departmentId === input.departmentId && b.fiscalMonth === budgetMonth
    );
    if (!budget) {
      throw new Error(`Chưa có ngân sách cho phòng ban kỳ ${budgetMonth}.`);
    }

    let status: PurchaseOrder['status'] = 'draft';
    if (input.submitForApproval) {
      assertPermission(actor, 'submit_po');
      const check = checkBudgetForAmount(budget, totalAmountVnd);
      status = check.passed ? 'pending_approval' : 'needs_revision';
    }

    const poId = crypto.randomUUID();
    const seq = String(this.data.purchaseOrders.length + 1).padStart(3, '0');
    const po: PurchaseOrder = {
      id: poId,
      poNumber: `PO-SM-${this.data.referenceDate.slice(0, 4)}-${seq}`,
      status,
      departmentId: input.departmentId,
      supplierId: input.supplierId,
      budgetMonth,
      totalAmountVnd,
      expectedDeliveryDate: input.expectedDeliveryDate,
      idempotencyKey: input.idempotencyKey ?? null,
      isAiGenerated: input.isAiGenerated,
      aiModifiedByHuman: false,
      scenarioTag: null,
      notes: input.notes,
      createdBy: actor.id,
      submittedBy: input.submitForApproval ? actor.id : null,
      approvedBy: null,
      approvedAt: null,
      createdAt: new Date().toISOString(),
    };

    const poItems: POItem[] = normalizedItems.map((item) => ({
      id: crypto.randomUUID(),
      poId,
      productId: item.productId,
      qtyOrdered: item.qtyOrdered,
      unitPriceVnd: item.unitPriceVnd,
      lineTotalVnd: item.qtyOrdered * item.unitPriceVnd,
      notes: item.notes ?? null,
    }));

    this.data.purchaseOrders.unshift(po);
    this.data.poItems.push(...poItems);

    if (input.agentRuns?.length) {
      this.agentRuns.push(...input.agentRuns.map((r) => ({ ...r, poId })));
    }

    this.appendAudit(actor, 'PO_CREATED', 'purchase_orders', poId, null, {
      poNumber: po.poNumber,
      status: po.status,
      totalAmountVnd,
    });

    return this.getOrderDetail(actor, poId)!;
  }

  /**
   * Nhân viên mua hàng sửa số lượng/ghi chú đơn hàng và gửi duyệt (hoặc kiểm lại ngân sách nếu đã gửi duyệt).
   */
  reviseAndSubmitOrder(
    actor: User,
    poId: string,
    updates: {
      items?: { productId: string; qtyOrdered: number; unitPriceVnd: number }[];
      notes?: string;
    }
  ): OrderWithDetails {
    assertPermission(actor, 'create_edit_po');
    assertPermission(actor, 'submit_po');

    const idx = this.data.purchaseOrders.findIndex((p) => p.id === poId);
    if (idx === -1) throw new Error('Không tìm thấy đơn hàng.');
    const oldPo = this.data.purchaseOrders[idx];

    if (['sent', 'received', 'reconciled', 'paid', 'cancelled'].includes(oldPo.status)) {
      throw new Error(`Không thể chỉnh sửa đơn hàng đang ở trạng thái "${oldPo.status}".`);
    }
    if (updates.items) {
      if (updates.items.length === 0) {
        throw new Error('Đơn hàng phải có ít nhất một dòng hàng.');
      }
      assertUniqueProductLines(updates.items, 'đơn hàng');
      for (const item of updates.items) {
        if (
          !this.data.products.some((product) => product.id === item.productId) ||
          !Number.isFinite(item.qtyOrdered) ||
          item.qtyOrdered <= 0 ||
          !Number.isFinite(item.unitPriceVnd) ||
          item.unitPriceVnd <= 0
        ) {
          throw new Error('Dòng hàng trong đơn không hợp lệ.');
        }
      }
      if (
        updates.items.some(
          (item) => Math.round(item.qtyOrdered) <= 0 || Math.round(item.unitPriceVnd) <= 0
        )
      ) {
        throw new Error('Dòng hàng trong đơn không hợp lệ.');
      }
    }

    const budgetIdx = this.data.budgets.findIndex(
      (b) => b.departmentId === oldPo.departmentId && b.fiscalMonth === oldPo.budgetMonth
    );
    if (budgetIdx === -1) throw new Error('Không tìm thấy ngân sách tương ứng.');

    let nextTotal = oldPo.totalAmountVnd;
    if (updates.items) {
      this.data.poItems = this.data.poItems.filter((i) => i.poId !== poId);
      const newItems: POItem[] = updates.items.map((item) => ({
        id: crypto.randomUUID(),
        poId,
        productId: item.productId,
        qtyOrdered: Math.round(item.qtyOrdered),
        unitPriceVnd: Math.round(item.unitPriceVnd),
        lineTotalVnd: Math.round(item.qtyOrdered) * Math.round(item.unitPriceVnd),
        notes: null,
      }));
      this.data.poItems.push(...newItems);
      nextTotal = newItems.reduce((s, i) => s + i.lineTotalVnd, 0);
    }

    const revised = reviseSubmittedPO(oldPo, this.data.budgets[budgetIdx], nextTotal);
    const budgetCheck = checkBudgetForAmount(revised.budget, nextTotal);
    const finalPo: PurchaseOrder = {
      ...revised.po,
      notes: updates.notes ?? oldPo.notes,
      submittedBy: actor.id,
      status: budgetCheck.passed ? 'pending_approval' : 'needs_revision',
    };

    this.data.purchaseOrders[idx] = finalPo;
    this.data.budgets[budgetIdx] = revised.budget;

    this.appendAudit(
      actor,
      'PO_REVISED_AND_SUBMITTED',
      'purchase_orders',
      poId,
      { status: oldPo.status, totalAmountVnd: oldPo.totalAmountVnd },
      { status: finalPo.status, totalAmountVnd: finalPo.totalAmountVnd }
    );

    return this.getOrderDetail(actor, poId)!;
  }

  /**
   * Giám đốc duyệt đơn hàng trong một transaction logic (chặn tự duyệt, chống duyệt 2 lần, kiểm & giữ ngân sách).
   */
  approveOrder(actor: User, poId: string, comment = ''): OrderWithDetails {
    assertPermission(actor, 'approve_reject_po');

    const idx = this.data.purchaseOrders.findIndex((p) => p.id === poId);
    if (idx === -1) throw new Error('Không tìm thấy đơn hàng.');
    const po = this.data.purchaseOrders[idx];

    const budgetIdx = this.data.budgets.findIndex(
      (b) => b.departmentId === po.departmentId && b.fiscalMonth === po.budgetMonth
    );
    if (budgetIdx === -1) throw new Error('Không tìm thấy ngân sách tương ứng.');

    const res = approvePOWithBudgetCheck(
      po,
      this.data.budgets[budgetIdx],
      actor.id,
      actor.role
    );

    this.data.purchaseOrders[idx] = res.po;
    this.data.budgets[budgetIdx] = res.budget;
    this.approvals.push({
      id: crypto.randomUUID(),
      poId,
      approverId: actor.id,
      decision: 'approved',
      comment: comment || 'Đã duyệt đơn hàng',
      budgetSnapshotVnd:
        res.budget.allocatedVnd - res.budget.reservedVnd - res.budget.spentVnd,
      createdAt: new Date().toISOString(),
    });

    this.appendAudit(
      actor,
      'PO_APPROVED',
      'purchase_orders',
      poId,
      { status: po.status },
      { status: 'approved', totalAmountVnd: res.po.totalAmountVnd }
    );

    return this.getOrderDetail(actor, poId)!;
  }

  /**
   * Giám đốc từ chối hoặc yêu cầu sửa đơn hàng.
   */
  rejectOrRequestRevision(
    actor: User,
    poId: string,
    decision: 'rejected' | 'needs_revision',
    comment: string
  ): OrderWithDetails {
    assertPermission(actor, 'approve_reject_po');

    const idx = this.data.purchaseOrders.findIndex((p) => p.id === poId);
    if (idx === -1) throw new Error('Không tìm thấy đơn hàng.');
    const po = this.data.purchaseOrders[idx];

    if (po.createdBy === actor.id) {
      throw new Error('Người tạo đơn không được tự xử lý phê duyệt đơn của mình.');
    }

    if (!['pending_approval', 'needs_human'].includes(po.status)) {
      throw new Error(`Không thể ${decision === 'rejected' ? 'từ chối' : 'trả sửa'} đơn đang ở trạng thái "${po.status}".`);
    }

    const updated: PurchaseOrder = { ...po, status: decision };
    this.data.purchaseOrders[idx] = updated;

    const budget = this.data.budgets.find(
      (b) => b.departmentId === po.departmentId && b.fiscalMonth === po.budgetMonth
    );
    const avail = budget ? budget.allocatedVnd - budget.reservedVnd - budget.spentVnd : 0;

    this.approvals.push({
      id: crypto.randomUUID(),
      poId,
      approverId: actor.id,
      decision,
      comment,
      budgetSnapshotVnd: avail,
      createdAt: new Date().toISOString(),
    });

    this.appendAudit(
      actor,
      decision === 'rejected' ? 'PO_REJECTED' : 'PO_RETURNED_FOR_REVISION',
      'purchase_orders',
      poId,
      { status: po.status },
      { status: decision, comment }
    );

    return this.getOrderDetail(actor, poId)!;
  }

  cancelOrder(actor: User, poId: string, reason = ''): OrderWithDetails {
    assertPermission(actor, 'create_edit_po');

    const idx = this.data.purchaseOrders.findIndex((p) => p.id === poId);
    if (idx === -1) throw new Error('Không tìm thấy đơn hàng.');
    const po = this.data.purchaseOrders[idx];

    const budgetIdx = this.data.budgets.findIndex(
      (b) => b.departmentId === po.departmentId && b.fiscalMonth === po.budgetMonth
    );
    if (budgetIdx === -1) throw new Error('Không tìm thấy ngân sách tương ứng.');

    const res = cancelPOWithBudgetRelease(po, this.data.budgets[budgetIdx]);
    const inventoryUpdates: { index: number; qtyOnOrder: number }[] = [];
    if (po.status === 'sent') {
      const items = this.data.poItems.filter((item) => item.poId === poId);
      assertUniqueProductLines(items, 'đơn hàng');
      for (const item of items) {
        const receivedQty = this.data.goodsReceipts
          .filter((receipt) => receipt.poId === poId)
          .flatMap((receipt) => receipt.items)
          .filter((receiptItem) => receiptItem.productId === item.productId)
          .reduce((sum, receiptItem) => sum + receiptItem.qtyReceived, 0);
        const outstandingQty = Math.max(0, item.qtyOrdered - receivedQty);
        const inventoryIdx = this.data.inventory.findIndex(
          (inventory) => inventory.productId === item.productId
        );
        if (inventoryIdx === -1) {
          throw new Error('Không tìm thấy tồn kho cho dòng hàng cần hủy.');
        }
        const inventory = this.data.inventory[inventoryIdx];
        inventoryUpdates.push({
          index: inventoryIdx,
          qtyOnOrder: Math.max(0, inventory.qtyOnOrder - outstandingQty),
        });
      }
    }
    for (const update of inventoryUpdates) {
      this.data.inventory[update.index] = {
        ...this.data.inventory[update.index],
        qtyOnOrder: update.qtyOnOrder,
      };
    }
    this.data.purchaseOrders[idx] = {
      ...res.po,
      notes: reason ? `${res.po.notes}\nHủy: ${reason}` : res.po.notes,
    };
    this.data.budgets[budgetIdx] = res.budget;

    this.appendAudit(
      actor,
      'PO_CANCELLED',
      'purchase_orders',
      poId,
      { status: po.status },
      { status: 'cancelled', reason }
    );

    return this.getOrderDetail(actor, poId)!;
  }

  adjustBudgetAllocation(
    actor: User,
    budgetId: string,
    newAllocatedVnd: number
  ): Budget {
    assertPermission(actor, 'manage_budgets');

    const idx = this.data.budgets.findIndex((b) => b.id === budgetId);
    if (idx === -1) throw new Error('Không tìm thấy bản ghi ngân sách.');
    const oldBudget = this.data.budgets[idx];
    if (!Number.isSafeInteger(newAllocatedVnd) || newAllocatedVnd < 0) {
      throw new Error('Ngân sách phân bổ phải là số nguyên không âm.');
    }
    const rounded = Math.round(newAllocatedVnd);

    if (rounded < oldBudget.reservedVnd + oldBudget.spentVnd) {
      throw new Error(
        `Ngân sách phân bổ mới (${rounded.toLocaleString('vi-VN')} đ) không được nhỏ hơn tổng đã giữ + đã chi (${(oldBudget.reservedVnd + oldBudget.spentVnd).toLocaleString('vi-VN')} đ).`
      );
    }

    const nextBudget: Budget = { ...oldBudget, allocatedVnd: rounded };
    this.data.budgets[idx] = nextBudget;

    this.appendAudit(
      actor,
      'BUDGET_UPDATED',
      'budgets',
      budgetId,
      { allocatedVnd: oldBudget.allocatedVnd },
      { allocatedVnd: rounded }
    );

    return nextBudget;
  }

  // =========================================================================
  // GIAI ĐOẠN 5: KHO (FEFO), HAO HỤT, NHẬN HÀNG, HÓA ĐƠN, 3-WAY MATCH, THANH TOÁN
  // =========================================================================

  listInventorySnapshot(actor: User) {
    assertPermission(actor, 'view_inventory');
    return {
      referenceDate: this.data.referenceDate,
      products: this.data.products,
      inventory: this.data.inventory,
      batches: this.data.productBatches,
      expiringAlerts: getExpiringBatchesAlert(
        this.data.productBatches,
        this.data.referenceDate,
        7
      ),
      movements: this.data.stockMovements.slice(0, 60),
      wasteLogs: this.data.wasteLogs,
      suppliers: this.data.suppliers,
      supplierProducts: this.data.supplierProducts,
      stores: this.data.stores,
    };
  }

  /**
   * Xuất kho cho cửa hàng theo nguyên tắc FEFO (lô hết hạn trước xuất trước).
   */
  issueStockFEFO(
    actor: User,
    input: { productId: string; qtyToIssue: number; storeId: string; note?: string }
  ) {
    assertPermission(actor, 'adjust_inventory');
    if (input.qtyToIssue <= 0) {
      throw new Error('Số lượng xuất kho phải lớn hơn 0.');
    }

    const productBatches = this.data.productBatches.filter(
      (b) => b.productId === input.productId
    );
    const allocation = allocateFEFO(
      productBatches,
      input.qtyToIssue,
      this.data.referenceDate
    );

    if (allocation.shortfallQty > 0 || allocation.allocatedQty === 0) {
      throw new Error(
        `Không đủ hàng còn hạn để xuất theo FEFO (yêu cầu ${input.qtyToIssue}, chỉ xuất được ${allocation.allocatedQty}).`
      );
    }
    const inventory = this.data.inventory.find((i) => i.productId === input.productId);
    if (!inventory || allocation.allocatedQty > inventory.qtyOnHand) {
      throw new Error('Số lượng lô còn hạn không khớp với tồn kho tổng.');
    }

    const movements: StockMovement[] = [];
    for (const step of allocation.allocations) {
      const mv = this.applyStockMovement({
        actor,
        productId: input.productId,
        batchId: step.batchId,
        movementType: 'issue_to_store',
        qtyDelta: -step.qtyAllocated,
        referenceType: 'store_dispatch',
        referenceId: input.storeId,
        storeId: input.storeId,
        note: input.note || `Xuất FEFO lô ${step.batchCode} (HSD ${step.expiryDate})`,
      });
      movements.push(mv);
    }

    this.appendAudit(actor, 'STOCK_ISSUED_FEFO', 'inventory', input.productId, null, {
      storeId: input.storeId,
      qtyIssued: allocation.allocatedQty,
      batches: allocation.allocations.map((a) => a.batchCode),
    });

    return { allocation, movements };
  }

  /**
   * Ghi nhận hao hụt / hủy hàng hết hạn và cập nhật tồn kho qua stock_movements.
   */
  recordWaste(
    actor: User,
    input: {
      productId: string;
      batchId: string | null;
      qtyWasted: number;
      reason: WasteReason;
      actionSuggestion?: string;
    }
  ): WasteLog {
    assertPermission(actor, 'adjust_inventory');
    if (input.qtyWasted <= 0) {
      throw new Error('Số lượng hao hụt phải lớn hơn 0.');
    }

    const sp =
      this.data.supplierProducts.find(
        (s) => s.productId === input.productId && s.isPreferred
      ) ?? this.data.supplierProducts.find((s) => s.productId === input.productId);
    const unitCost = sp?.unitPriceVnd ?? 0;

    this.applyStockMovement({
      actor,
      productId: input.productId,
      batchId: input.batchId,
      movementType: 'waste',
      qtyDelta: -input.qtyWasted,
      referenceType: 'waste_log',
      referenceId: null,
      storeId: null,
      note: `Hủy / Hao hụt (${input.reason})`,
    });

    const log: WasteLog = {
      id: crypto.randomUUID(),
      productId: input.productId,
      batchId: input.batchId,
      qtyWasted: input.qtyWasted,
      reason: input.reason,
      estimatedLossVnd: Math.round(input.qtyWasted * unitCost),
      actionSuggestion:
        input.actionSuggestion ||
        'Giảm lượng đặt chu kỳ tới hoặc áp dụng khuyến mãi đẩy tồn trước hạn 5 ngày.',
      loggedBy: actor.id,
      createdAt: new Date().toISOString(),
    };
    this.data.wasteLogs.unshift(log);

    this.appendAudit(actor, 'WASTE_LOGGED', 'waste_logs', log.id, null, {
      productId: input.productId,
      qtyWasted: input.qtyWasted,
      reason: input.reason,
      estimatedLossVnd: log.estimatedLossVnd,
    });

    return log;
  }

  /**
   * Chuyển PO đã duyệt sang trạng thái Đã gửi NCC và cộng hàng đang về.
   */
  markOrderSent(actor: User, poId: string): OrderWithDetails {
    assertPermission(actor, 'create_edit_po');
    const idx = this.data.purchaseOrders.findIndex((p) => p.id === poId);
    if (idx === -1) throw new Error('Không tìm thấy đơn hàng.');
    const po = this.data.purchaseOrders[idx];
    if (po.status !== 'approved') {
      throw new Error('Chỉ có thể gửi đơn hàng đang ở trạng thái "Đã duyệt".');
    }

    const items = this.data.poItems.filter((i) => i.poId === poId);
    if (items.length === 0) {
      throw new Error('Không thể gửi đơn hàng chưa có dòng hàng.');
    }
    assertUniqueProductLines(items, 'đơn hàng');
    const inventoryUpdates = items.map((item) => {
      const inventoryIdx = this.data.inventory.findIndex(
        (inventory) => inventory.productId === item.productId
      );
      if (inventoryIdx === -1) {
        throw new Error('Không tìm thấy tồn kho cho dòng hàng cần gửi.');
      }
      return {
        index: inventoryIdx,
        qtyOnOrder: this.data.inventory[inventoryIdx].qtyOnOrder + item.qtyOrdered,
      };
    });

    this.data.purchaseOrders[idx] = { ...po, status: 'sent' };
    for (const update of inventoryUpdates) {
      this.data.inventory[update.index] = {
        ...this.data.inventory[update.index],
        qtyOnOrder: update.qtyOnOrder,
      };
    }

    this.appendAudit(actor, 'PO_SENT', 'purchase_orders', poId, { status: 'approved' }, { status: 'sent' });
    return this.getOrderDetail(actor, poId)!;
  }

  /**
   * Nhân viên kho xác nhận nhận hàng từ PO -> tạo GoodsReceipt, lô FEFO mới,
   * tăng tồn kho qua stock_movements và cập nhật trạng thái PO (`partially_received` / `received`).
   */
  receiveGoods(
    actor: User,
    input: {
      poId: string;
      notes?: string;
      items: {
        productId: string;
        qtyReceived: number;
        batchCode: string;
        expiryDate: string;
      }[];
    }
  ): GoodsReceipt {
    assertPermission(actor, 'receive_goods');

    const poIdx = this.data.purchaseOrders.findIndex((p) => p.id === input.poId);
    if (poIdx === -1) throw new Error('Không tìm thấy đơn đặt hàng.');
    const po = this.data.purchaseOrders[poIdx];

    if (!['sent', 'partially_received'].includes(po.status)) {
      throw new Error(`Đơn ${po.poNumber} ở trạng thái "${po.status}", không thể nhập kho.`);
    }

    const poItems = this.data.poItems.filter((i) => i.poId === po.id);
    if (input.items.length === 0) {
      throw new Error('Phiếu nhận hàng phải có ít nhất một dòng hàng.');
    }
    assertUniqueProductLines(input.items, 'phiếu nhận hàng');
    assertUniqueProductLines(poItems, 'đơn hàng');
    const seenBatchCodes = new Set<string>();
    for (const line of input.items) {
      if (!Number.isFinite(line.qtyReceived) || line.qtyReceived <= 0) {
        throw new Error('Số lượng thực nhận không hợp lệ.');
      }
      const batchCode = line.batchCode.trim();
      if (
        !batchCode ||
        seenBatchCodes.has(batchCode) ||
        this.data.productBatches.some((batch) => batch.batchCode === batchCode)
      ) {
        throw new Error(`Mã lô ${batchCode || '(trống)'} đã tồn tại hoặc không hợp lệ.`);
      }
      seenBatchCodes.add(batchCode);
      if (!poItems.some((item) => item.productId === line.productId)) {
        throw new Error(`Sản phẩm ${line.productId} không nằm trong đơn ${po.poNumber}.`);
      }
      const inventory = this.data.inventory.find(
        (entry) => entry.productId === line.productId
      );
      if (!inventory) {
        throw new Error('Không tìm thấy bản ghi tồn kho cho sản phẩm nhận.');
      }
      const nextOnHand = inventory.qtyOnHand + line.qtyReceived;
      if (!Number.isFinite(nextOnHand) || nextOnHand > 99999999999999) {
        throw new Error('Số lượng nhận vượt giới hạn tồn kho.');
      }
      if (
        !isValidIsoDate(line.expiryDate) ||
        line.expiryDate < this.data.referenceDate
      ) {
        throw new Error('Hạn sử dụng phải là ngày hợp lệ và không được ở quá khứ.');
      }
    }

    const prevReceipts = this.data.goodsReceipts.filter((gr) => gr.poId === po.id);
    const prevReceivedByProd = new Map<string, number>();
    for (const gr of prevReceipts) {
      for (const it of gr.items) {
        prevReceivedByProd.set(
          it.productId,
          (prevReceivedByProd.get(it.productId) ?? 0) + it.qtyReceived
        );
      }
    }

    const receiptId = crypto.randomUUID();
    const receiptItems: GoodsReceipt['items'] = [];

    for (const line of input.items) {
      const poItem = poItems.find((i) => i.productId === line.productId);
      if (!poItem) {
        throw new Error(`Sản phẩm ${line.productId} không nằm trong đơn ${po.poNumber}.`);
      }
      const prevQty = prevReceivedByProd.get(line.productId) ?? 0;
      const cumulativeReceived = prevQty + line.qtyReceived;
      const discrepancyQty = cumulativeReceived - poItem.qtyOrdered;

      if (line.qtyReceived > 0) {
        const batchId = crypto.randomUUID();
        this.data.productBatches.push({
          id: batchId,
          productId: line.productId,
          batchCode: line.batchCode,
          receivedAt: new Date().toISOString(),
          expiryDate: line.expiryDate,
          qtyInitial: line.qtyReceived,
          qtyRemaining: 0, // applyStockMovement sẽ cộng lên đúng qtyReceived
          unitCostVnd: poItem.unitPriceVnd,
          status: 'active',
        });

        this.applyStockMovement({
          actor,
          productId: line.productId,
          batchId,
          movementType: 'receipt',
          qtyDelta: line.qtyReceived,
          referenceType: 'goods_receipt',
          referenceId: receiptId,
          storeId: null,
          note: `Nhập kho từ ${po.poNumber} (Lô ${line.batchCode})`,
        });

        const invIdx = this.data.inventory.findIndex((i) => i.productId === line.productId);
        if (invIdx !== -1) {
          this.data.inventory[invIdx] = {
            ...this.data.inventory[invIdx],
            qtyOnOrder: Math.max(0, this.data.inventory[invIdx].qtyOnOrder - line.qtyReceived),
          };
        }
      }

      receiptItems.push({
        id: crypto.randomUUID(),
        poItemId: poItem.id,
        productId: line.productId,
        qtyReceived: line.qtyReceived,
        batchCode: line.batchCode,
        expiryDate: line.expiryDate,
        discrepancyQty,
        discrepancyNote:
          discrepancyQty < 0
            ? `Thiếu ${Math.abs(discrepancyQty)} so với ${po.poNumber}`
            : discrepancyQty > 0
              ? `Dư ${discrepancyQty} so với ${po.poNumber}`
              : null,
      });
    }

    // Kiểm tra tổng thể xem toàn bộ các dòng của PO đã đủ hay mới nhận một phần
    const isComplete = poItems.every((pi) => {
      const prev = prevReceivedByProd.get(pi.productId) ?? 0;
      const nowLine = input.items.find((x) => x.productId === pi.productId)?.qtyReceived ?? 0;
      return prev + nowLine >= pi.qtyOrdered;
    });

    const grn: GoodsReceipt = {
      id: receiptId,
      receiptNumber: `GRN-SM-${this.data.referenceDate.slice(0, 4)}-${String(
        this.data.goodsReceipts.length + 1
      ).padStart(3, '0')}`,
      poId: po.id,
      receivedBy: actor.id,
      receivedAt: new Date().toISOString(),
      status: isComplete ? 'complete' : 'partial',
      notes: input.notes || (isComplete ? 'Nhận đủ hàng theo PO.' : 'Nhận một phần (giao thiếu).'),
      items: receiptItems,
    };
    this.data.goodsReceipts.unshift(grn);

    const nextPoStatus = isComplete ? 'received' : 'partially_received';
    this.data.purchaseOrders[poIdx] = { ...po, status: nextPoStatus };

    this.appendAudit(
      actor,
      'GOODS_RECEIVED',
      'goods_receipts',
      receiptId,
      { poStatus: po.status },
      { poStatus: nextPoStatus, receiptNumber: grn.receiptNumber, status: grn.status }
    );

    return grn;
  }

  listReceivingAndFinance(actor: User) {
    assertPermission(actor, 'view_orders');
    return {
      purchaseOrders: this.data.purchaseOrders,
      poItems: this.data.poItems,
      goodsReceipts: this.data.goodsReceipts,
      invoices: this.data.invoices,
      payments: this.payments,
      matchResults: Object.fromEntries(this.matchResults.entries()),
    };
  }

  /**
   * Kế toán nhập hóa đơn nhà cung cấp cho một PO đã nhận hàng.
   */
  createInvoice(
    actor: User,
    input: {
      poId: string;
      invoiceNumber: string;
      invoiceDate?: string;
      dueDate?: string;
      rawNote?: string;
      items: { productId: string; qtyInvoiced: number; unitPriceVnd: number }[];
    }
  ): Invoice {
    assertPermission(actor, 'manage_invoices');

    const po = this.data.purchaseOrders.find((p) => p.id === input.poId);
    if (!po) throw new Error('Không tìm thấy đơn hàng để lập hóa đơn.');
    if (!['partially_received', 'received', 'reconciled'].includes(po.status)) {
      throw new Error('Chỉ nhập hóa đơn cho đơn hàng đã có phiếu nhận hàng.');
    }

    if (input.items.length === 0) {
      throw new Error('Hóa đơn phải có ít nhất một dòng hàng.');
    }
    assertUniqueProductLines(input.items, 'hóa đơn');
    for (const item of input.items) {
      if (
        !Number.isFinite(item.qtyInvoiced) ||
        item.qtyInvoiced <= 0 ||
        !Number.isFinite(item.unitPriceVnd) ||
        item.unitPriceVnd <= 0 ||
        !this.data.products.some((product) => product.id === item.productId)
      ) {
        throw new Error('Dòng hàng trên hóa đơn không hợp lệ.');
      }
    }
    const items = input.items.map((i) => ({
      id: crypto.randomUUID(),
      productId: i.productId,
      qtyInvoiced: i.qtyInvoiced,
      unitPriceVnd: Math.round(i.unitPriceVnd),
      lineTotalVnd: Math.round(i.qtyInvoiced * Math.round(i.unitPriceVnd)),
    }));
    const totalAmountVnd = items.reduce((s, i) => s + i.lineTotalVnd, 0);

    const inv: Invoice = {
      id: crypto.randomUUID(),
      invoiceNumber: input.invoiceNumber,
      poId: po.id,
      supplierId: po.supplierId,
      invoiceDate: input.invoiceDate || this.data.referenceDate,
      dueDate: input.dueDate || this.data.referenceDate,
      totalAmountVnd,
      taxVnd: 0,
      status: 'pending',
      rawNote: input.rawNote || '',
      createdBy: actor.id,
      items,
    };
    this.data.invoices.unshift(inv);

    this.appendAudit(actor, 'INVOICE_CREATED', 'invoices', inv.id, null, {
      invoiceNumber: inv.invoiceNumber,
      poNumber: po.poNumber,
      totalAmountVnd,
    });

    return inv;
  }

  /**
   * Chạy Đối chiếu 3 bên (PO ↔ Phiếu nhập kho ↔ Hóa đơn) và nạp skill `three-way-match`.
   */
  runThreeWayMatch(
    actor: User,
    invoiceId: string,
    tolerance?: ThreeWayMatchTolerance
  ): ThreeWayMatchResult {
    assertPermission(actor, 'manage_invoices');

    const invIdx = this.data.invoices.findIndex((i) => i.id === invoiceId);
    if (invIdx === -1) throw new Error('Không tìm thấy hóa đơn.');
    const invoice = this.data.invoices[invIdx];

    const poIdx = this.data.purchaseOrders.findIndex((p) => p.id === invoice.poId);
    if (poIdx === -1) throw new Error('Không tìm thấy PO liên kết hóa đơn.');
    const po = this.data.purchaseOrders[poIdx];
    const poItems = this.data.poItems.filter((i) => i.poId === po.id);

    const result = evaluateThreeWayMatch({
      po,
      poItems,
      receipts: this.data.goodsReceipts,
      invoice,
      tolerance,
    });

    this.matchResults.set(invoiceId, result);
    this.data.invoices[invIdx] = {
      ...invoice,
      status: result.passed ? 'matched' : 'discrepancy',
    };

    if (result.passed) {
      this.data.purchaseOrders[poIdx] = { ...po, status: 'reconciled' };
    }

    this.agentRuns.push({
      id: crypto.randomUUID(),
      runGroupId: crypto.randomUUID(),
      poId: po.id,
      agentName: 'three_way_match',
      stepOrder: 1,
      status: result.passed ? 'completed' : 'error',
      inputSummary: `Đối chiếu 3 bên ${po.poNumber} ↔ ${invoice.invoiceNumber}`,
      outputJson: { status: result.status, passed: result.passed, amountDiffVnd: result.amountDiffVnd },
      reasoning: result.recommendation,
      confidence: 0.99,
      skillsUsed: result.skillsUsed,
      tokenUsage: 0,
      durationMs: 12,
      errorMessage: result.passed ? null : result.recommendation,
      isDemoReplay: true,
      createdAt: new Date().toISOString(),
    });

    this.appendAudit(actor, 'THREE_WAY_MATCH_RUN', 'invoices', invoiceId, null, {
      status: result.status,
      passed: result.passed,
      amountDiffVnd: result.amountDiffVnd,
    });

    return result;
  }

  /**
   * Kế toán thực hiện thanh toán giả lập cho hóa đơn đã đối chiếu khớp (`matched` / `reconciled`).
   * Chuyển ngân sách từ `reservedVnd` sang `spentVnd`.
   */
  executeSimulatedPayment(
    actor: User,
    invoiceId: string,
    referenceCode?: string
  ): { payment: Payment; budget: Budget } {
    assertPermission(actor, 'record_payments');

    const invIdx = this.data.invoices.findIndex((i) => i.id === invoiceId);
    if (invIdx === -1) throw new Error('Không tìm thấy hóa đơn.');
    const invoice = this.data.invoices[invIdx];

    if (invoice.status === 'paid') {
      throw new Error(`Hóa đơn ${invoice.invoiceNumber} đã được thanh toán trước đó.`);
    }
    if (invoice.status !== 'matched' && invoice.status !== 'approved_for_payment') {
      throw new Error(
        `Không thể thanh toán hóa đơn ở trạng thái "${invoice.status}". Phải đối chiếu 3 bên khớp trước.`
      );
    }

    const poIdx = this.data.purchaseOrders.findIndex((p) => p.id === invoice.poId);
    if (poIdx === -1) throw new Error('Không tìm thấy PO liên kết.');
    const po = this.data.purchaseOrders[poIdx];
    if (po.status !== 'reconciled') {
      throw new Error(`Đơn ${po.poNumber} chưa ở trạng thái "Đã đối chiếu".`);
    }

    const budgetIdx = this.data.budgets.findIndex(
      (b) => b.departmentId === po.departmentId && b.fiscalMonth === po.budgetMonth
    );
    if (budgetIdx === -1) throw new Error('Không tìm thấy ngân sách tương ứng.');

    const oldBudget = this.data.budgets[budgetIdx];
    if (oldBudget.reservedVnd < po.totalAmountVnd) {
      throw new Error('Ngân sách đã giữ không đủ để tất toán đơn hàng này.');
    }
    const reservedAfterPayment = oldBudget.reservedVnd - po.totalAmountVnd;
    const spentAfterPayment = oldBudget.spentVnd + invoice.totalAmountVnd;
    if (reservedAfterPayment + spentAfterPayment > oldBudget.allocatedVnd) {
      throw new Error('Thanh toán sẽ vượt quá ngân sách được phân bổ.');
    }
    const nextBudget: Budget = {
      ...oldBudget,
      reservedVnd: reservedAfterPayment,
      spentVnd: spentAfterPayment,
    };
    this.data.budgets[budgetIdx] = nextBudget;

    const payment: Payment = {
      id: crypto.randomUUID(),
      paymentNumber: `PAY-SM-${this.data.referenceDate.slice(0, 4)}-${String(
        this.payments.length + 1
      ).padStart(3, '0')}`,
      invoiceId: invoice.id,
      poId: po.id,
      amountVnd: invoice.totalAmountVnd,
      paymentMethod: 'bank_transfer_sim',
      status: 'completed',
      paidBy: actor.id,
      paidAt: new Date().toISOString(),
      referenceCode: referenceCode || `SIM-${Date.now().toString().slice(-6)}`,
    };
    this.payments.unshift(payment);

    this.data.invoices[invIdx] = { ...invoice, status: 'paid' };
    this.data.purchaseOrders[poIdx] = { ...po, status: 'paid' };

    this.appendAudit(actor, 'PAYMENT_COMPLETED', 'payments', payment.id, null, {
      paymentNumber: payment.paymentNumber,
      poNumber: po.poNumber,
      amountVnd: payment.amountVnd,
    });

    return { payment, budget: nextBudget };
  }
}

const globalForErp = globalThis as unknown as { __suongMaiErpStore?: ErpStore };

export function getServerErpStore(): ErpStore {
  if (!globalForErp.__suongMaiErpStore) {
    globalForErp.__suongMaiErpStore = new ErpStore();
  }
  return globalForErp.__suongMaiErpStore;
}

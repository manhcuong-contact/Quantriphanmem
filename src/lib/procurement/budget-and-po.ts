import type { Budget, POStatus, PurchaseOrder, UserRole } from '@/types/domain';

export interface BudgetCheckResult {
  passed: boolean;
  allocatedVnd: number;
  reservedVnd: number;
  spentVnd: number;
  availableVnd: number;
  requestedVnd: number;
  shortfallVnd: number;
  utilizationPct: number;
  message: string;
}

export const PO_STATUS_LABELS: Record<POStatus, string> = {
  draft: 'Nháp',
  pending_budget_check: 'Chờ kiểm ngân sách',
  needs_revision: 'Cần sửa',
  pending_approval: 'Chờ duyệt',
  approved: 'Đã duyệt',
  sent: 'Đã gửi NCC',
  partially_received: 'Nhận một phần',
  received: 'Nhận đủ',
  reconciled: 'Đã đối chiếu',
  paid: 'Đã thanh toán',
  rejected: 'Từ chối',
  cancelled: 'Đã hủy',
  needs_human: 'Cần người xử lý',
};

export const PO_VALID_TRANSITIONS: Record<POStatus, readonly POStatus[]> = {
  draft: ['pending_budget_check', 'needs_human', 'cancelled'],
  pending_budget_check: ['pending_approval', 'needs_revision', 'needs_human', 'cancelled'],
  needs_revision: ['pending_budget_check', 'draft', 'needs_human', 'cancelled'],
  pending_approval: ['approved', 'rejected', 'needs_revision', 'needs_human', 'cancelled'],
  approved: ['sent', 'pending_budget_check', 'cancelled'],
  sent: ['partially_received', 'received', 'cancelled'],
  partially_received: ['partially_received', 'received', 'reconciled', 'needs_human'],
  received: ['reconciled', 'needs_human'],
  reconciled: ['paid'],
  paid: [],
  rejected: [],
  cancelled: [],
  needs_human: ['pending_budget_check', 'pending_approval', 'needs_revision', 'cancelled'],
};

/**
 * Ngân sách khả dụng = ngân sách - đã giữ - đã chi.
 */
export function calculateAvailableBudget(
  budget: Pick<Budget, 'allocatedVnd' | 'reservedVnd' | 'spentVnd'>
): number {
  return budget.allocatedVnd - budget.reservedVnd - budget.spentVnd;
}

/**
 * Kiểm tra ngân sách cho một số tiền đặt hàng (VND số nguyên).
 */
export function checkBudgetForAmount(
  budget: Pick<Budget, 'allocatedVnd' | 'reservedVnd' | 'spentVnd'>,
  requestedVnd: number
): BudgetCheckResult {
  if (!Number.isFinite(requestedVnd) || requestedVnd < 0) {
    throw new Error('Số tiền yêu cầu phải là số hữu hạn không âm.');
  }

  const availableVnd = calculateAvailableBudget(budget);
  const shortfallVnd = Math.max(0, requestedVnd - availableVnd);
  const passed = requestedVnd <= availableVnd;
  const committedAfter = budget.reservedVnd + budget.spentVnd + (passed ? requestedVnd : 0);
  const utilizationPct =
    budget.allocatedVnd > 0
      ? Number(((committedAfter / budget.allocatedVnd) * 100).toFixed(1))
      : 100;

  return {
    passed,
    allocatedVnd: budget.allocatedVnd,
    reservedVnd: budget.reservedVnd,
    spentVnd: budget.spentVnd,
    availableVnd,
    requestedVnd,
    shortfallVnd,
    utilizationPct,
    message: passed
      ? `Đạt ngân sách (còn khả dụng ${availableVnd.toLocaleString('vi-VN')} đ, đủ cho đơn ${requestedVnd.toLocaleString('vi-VN')} đ).`
      : `Vượt ngân sách khả dụng ${shortfallVnd.toLocaleString('vi-VN')} đ (khả dụng ${availableVnd.toLocaleString('vi-VN')} đ < yêu cầu ${requestedVnd.toLocaleString('vi-VN')} đ).`,
  };
}

export function canTransitionPOStatus(from: POStatus, to: POStatus): boolean {
  return PO_VALID_TRANSITIONS[from].includes(to);
}

export function assertValidPOTransition(from: POStatus, to: POStatus): void {
  if (!canTransitionPOStatus(from, to)) {
    throw new Error(
      `Không thể chuyển trạng thái đơn hàng từ "${PO_STATUS_LABELS[from]}" sang "${PO_STATUS_LABELS[to]}".`
    );
  }
}

/**
 * Mô phỏng logic duyệt đơn trong một transaction:
 * - Kiểm tra vai trò (director / admin)
 * - Cấm tự duyệt đơn mình tạo
 * - Chống bấm duyệt 2 lần
 * - Kiểm tra và giữ ngân sách khả dụng
 */
export function approvePOWithBudgetCheck(
  po: PurchaseOrder,
  budget: Budget,
  approverId: string,
  approverRole: UserRole,
  nowIso: string = new Date().toISOString()
): { po: PurchaseOrder; budget: Budget } {
  if (approverRole !== 'director' && approverRole !== 'admin') {
    throw new Error('Chỉ Giám đốc (hoặc Quản trị) mới có quyền phê duyệt đơn hàng.');
  }

  if (po.createdBy === approverId) {
    throw new Error('Người tạo đơn không được tự duyệt đơn hàng của chính mình.');
  }

  if (po.status !== 'pending_approval') {
    throw new Error(
      `Đơn hàng ${po.poNumber} đang ở trạng thái "${PO_STATUS_LABELS[po.status]}", không thể duyệt lại.`
    );
  }

  const check = checkBudgetForAmount(budget, po.totalAmountVnd);
  if (!check.passed) {
    throw new Error(check.message);
  }

  return {
    po: {
      ...po,
      status: 'approved',
      approvedBy: approverId,
      approvedAt: nowIso,
    },
    budget: {
      ...budget,
      reservedVnd: budget.reservedVnd + po.totalAmountVnd,
    },
  };
}

/**
 * Hủy đơn hàng và hoàn trả ngân sách đã giữ nếu đơn đã qua bước duyệt.
 */
export function cancelPOWithBudgetRelease(
  po: PurchaseOrder,
  budget: Budget
): { po: PurchaseOrder; budget: Budget } {
  assertValidPOTransition(po.status, 'cancelled');

  const hadReserved = po.status === 'approved' || po.status === 'sent';
  const nextReserved = hadReserved
    ? Math.max(0, budget.reservedVnd - po.totalAmountVnd)
    : budget.reservedVnd;

  return {
    po: {
      ...po,
      status: 'cancelled',
    },
    budget: {
      ...budget,
      reservedVnd: nextReserved,
    },
  };
}

/**
 * Khi đơn đã gửi duyệt bị sửa: bắt buộc quay về trạng thái chờ kiểm ngân sách lại
 * (và hoàn trả ngân sách đã giữ nếu trước đó đã được duyệt).
 */
export function reviseSubmittedPO(
  po: PurchaseOrder,
  budget: Budget,
  newTotalAmountVnd: number
): { po: PurchaseOrder; budget: Budget } {
  const wasReserved = po.status === 'approved';
  const nextReserved = wasReserved
    ? Math.max(0, budget.reservedVnd - po.totalAmountVnd)
    : budget.reservedVnd;

  return {
    po: {
      ...po,
      status: 'pending_budget_check',
      totalAmountVnd: Math.round(newTotalAmountVnd),
      approvedBy: null,
      approvedAt: null,
      aiModifiedByHuman: po.isAiGenerated ? true : po.aiModifiedByHuman,
    },
    budget: {
      ...budget,
      reservedVnd: nextReserved,
    },
  };
}

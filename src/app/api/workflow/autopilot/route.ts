import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUserWithPermission } from '@/lib/auth/session';
import { resolveProcurementRequest } from '@/lib/agents/procurement-request';
import { runProcurementOrchestrator } from '@/lib/agents/orchestrator';
import { approveOrderAsAIDirector, getAIDirector } from '@/lib/agents/ai-director';
import { checkBudgetForAmount } from '@/lib/procurement/budget-and-po';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';
import { addDaysVN, formatVND } from '@/lib/timezone';
import { handleApiError } from '@/lib/http/api-error';
import type { Payment, PurchaseOrder, UserRole } from '@/types/domain';
import type { OfficeStationId } from '@/app/api/office/state/route';

const WorkflowActionSchema = z.object({
  action: z.literal('start'),
  request: z.string().trim().min(5).max(1000),
  requestId: z.string().uuid(),
});

export interface AutoPilotStep {
  stepNumber: number;
  actorId: OfficeStationId;
  actorLabel: string;
  targetZoneId: OfficeStationId;
  title: string;
  detail: string;
  status: 'completed' | 'warning' | 'blocked' | 'waiting_approval';
}

function getSystemUser(
  users: ReturnType<ReturnType<typeof getServerErpStore>['getSnapshot']>['users'],
  role: UserRole
) {
  const user = users.find((candidate) => candidate.role === role && candidate.isActive);
  if (!user) {
    throw new Error(`Không tìm thấy tài khoản hệ thống đang hoạt động với vai trò ${role}.`);
  }
  return user;
}

function createInitialSteps(poNumber: string, totalAmountVnd: number): AutoPilotStep[] {
  return [
    {
      stepNumber: 1,
      actorId: 'forecast',
      actorLabel: 'Minh (Kho & Dự báo)',
      targetZoneId: 'sourcing',
      title: 'Phân tích yêu cầu, tồn kho, ROP & FEFO',
      detail: 'Agent đã kiểm tra nhu cầu và xác định mặt hàng cần xử lý.',
      status: 'completed',
    },
    {
      stepNumber: 2,
      actorId: 'sourcing',
      actorLabel: 'Lan (Tìm nguồn)',
      targetZoneId: 'po_negotiation',
      title: 'Đánh giá và chọn nhà cung cấp',
      detail: 'Agent đã xếp hạng nhà cung cấp theo giá, thời gian giao và độ tin cậy.',
      status: 'completed',
    },
    {
      stepNumber: 3,
      actorId: 'po_negotiation',
      actorLabel: 'Hải (Đặt hàng PO)',
      targetZoneId: 'auditor',
      title: `Lập đề xuất ${poNumber}`,
      detail: `Agent đã tạo đề xuất trị giá ${formatVND(totalAmountVnd)}.`,
      status: 'completed',
    },
    {
      stepNumber: 4,
      actorId: 'auditor',
      actorLabel: 'Hoa (Kiểm soát ngân sách)',
      targetZoneId: 'director',
      title: 'Kiểm tra ngân sách',
      detail: `Ngân sách đạt yêu cầu cho đề xuất ${formatVND(totalAmountVnd)}.`,
      status: 'completed',
    },
  ];
}

function getBudgetGateReason(
  store: ReturnType<typeof getServerErpStore>,
  poId: string
): string {
  const snapshot = store.getSnapshot();
  const po = snapshot.purchaseOrders.find((candidate) => candidate.id === poId);
  if (!po) throw new Error('Không tìm thấy đơn hàng để kiểm tra ngân sách.');
  const budget = snapshot.budgets.find(
    (candidate) =>
      candidate.departmentId === po.departmentId && candidate.fiscalMonth === po.budgetMonth
  );
  if (!budget) throw new Error(`Không tìm thấy ngân sách cho đơn ${po.poNumber}.`);
  return checkBudgetForAmount(budget, po.totalAmountVnd).message;
}

async function continueAfterAIDecision(poId: string) {
  const response = await continueWorkflow(poId);
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || 'AI Giám đốc đã duyệt nhưng không thể tiếp tục quy trình.');
  }
  return result as {
    finalStatus: PurchaseOrder['status'];
    poId: string;
    poNumber: string;
    steps: AutoPilotStep[];
  };
}

async function startWorkflow(request: string, requestId: string) {
  const store = getServerErpStore();
  const snap = store.getSnapshot();
  const existing = snap.purchaseOrders.find((po) => po.idempotencyKey === `autopilot-${requestId}`);
  if (existing) {
    const steps = createInitialSteps(existing.poNumber, existing.totalAmountVnd);
    if (existing.status === 'pending_approval') {
      approveOrderAsAIDirector(
        store,
        existing.id,
        'Auditor đã xác nhận ngân sách khả dụng và trạng thái đơn hợp lệ.'
      );
    }
    if (
      ['approved', 'sent', 'partially_received', 'received', 'reconciled'].includes(
        existing.status
      ) ||
      existing.status === 'pending_approval'
    ) {
      const continuation = await continueAfterAIDecision(existing.id);
      return NextResponse.json({
        request,
        finalStatus: continuation.finalStatus,
        poId: existing.id,
        poNumber: existing.poNumber,
        totalAmountVnd: existing.totalAmountVnd,
        steps: [...steps, ...continuation.steps],
      });
    }
    if (existing.status === 'needs_revision') {
      steps[3] = {
        ...steps[3],
        title: 'Dừng để xử lý ngân sách',
        detail: getBudgetGateReason(store, existing.id),
        status: 'blocked',
      };
    }
    return NextResponse.json({
      request,
      finalStatus: existing.status,
      poId: existing.id,
      poNumber: existing.poNumber,
      totalAmountVnd: existing.totalAmountVnd,
      steps,
    });
  }

  const intent = resolveProcurementRequest(request, snap);
  const orch = await runProcurementOrchestrator(
    {
      scenario: intent.scenario,
      requestedSkus: intent.requestedSkus,
      departmentCode: intent.departmentCode,
      mode: process.env.GEMINI_API_KEY?.trim() ? 'gemini' : 'demo',
      untrustedSupplierNote: request,
    },
    snap
  );

  if (!orch.draftPO) {
    const steps: AutoPilotStep[] = [
      {
        stepNumber: 1,
        actorId: 'forecast',
        actorLabel: 'Minh (Kho & Dự báo)',
        targetZoneId: 'sourcing',
        title: 'Phân tích yêu cầu và tồn kho',
        detail:
          orch.runs.find((run) => run.agentName === 'forecast')?.reasoning ??
          'Chưa thể tạo đề xuất tự động; cần kiểm tra các mặt hàng cần người quyết định.',
        status: 'warning',
      },
    ];
    return NextResponse.json({
      request,
      scenario: intent.scenario,
      finalStatus: orch.finalPOStatus,
      poId: null,
      poNumber: null,
      totalAmountVnd: 0,
      steps,
      needsHumanItems: orch.needsHumanItems.map((item) => ({
        sku: item.sku,
        productName: item.productName,
        reason: item.reason,
      })),
    });
  }

  const draftPO = orch.draftPO;
  const steps = createInitialSteps(draftPO.poNumber, draftPO.totalAmountVnd);
  const forecastRun = orch.runs.find((run) => run.agentName === 'forecast');
  const sourcingRun = orch.runs.find((run) => run.agentName === 'sourcing');
  const poRun = [...orch.runs].reverse().find((run) => run.agentName === 'po_negotiation');
  const auditorRun = [...orch.runs].reverse().find((run) => run.agentName === 'auditor');
  if (forecastRun) steps[0].detail = forecastRun.reasoning;
  if (sourcingRun) steps[1].detail = sourcingRun.reasoning;
  if (poRun) steps[2].detail = poRun.reasoning;
  if (auditorRun) steps[3].detail = auditorRun.reasoning;

  const budget = snap.budgets.find(
    (candidate) =>
      candidate.departmentId === draftPO.departmentId &&
      candidate.fiscalMonth === draftPO.budgetMonth
  );
  if (!budget) {
    throw new Error(
      `Không tìm thấy ngân sách cho đề xuất của phòng ${draftPO.departmentName}.`
    );
  }
  const budgetCheck = checkBudgetForAmount(budget, draftPO.totalAmountVnd);
  const budgetSummary = {
    allocatedVnd: budget.allocatedVnd,
    reservedVnd: budget.reservedVnd,
    spentVnd: budget.spentVnd,
    availableVnd: budgetCheck.availableVnd,
    requestedVnd: draftPO.totalAmountVnd,
    passed: budgetCheck.passed,
    shortfallVnd: budgetCheck.shortfallVnd,
  };

  if (!budgetCheck.passed || orch.finalPOStatus !== 'pending_approval') {
    const reason = !budgetCheck.passed
      ? budgetCheck.message
      : auditorRun?.reasoning ?? 'Đề xuất cần xử lý ngoại lệ trước khi tạo đơn.';
    steps[3] = {
      ...steps[3],
      title: 'Dừng để xử lý ngân sách',
      detail: reason,
      status: 'blocked',
    };
    return NextResponse.json({
      request,
      scenario: intent.scenario,
      finalStatus: 'needs_human',
      poId: null,
      poNumber: null,
      totalAmountVnd: draftPO.totalAmountVnd,
      budgetSummary,
      needsHumanItems: orch.needsHumanItems.map((item) => ({
        sku: item.sku,
        productName: item.productName,
        reason: item.reason,
      })),
      steps,
      demoBanner: orch.demoBanner,
    });
  }

  const buyer = getSystemUser(snap.users, 'buyer');
  const created = store.createOrder(buyer, {
    departmentId: draftPO.departmentId,
    supplierId: draftPO.supplierId,
    budgetMonth: draftPO.budgetMonth,
    expectedDeliveryDate: draftPO.expectedDeliveryDate,
    idempotencyKey: `autopilot-${requestId}`,
    isAiGenerated: true,
    notes: `Yêu cầu: ${request}`,
    submitForApproval: true,
    items: draftPO.items.map((item) => ({
      productId: item.productId,
      qtyOrdered: item.qtyOrdered,
      unitPriceVnd: item.unitPriceVnd,
      notes: item.note,
    })),
    agentRuns: orch.runs,
  });
  steps[2].title = `Lập đề xuất ${created.po.poNumber}`;

  let finalStatus = created.po.status;
  if (
    created.po.status === 'pending_approval' &&
    orch.finalPOStatus === 'pending_approval'
  ) {
    approveOrderAsAIDirector(
      store,
      created.po.id,
      'Auditor đã xác nhận ngân sách khả dụng và trạng thái đơn hợp lệ.'
    );
    const continuation = await continueAfterAIDecision(created.po.id);
    steps.push(...continuation.steps);
    finalStatus = continuation.finalStatus;
  } else {
    const reason =
      created.po.status === 'needs_revision'
        ? getBudgetGateReason(store, created.po.id)
        : auditorRun?.reasoning ??
          `Đề xuất chưa qua kiểm tra tự động (${orch.finalPOStatus}).`;
    if (created.po.status === 'pending_approval') {
      store.rejectOrRequestRevision(
        getAIDirector(store),
        created.po.id,
        'needs_revision',
        `AI Giám đốc trả lại đề xuất vì chưa đủ điều kiện tự duyệt: ${reason}`
      );
      finalStatus = 'needs_revision';
    }
    steps[3] = {
      ...steps[3],
      title: 'Dừng để xử lý ngân sách',
      detail: reason,
      status: 'blocked',
    };
  }

  return NextResponse.json({
    request,
    scenario: intent.scenario,
    finalStatus,
    poId: created.po.id,
    poNumber: created.po.poNumber,
    totalAmountVnd: created.po.totalAmountVnd,
    steps,
    budgetSummary,
    demoBanner: orch.demoBanner,
  });
}

async function continueWorkflow(poId: string) {
  const store = getServerErpStore();
  const snap = store.getSnapshot();
  const po = snap.purchaseOrders.find((candidate) => candidate.id === poId);
  if (!po) {
    return NextResponse.json({ error: 'Không tìm thấy đơn hàng cần tiếp tục.' }, { status: 404 });
  }
  if (po.status === 'paid') {
    return NextResponse.json({ finalStatus: 'paid', poId, poNumber: po.poNumber, steps: [] });
  }
  if (!['approved', 'sent', 'partially_received', 'received', 'reconciled'].includes(po.status)) {
    return NextResponse.json(
      { error: 'Đơn hàng chưa được phê duyệt hoặc không thể tiếp tục ở trạng thái hiện tại.' },
      { status: 409 }
    );
  }

  const buyer = getSystemUser(snap.users, 'buyer');
  const warehouse = getSystemUser(snap.users, 'warehouse');
  const accountant = getSystemUser(snap.users, 'accountant');
  const steps: AutoPilotStep[] = [];

  let currentStatus: PurchaseOrder['status'] = po.status;
  if (currentStatus === 'approved') {
    store.markOrderSent(buyer, poId);
    currentStatus = 'sent';
    steps.push({
      stepNumber: 5,
      actorId: 'director',
      actorLabel: 'Lan Anh (AI Giám đốc)',
      targetZoneId: 'forecast',
      title: `Gửi đơn ${po.poNumber} cho nhà cung cấp`,
      detail: 'AI Giám đốc đã tự duyệt theo chính sách ngân sách; Agent mua hàng gửi đơn.',
      status: 'completed',
    });
  }

  if (currentStatus === 'sent' || currentStatus === 'partially_received') {
    const received = snap.goodsReceipts
      .filter((receipt) => receipt.poId === poId)
      .flatMap((receipt) => receipt.items)
      .reduce((totals, item) => {
        totals.set(item.productId, (totals.get(item.productId) ?? 0) + item.qtyReceived);
        return totals;
      }, new Map<string, number>());
    const lines = snap.poItems
      .filter((item) => item.poId === poId)
      .map((item) => ({
        item,
        qtyRemaining: Math.max(0, item.qtyOrdered - (received.get(item.productId) ?? 0)),
      }))
      .filter((line) => line.qtyRemaining > 0);

    if (lines.length > 0) {
      const receiptSequence =
        snap.goodsReceipts.filter((receipt) => receipt.poId === poId).length + 1;
      store.receiveGoods(warehouse, {
        poId,
        notes: 'Agent kho đã xác nhận lô hàng và cập nhật tồn kho FEFO.',
        items: lines.map(({ item, qtyRemaining }, index) => {
          const product = snap.products.find((candidate) => candidate.id === item.productId);
          if (!product) throw new Error(`Không tìm thấy sản phẩm ${item.productId}.`);
          return {
            productId: item.productId,
            qtyReceived: qtyRemaining,
            batchCode: `LOT-AUTO-${poId.slice(0, 8)}-${receiptSequence}-${index + 1}`,
            expiryDate: addDaysVN(snap.referenceDate, product.shelfLifeDays),
          };
        }),
      });
    }
    currentStatus =
      snap.purchaseOrders.find((candidate) => candidate.id === poId)?.status ?? currentStatus;

    steps.push({
      stepNumber: 6,
      actorId: 'forecast',
      actorLabel: 'Minh (Kho trung tâm)',
      targetZoneId: 'auditor',
      title: 'Nhận hàng và cập nhật lô FEFO',
      detail: 'Agent kho đã ghi nhận hàng nhận, hạn sử dụng và tồn kho.',
      status: 'completed',
    });
  }

  const invoice = snap.invoices.find((candidate) => candidate.poId === poId);
  const currentInvoice =
    invoice ??
    (currentStatus === 'received'
      ? store.createInvoice(accountant, {
          poId,
          invoiceNumber: `INV-AUTO-${poId.slice(0, 8).toUpperCase()}`,
          items: snap.poItems
            .filter((item) => item.poId === poId)
            .map((item) => ({
              productId: item.productId,
              qtyInvoiced: item.qtyOrdered,
              unitPriceVnd: item.unitPriceVnd,
            })),
        })
      : null);

  if (!currentInvoice && currentStatus !== 'reconciled') {
    return NextResponse.json(
      { error: 'Chưa thể tạo hóa đơn vì đơn hàng chưa được nhận đủ.' },
      { status: 409 }
    );
  }

  let payment: Payment | null = null;
  if (currentInvoice) {
    const match = store.runThreeWayMatch(accountant, currentInvoice.id);
    if (!match.passed) {
      steps.push({
        stepNumber: 7,
        actorId: 'auditor',
        actorLabel: 'Hoa (Kế toán & Đối chiếu)',
        targetZoneId: 'director',
        title: 'Tạm dừng tại đối chiếu 3 bên',
        detail: match.recommendation,
        status: 'blocked',
      });
      return NextResponse.json({
        finalStatus: match.status,
        poId,
        poNumber: po.poNumber,
        steps,
      });
    }

    const paid = store.executeSimulatedPayment(
      accountant,
      currentInvoice.id,
      `MC-${poId.slice(0, 8).toUpperCase()}`
    );
    payment = paid.payment;
    steps.push({
      stepNumber: 7,
      actorId: 'auditor',
      actorLabel: 'Hoa (Kế toán & Đối chiếu)',
      targetZoneId: 'director',
      title: 'Đối chiếu chứng từ và thanh toán',
      detail: `${match.recommendation} Đã ghi nhận thanh toán ${payment.paymentNumber}.`,
      status: 'completed',
    });
  }

  return NextResponse.json({
    finalStatus: payment ? 'paid' : currentStatus,
    poId,
    poNumber: po.poNumber,
    steps,
  });
}

export async function POST(req: NextRequest) {
  try {
    await requireUserWithPermission('run_agents');
    const body = await req.json().catch(() => ({}));
    const parsed = WorkflowActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Yêu cầu quy trình không hợp lệ', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    return await withServerErpStore(() =>
      startWorkflow(parsed.data.request, parsed.data.requestId)
    );
  } catch (err) {
    return handleApiError(err);
  }
}

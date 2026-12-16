import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUserWithPermission } from '@/lib/auth/session';
import { resolveProcurementRequest } from '@/lib/agents/procurement-request';
import { runProcurementOrchestrator } from '@/lib/agents/orchestrator';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';
import { addDaysVN, formatVND } from '@/lib/timezone';
import { handleApiError } from '@/lib/http/api-error';
import type { Payment, PurchaseOrder, UserRole } from '@/types/domain';
import type { OfficeStationId } from '@/app/api/office/state/route';

const WorkflowActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('start'),
    request: z.string().trim().min(5).max(1000),
    requestId: z.string().uuid(),
  }),
  z.object({
    action: z.literal('continue'),
    poId: z.string().uuid(),
  }),
]);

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

function createApprovalSteps(poNumber: string, totalAmountVnd: number): AutoPilotStep[] {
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
      title: `Lập đơn ${poNumber}`,
      detail: `Agent đã tạo đề xuất trị giá ${formatVND(totalAmountVnd)}.`,
      status: 'completed',
    },
    {
      stepNumber: 4,
      actorId: 'auditor',
      actorLabel: 'Hoa (Kiểm soát ngân sách)',
      targetZoneId: 'director',
      title: 'Kiểm tra ngân sách',
      detail: 'Ngân sách đạt yêu cầu; đề xuất đang chờ bạn phê duyệt.',
      status: 'completed',
    },
    {
      stepNumber: 5,
      actorId: 'director',
      actorLabel: 'Bạn (Giám đốc)',
      targetZoneId: 'director',
      title: `Chờ phê duyệt ${poNumber}`,
      detail: 'Agent sẽ chỉ gửi đơn và tiếp tục xử lý sau khi bạn duyệt bước này.',
      status: 'waiting_approval',
    },
  ];
}

async function startWorkflow(request: string, requestId: string) {
  const store = getServerErpStore();
  const snap = store.getSnapshot();
  const existing = snap.purchaseOrders.find((po) => po.idempotencyKey === `autopilot-${requestId}`);
  if (existing) {
    const steps =
      existing.status === 'pending_approval'
        ? createApprovalSteps(existing.poNumber, existing.totalAmountVnd)
        : [];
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

  const buyer = getSystemUser(snap.users, 'buyer');
  const created = store.createOrder(buyer, {
    departmentId: orch.draftPO.departmentId,
    supplierId: orch.draftPO.supplierId,
    budgetMonth: orch.draftPO.budgetMonth,
    expectedDeliveryDate: orch.draftPO.expectedDeliveryDate,
    idempotencyKey: `autopilot-${requestId}`,
    isAiGenerated: true,
    notes: `Yêu cầu: ${request}`,
    submitForApproval: true,
    items: orch.draftPO.items.map((item) => ({
      productId: item.productId,
      qtyOrdered: item.qtyOrdered,
      unitPriceVnd: item.unitPriceVnd,
      notes: item.note,
    })),
    agentRuns: orch.runs,
  });

  const steps = createApprovalSteps(created.po.poNumber, created.po.totalAmountVnd);
  const forecastRun = orch.runs.find((run) => run.agentName === 'forecast');
  const sourcingRun = orch.runs.find((run) => run.agentName === 'sourcing');
  const poRun = [...orch.runs].reverse().find((run) => run.agentName === 'po_negotiation');
  const auditorRun = [...orch.runs].reverse().find((run) => run.agentName === 'auditor');
  if (forecastRun) steps[0].detail = forecastRun.reasoning;
  if (sourcingRun) steps[1].detail = sourcingRun.reasoning;
  if (poRun) steps[2].detail = poRun.reasoning;
  if (auditorRun) steps[3].detail = auditorRun.reasoning;
  if (created.po.status !== 'pending_approval') {
    steps[3] = {
      ...steps[3],
      title: 'Dừng để xử lý ngân sách',
      detail: `Không thể trình duyệt với trạng thái ${created.po.status}. Cần điều chỉnh đề xuất trước.`,
      status: 'blocked',
    };
    steps.pop();
  }

  return NextResponse.json({
    request,
    scenario: intent.scenario,
    finalStatus: created.po.status,
    poId: created.po.id,
    poNumber: created.po.poNumber,
    totalAmountVnd: created.po.totalAmountVnd,
    steps,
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
      actorLabel: 'Bạn (Giám đốc)',
      targetZoneId: 'forecast',
      title: `Gửi đơn ${po.poNumber} cho nhà cung cấp`,
      detail: 'Đã phê duyệt; Agent mua hàng chuyển đơn sang nhà cung cấp.',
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
    await requireUserWithPermission('approve_reject_po');
    const body = await req.json().catch(() => ({}));
    const parsed = WorkflowActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Yêu cầu quy trình không hợp lệ', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const action = parsed.data;
    if (action.action === 'start') {
      return await withServerErpStore(() =>
        startWorkflow(action.request, action.requestId)
      );
    }
    return await withServerErpStore(() => continueWorkflow(action.poId));
  } catch (err) {
    return handleApiError(err);
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { runProcurementOrchestrator } from '@/lib/agents/orchestrator';
import { approveOrderAsAIDirector } from '@/lib/agents/ai-director';
import { requireUserWithPermission } from '@/lib/auth/session';
import { handleApiError } from '@/lib/http/api-error';
import { checkAgentRateLimit } from '@/lib/rate-limit';
import { checkBudgetForAmount } from '@/lib/procurement/budget-and-po';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

const RunRequestSchema = z.object({
  scenario: z.enum([
    'all_needed',
    'scenario_1_normal',
    'scenario_2_over_budget',
    'scenario_3_single_supplier',
    'scenario_4_new_product',
    'scenario_5_noel_spike',
  ]),
  mode: z.enum(['demo', 'gemini']).default('demo'),
  departmentCode: z.enum(['DEPT-OPS', 'DEPT-MKT']).optional(),
  untrustedSupplierNote: z.string().max(1000).optional(),
  resumeFromStep: z.enum(['forecast', 'sourcing', 'po_negotiation', 'auditor']).optional(),
  createOrderInStore: z.boolean().default(false),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireUserWithPermission('run_agents');
    const rate = checkAgentRateLimit(user.id, 20, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Bạn đã chạy AI quá nhanh. Vui lòng thử lại sau ${rate.retryAfterSeconds} giây.`,
        },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = RunRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Dữ liệu đầu vào không hợp lệ', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    return await withServerErpStore(async () => {
      const store = getServerErpStore();
      const snapshot = store.getSnapshot();
      const result = await runProcurementOrchestrator(parsed.data, snapshot);

      let savedOrderId: string | null = null;
      let finalPOStatus = result.finalPOStatus;
      let budgetSummary = result.budgetSummary;
      const draftPO = result.draftPO;
      if (
        parsed.data.createOrderInStore &&
        draftPO &&
        result.finalPOStatus === 'pending_approval'
      ) {
        const budget = snapshot.budgets.find(
          (candidate) =>
            candidate.departmentId === draftPO.departmentId &&
            candidate.fiscalMonth === draftPO.budgetMonth
        );
        if (!budget) {
          throw new Error(
            `Không tìm thấy ngân sách cho đề xuất của phòng ${draftPO.departmentName}.`
          );
        }
        const check = checkBudgetForAmount(budget, draftPO.totalAmountVnd);
        budgetSummary = {
          allocatedVnd: budget.allocatedVnd,
          reservedVnd: budget.reservedVnd,
          spentVnd: budget.spentVnd,
          availableVnd: check.availableVnd,
          requestedVnd: draftPO.totalAmountVnd,
          passed: check.passed,
          shortfallVnd: check.shortfallVnd,
        };
        if (!check.passed) {
          finalPOStatus = 'needs_human';
        } else {
          const created = store.createOrder(user, {
            departmentId: draftPO.departmentId,
            supplierId: draftPO.supplierId,
            budgetMonth: draftPO.budgetMonth,
            expectedDeliveryDate: draftPO.expectedDeliveryDate,
            idempotencyKey: `agent-${result.runGroupId}`,
            isAiGenerated: true,
            notes: `Đề xuất tự động từ AI (${result.scenario})`,
            submitForApproval: true,
            items: draftPO.items.map((i) => ({
              productId: i.productId,
              qtyOrdered: i.qtyOrdered,
              unitPriceVnd: i.unitPriceVnd,
              notes: i.note,
            })),
            agentRuns: result.runs,
          });
          savedOrderId = created.po.id;
          finalPOStatus = created.po.status;
          if (created.po.status === 'pending_approval') {
            approveOrderAsAIDirector(
              store,
              created.po.id,
              'Auditor đã xác nhận ngân sách khả dụng và trạng thái đơn hợp lệ.'
            );
            finalPOStatus = 'approved';
          }
        }
      }

      return NextResponse.json({ ...result, budgetSummary, finalPOStatus, savedOrderId });
    });
  } catch (err) {
    return handleApiError(err);
  }
}

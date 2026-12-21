import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { runProcurementOrchestrator } from '@/lib/agents/orchestrator';
import { approveOrderAsAIDirector } from '@/lib/agents/ai-director';
import { requireUserWithPermission } from '@/lib/auth/session';
import { handleApiError } from '@/lib/http/api-error';
import { checkAgentRateLimit } from '@/lib/rate-limit';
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
      const result = await runProcurementOrchestrator(parsed.data, store.getSnapshot());

      let savedOrderId: string | null = null;
      let finalPOStatus = result.finalPOStatus;
      if (parsed.data.createOrderInStore && result.draftPO) {
        const created = store.createOrder(user, {
          departmentId: result.draftPO.departmentId,
          supplierId: result.draftPO.supplierId,
          budgetMonth: result.draftPO.budgetMonth,
          expectedDeliveryDate: result.draftPO.expectedDeliveryDate,
          idempotencyKey: `agent-${result.runGroupId}`,
          isAiGenerated: true,
          notes: `Đề xuất tự động từ AI (${result.scenario})`,
          submitForApproval: result.finalPOStatus === 'pending_approval',
          items: result.draftPO.items.map((i) => ({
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

      return NextResponse.json({ ...result, finalPOStatus, savedOrderId });
    });
  } catch (err) {
    return handleApiError(err);
  }
}

import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUserWithPermission } from '@/lib/auth/session';
import { handleApiError } from '@/lib/http/api-error';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

const UpdateBudgetSchema = z.object({
  budgetId: z.string().min(1),
  allocatedVnd: z.number().int().nonnegative(),
});

export async function GET() {
  await cookies();
  try {
    const user = await requireUserWithPermission('view_budgets');
    return await withServerErpStore(() => {
      const store = getServerErpStore();
      const snap = store.getSnapshot();
      return NextResponse.json({
        budgets: store.listBudgets(user),
        departments: snap.departments,
      });
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireUserWithPermission('manage_budgets');
    const body = await req.json();
    const parsed = UpdateBudgetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Dữ liệu ngân sách không hợp lệ', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    return await withServerErpStore(() => {
      const updated = getServerErpStore().adjustBudgetAllocation(
        user,
        parsed.data.budgetId,
        parsed.data.allocatedVnd
      );
      return NextResponse.json({ budget: updated });
    });
  } catch (err) {
    return handleApiError(err);
  }
}

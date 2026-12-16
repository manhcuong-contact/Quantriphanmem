import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUserWithPermission } from '@/lib/auth/session';
import { handleApiError } from '@/lib/http/api-error';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

const ApprovalActionSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'needs_revision']),
  comment: z.string().max(1000).default(''),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUserWithPermission('approve_reject_po');
    const { id } = await context.params;
    const body = await req.json();
    const parsed = ApprovalActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Quyết định phê duyệt không hợp lệ', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    return await withServerErpStore(() => {
      const store = getServerErpStore();
      if (parsed.data.decision === 'approved') {
        const approved = store.approveOrder(user, id, parsed.data.comment);
        return NextResponse.json(approved);
      }

      const updated = store.rejectOrRequestRevision(
        user,
        id,
        parsed.data.decision,
        parsed.data.comment || 'Cần điều chỉnh lại theo yêu cầu Giám đốc'
      );
      return NextResponse.json(updated);
    });
  } catch (err) {
    return handleApiError(err);
  }
}

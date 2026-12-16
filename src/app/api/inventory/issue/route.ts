import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUserWithPermission } from '@/lib/auth/session';
import { handleApiError } from '@/lib/http/api-error';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

const IssueFefoSchema = z.object({
  productId: z.string().min(1),
  qtyToIssue: z.number().positive(),
  storeId: z.string().min(1),
  note: z.string().max(500).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireUserWithPermission('adjust_inventory');
    const body = await req.json();
    const parsed = IssueFefoSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Dữ liệu xuất kho FEFO không hợp lệ', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    return await withServerErpStore(() =>
      NextResponse.json(getServerErpStore().issueStockFEFO(user, parsed.data))
    );
  } catch (err) {
    return handleApiError(err);
  }
}

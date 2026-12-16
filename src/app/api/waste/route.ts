import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUserWithPermission } from '@/lib/auth/session';
import { handleApiError } from '@/lib/http/api-error';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

const WasteSchema = z.object({
  productId: z.string().min(1),
  batchId: z.string().nullable().default(null),
  qtyWasted: z.number().positive(),
  reason: z.enum(['expired', 'damaged', 'spoilage', 'quality_reject']),
  actionSuggestion: z.string().max(500).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireUserWithPermission('adjust_inventory');
    const body = await req.json();
    const parsed = WasteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Dữ liệu ghi nhận hao hụt không hợp lệ', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    return await withServerErpStore(() => {
      const log = getServerErpStore().recordWaste(user, parsed.data);
      return NextResponse.json({ wasteLog: log }, { status: 201 });
    });
  } catch (err) {
    return handleApiError(err);
  }
}

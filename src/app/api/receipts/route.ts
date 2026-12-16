import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUserWithPermission } from '@/lib/auth/session';
import { handleApiError } from '@/lib/http/api-error';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

const ReceiptSchema = z.object({
  poId: z.string().min(1),
  notes: z.string().max(1000).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        qtyReceived: z.number().nonnegative(),
        batchCode: z.string().min(3),
        expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
    )
    .min(1),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireUserWithPermission('receive_goods');
    const body = await req.json();
    const parsed = ReceiptSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Dữ liệu phiếu nhập kho không hợp lệ', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    return await withServerErpStore(() => {
      const receipt = getServerErpStore().receiveGoods(user, parsed.data);
      return NextResponse.json({ receipt }, { status: 201 });
    });
  } catch (err) {
    return handleApiError(err);
  }
}

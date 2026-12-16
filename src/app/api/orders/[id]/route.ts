import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUserWithPermission } from '@/lib/auth/session';
import { handleApiError } from '@/lib/http/api-error';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

const UpdateOrderSchema = z.object({
  notes: z.string().max(2000).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        qtyOrdered: z.number().int().positive(),
        unitPriceVnd: z.number().int().positive(),
      })
    )
    .min(1)
    .optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUserWithPermission('view_orders');
    const { id } = await context.params;
    return await withServerErpStore(() => {
      const detail = getServerErpStore().getOrderDetail(user, id);
      if (!detail) {
        return NextResponse.json({ error: 'Không tìm thấy đơn hàng.' }, { status: 404 });
      }
      return NextResponse.json(detail);
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUserWithPermission('create_edit_po');
    const { id } = await context.params;
    const body = await req.json();
    const parsed = UpdateOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Dữ liệu cập nhật đơn không hợp lệ', details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    return await withServerErpStore(() =>
      NextResponse.json(getServerErpStore().reviseAndSubmitOrder(user, id, parsed.data))
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUserWithPermission('create_edit_po');
    const { id } = await context.params;
    const reason = req.nextUrl.searchParams.get('reason') ?? 'Hủy theo yêu cầu';
    return await withServerErpStore(() =>
      NextResponse.json(getServerErpStore().cancelOrder(user, id, reason))
    );
  } catch (err) {
    return handleApiError(err);
  }
}

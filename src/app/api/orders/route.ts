import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUserWithPermission } from '@/lib/auth/session';
import { handleApiError } from '@/lib/http/api-error';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

const CreateOrderSchema = z.object({
  departmentId: z.string().min(1),
  supplierId: z.string().min(1),
  budgetMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  expectedDeliveryDate: z.string().nullable().default(null),
  idempotencyKey: z.string().optional(),
  isAiGenerated: z.boolean().default(false),
  notes: z.string().max(2000).default(''),
  submitForApproval: z.boolean().default(false),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        qtyOrdered: z.number().int().positive(),
        unitPriceVnd: z.number().int().positive(),
        notes: z.string().optional(),
      })
    )
    .min(1),
});

export async function GET() {
  await cookies();
  try {
    const user = await requireUserWithPermission('view_orders');
    return await withServerErpStore(() =>
      NextResponse.json({ orders: getServerErpStore().listOrders(user) })
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUserWithPermission('create_edit_po');
    const body = await req.json();
    const parsed = CreateOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Dữ liệu đơn hàng không hợp lệ', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    return await withServerErpStore(() => {
      const created = getServerErpStore().createOrder(user, parsed.data);
      return NextResponse.json(created, { status: 201 });
    });
  } catch (err) {
    return handleApiError(err);
  }
}

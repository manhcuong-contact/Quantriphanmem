import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUserWithPermission } from '@/lib/auth/session';
import { handleApiError } from '@/lib/http/api-error';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

const CreateInvoiceSchema = z.object({
  poId: z.string().min(1),
  invoiceNumber: z.string().min(3),
  invoiceDate: z.string().optional(),
  dueDate: z.string().optional(),
  rawNote: z.string().max(1000).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        qtyInvoiced: z.number().positive(),
        unitPriceVnd: z.number().int().nonnegative(),
      })
    )
    .min(1),
});

export async function GET() {
  await cookies();
  try {
    const user = await requireUserWithPermission('view_orders');
    return await withServerErpStore(() =>
      NextResponse.json(getServerErpStore().listReceivingAndFinance(user))
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUserWithPermission('manage_invoices');
    const body = await req.json();
    const parsed = CreateInvoiceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Dữ liệu hóa đơn không hợp lệ', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    return await withServerErpStore(() => {
      const invoice = getServerErpStore().createInvoice(user, parsed.data);
      return NextResponse.json({ invoice }, { status: 201 });
    });
  } catch (err) {
    return handleApiError(err);
  }
}

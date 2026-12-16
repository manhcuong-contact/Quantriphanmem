import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUserWithPermission } from '@/lib/auth/session';
import { handleApiError } from '@/lib/http/api-error';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

const PaymentSchema = z.object({
  invoiceId: z.string().min(1),
  referenceCode: z.string().max(100).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireUserWithPermission('record_payments');
    const body = await req.json();
    const parsed = PaymentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Dữ liệu thanh toán không hợp lệ', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    return await withServerErpStore(() =>
      NextResponse.json(
        getServerErpStore().executeSimulatedPayment(
          user,
          parsed.data.invoiceId,
          parsed.data.referenceCode
        ),
        { status: 201 }
      )
    );
  } catch (err) {
    return handleApiError(err);
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUserWithPermission } from '@/lib/auth/session';
import { handleApiError } from '@/lib/http/api-error';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

const MatchBodySchema = z
  .object({
    qtyTolerancePct: z.number().min(0).max(50).optional(),
    priceTolerancePct: z.number().min(0).max(50).optional(),
  })
  .optional();

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUserWithPermission('manage_invoices');
    const { id } = await context.params;

    let tolerance: { qtyTolerancePct: number; priceTolerancePct: number } | undefined;
    try {
      const body = await req.json();
      const parsed = MatchBodySchema.safeParse(body);
      if (parsed.success && parsed.data) {
        tolerance = {
          qtyTolerancePct: parsed.data.qtyTolerancePct ?? 2,
          priceTolerancePct: parsed.data.priceTolerancePct ?? 1,
        };
      }
    } catch {
      // Cho phép gọi POST không kèm body để dùng dung sai mặc định ±2% / ±1%
    }

    return await withServerErpStore(() =>
      NextResponse.json(getServerErpStore().runThreeWayMatch(user, id, tolerance))
    );
  } catch (err) {
    return handleApiError(err);
  }
}

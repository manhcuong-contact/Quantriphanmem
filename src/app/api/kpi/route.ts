import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { handleApiError } from '@/lib/http/api-error';
import { computeKpiSummary } from '@/lib/procurement/kpi';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

export async function GET() {
  await cookies();
  try {
    await requireAuthenticatedUser();
    return await withServerErpStore(() =>
      NextResponse.json(computeKpiSummary(getServerErpStore().getSnapshot()))
    );
  } catch (err) {
    return handleApiError(err);
  }
}

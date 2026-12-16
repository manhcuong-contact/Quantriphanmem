import { NextResponse } from 'next/server';
import { requireUserWithPermission } from '@/lib/auth/session';
import { handleApiError } from '@/lib/http/api-error';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

export async function POST() {
  try {
    const user = await requireUserWithPermission('reset_demo_data');
    return await withServerErpStore(() => {
      const result = getServerErpStore().resetDemoData(user);
      return NextResponse.json({ ok: true, ...result });
    });
  } catch (err) {
    return handleApiError(err);
  }
}

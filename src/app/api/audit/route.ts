import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { requireUserWithPermission } from '@/lib/auth/session';
import { handleApiError } from '@/lib/http/api-error';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

export async function GET() {
  await cookies();
  try {
    const user = await requireUserWithPermission('view_audit');
    return await withServerErpStore(() =>
      NextResponse.json({ logs: getServerErpStore().listAuditLogs(user) })
    );
  } catch (err) {
    return handleApiError(err);
  }
}

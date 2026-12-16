import { NextRequest, NextResponse } from 'next/server';
import { requireUserWithPermission } from '@/lib/auth/session';
import { handleApiError } from '@/lib/http/api-error';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUserWithPermission('create_edit_po');
    const { id } = await context.params;
    return await withServerErpStore(() =>
      NextResponse.json(getServerErpStore().markOrderSent(user, id))
    );
  } catch (err) {
    return handleApiError(err);
  }
}

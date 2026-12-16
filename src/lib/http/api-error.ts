import { NextResponse } from 'next/server';
import { ForbiddenError, UnauthorizedError } from '@/lib/auth/permissions';
import {
  ErpStateConflictError,
  ErpStoreUnavailableError,
} from '@/lib/store/server-erp-store';
import { AuthServiceUnavailableError } from '@/lib/auth/session';

export function handleApiError(err: unknown) {
  if (err instanceof UnauthorizedError) {
    return NextResponse.json({ error: err.message }, { status: 401 });
  }
  if (err instanceof ForbiddenError) {
    return NextResponse.json({ error: err.message }, { status: 403 });
  }
  if (err instanceof ErpStateConflictError) {
    return NextResponse.json({ error: err.message }, { status: 409 });
  }
  if (err instanceof ErpStoreUnavailableError) {
    return NextResponse.json({ error: err.message }, { status: 503 });
  }
  if (err instanceof AuthServiceUnavailableError) {
    return NextResponse.json({ error: err.message }, { status: 503 });
  }
  const message = err instanceof Error ? err.message : 'Lỗi máy chủ không xác định.';
  const isConflict =
    /vượt ngân sách|không thể duyệt lại|không được tự duyệt/i.test(message);
  return NextResponse.json({ error: message }, { status: isConflict ? 409 : 400 });
}

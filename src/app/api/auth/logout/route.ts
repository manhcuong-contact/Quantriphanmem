import { NextResponse } from 'next/server';
import { isDemoLoginEnabled } from '@/lib/auth/mode';
import {
  AuthServiceUnavailableError,
  SESSION_COOKIE_NAME,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/http/api-error';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function POST() {
  if (!isDemoLoginEnabled()) {
    try {
      const supabase = await createSupabaseServerClient({ writeCookies: true });
      const { error } = await supabase.auth.signOut();
      if (error) throw new AuthServiceUnavailableError();
      return NextResponse.json(
        { ok: true },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    } catch (error) {
      return handleApiError(
        error instanceof AuthServiceUnavailableError
          ? error
          : new AuthServiceUnavailableError()
      );
    }
  }

  const response = NextResponse.json(
    { ok: true },
    { headers: { 'Cache-Control': 'no-store' } }
  );
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return response;
}

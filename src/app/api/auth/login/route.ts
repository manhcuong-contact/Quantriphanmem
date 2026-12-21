import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { DEMO_OPERATOR_EMAIL, getAllowedOperator } from '@/lib/auth/operator';
import { isDemoLoginEnabled } from '@/lib/auth/mode';
import { ROLE_LABELS } from '@/lib/auth/permissions';
import {
  AuthServiceUnavailableError,
  SESSION_COOKIE_NAME,
  createSessionToken,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/http/api-error';
import {
  createSupabaseServerClient,
  hasSupabaseAuthConfig,
} from '@/lib/supabase/server';

const LoginSchema = z.object({
  email: z.string().email().max(254).trim(),
  password: z.string().min(1).max(1024),
});

function isEmptyObject(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).length === 0
  );
}

export async function GET() {
  return NextResponse.json({ demoLoginEnabled: isDemoLoginEnabled() });
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Nội dung đăng nhập không phải JSON hợp lệ.' },
      { status: 400 }
    );
  }

  if (isDemoLoginEnabled() && isEmptyObject(body)) {
    const operator = getAllowedOperator(
      DEMO_OPERATOR_EMAIL,
      DEMO_OPERATOR_EMAIL
    );
    if (!operator) {
      return NextResponse.json(
        { error: 'Không tìm thấy tài khoản điều hành demo.' },
        { status: 500 }
      );
    }

    const token = createSessionToken(operator);
    const response = NextResponse.json(
      {
        user: {
          id: operator.id,
          email: operator.email,
          fullName: operator.fullName,
          role: operator.role,
          roleLabel: ROLE_LABELS[operator.role],
          avatarName: operator.avatarName,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 12,
    });
    return response;
  }

  const parsed = LoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Nhập email và mật khẩu hợp lệ.' },
      { status: 400 }
    );
  }

  const allowedEmail = process.env.AUTH_OPERATOR_EMAIL?.trim();
  if (!allowedEmail || !hasSupabaseAuthConfig()) {
    return NextResponse.json(
      { error: 'Chưa cấu hình tài khoản điều hành Supabase Auth.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  if (parsed.data.email.toLowerCase() !== allowedEmail.toLowerCase()) {
    return NextResponse.json(
      { error: 'Email hoặc mật khẩu không đúng.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const supabase = await createSupabaseServerClient({ writeCookies: true });
    const { data, error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });
    if (error || !data.user) {
      return NextResponse.json(
        { error: 'Email hoặc mật khẩu không đúng.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const operator = getAllowedOperator(data.user.email, allowedEmail);
    if (!operator) {
      await supabase.auth.signOut();
      return NextResponse.json(
        { error: 'Email hoặc mật khẩu không đúng.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(
      {
        user: {
          id: operator.id,
          email: operator.email,
          fullName: operator.fullName,
          role: operator.role,
          roleLabel: ROLE_LABELS[operator.role],
          avatarName: operator.avatarName,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error(
      '[auth] Supabase sign-in failed:',
      error instanceof Error ? error.message : String(error)
    );
    return handleApiError(new AuthServiceUnavailableError());
  }
}

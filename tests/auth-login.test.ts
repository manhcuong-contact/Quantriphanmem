import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const authMock = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  setCookie: vi.fn(),
  result: null as unknown,
}));

vi.mock('server-only', () => ({}));

vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [],
    set: (...args: unknown[]) => authMock.setCookie(...args),
  }),
}));

vi.mock('@supabase/ssr', () => ({
  createServerClient: (
    _url: string,
    _key: string,
    options: {
      cookies: {
        setAll: (cookiesToSet: unknown[], headers: Record<string, string>) => void;
      };
    }
  ) => ({
    auth: {
      signInWithPassword: async (credentials: unknown) => {
        authMock.signInWithPassword(credentials);
        options.cookies.setAll(
          [{ name: 'sb-test-auth-token', value: 'server-managed', options: { path: '/' } }],
          {}
        );
        return authMock.result;
      },
      signOut: async () => ({ error: null }),
    },
  }),
}));

import { NextRequest } from 'next/server';
import { POST } from '@/app/api/auth/login/route';

const operatorEmail = 'operator@mc-coffe.example';

function request(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('production operator login', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
    vi.stubEnv('AUTH_OPERATOR_EMAIL', operatorEmail);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://auth-test.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'publishable-test-key');
    authMock.signInWithPassword.mockReset();
    authMock.setCookie.mockReset();
    authMock.result = {
      data: { user: { email: operatorEmail } },
      error: null,
    };
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('authenticates the allowlisted operator through Supabase and writes SSR cookies', async () => {
    const response = await POST(
      request({ email: operatorEmail, password: 'a-private-test-password' })
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      user: { email: operatorEmail, role: 'operator' },
    });
    expect(authMock.signInWithPassword).toHaveBeenCalledWith({
      email: operatorEmail,
      password: 'a-private-test-password',
    });
    expect(authMock.setCookie).toHaveBeenCalled();
  });

  it('rejects non-allowlisted emails and passwordless production login', async () => {
    const otherEmail = await POST(
      request({ email: 'other@mc-coffe.example', password: 'wrong-password' })
    );
    const passwordless = await POST(request({}));

    expect(otherEmail.status).toBe(401);
    expect(passwordless.status).toBe(400);
    expect(authMock.signInWithPassword).not.toHaveBeenCalled();
  });
});

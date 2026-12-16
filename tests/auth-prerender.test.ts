import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const supabaseMocks = vi.hoisted(() => ({
  createSupabaseServerClient: vi.fn(),
  hasSupabaseAuthConfig: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => supabaseMocks);

import { getCurrentUser } from '@/lib/auth/session';

describe('Supabase authentication during prerendering', () => {
  const prerenderError = new Error(
    'During prerendering, cookies() rejects when the prerender is complete.'
  );

  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
    vi.stubEnv('AUTH_OPERATOR_EMAIL', 'operator@mc-coffe.example');
    supabaseMocks.hasSupabaseAuthConfig.mockReturnValue(true);
    supabaseMocks.createSupabaseServerClient.mockRejectedValue(prerenderError);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it('lets Next.js handle its request-time cookie bailout', async () => {
    await expect(getCurrentUser()).rejects.toBe(prerenderError);
  });
});

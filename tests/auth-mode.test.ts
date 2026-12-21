import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAllowedOperator } from '@/lib/auth/operator';
import { isDemoLoginEnabled } from '@/lib/auth/mode';
import { hasPermission } from '@/lib/auth/permissions';

describe('single-operator authentication configuration', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('only enables passwordless demo login outside production', () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
    expect(isDemoLoginEnabled()).toBe(true);

    vi.stubEnv('NODE_ENV', 'production');
    expect(isDemoLoginEnabled()).toBe(false);
  });

  it('maps only the allowlisted Supabase email to the operations coordinator account', () => {
    const operator = getAllowedOperator('Director@mc-coffe.example', 'director@mc-coffe.example');
    expect(operator?.role).toBe('operator');
    expect(operator?.fullName).toBe('Điều phối vận hành');
    expect(operator?.email).toBe('director@mc-coffe.example');
    expect(hasPermission(operator!.role, 'view_audit')).toBe(true);
    expect(hasPermission(operator!.role, 'manage_budgets')).toBe(true);
    expect(hasPermission(operator!.role, 'approve_reject_po')).toBe(false);
    expect(hasPermission(operator!.role, 'reset_demo_data')).toBe(false);
    expect(getAllowedOperator('other@mc-coffe.example', 'director@mc-coffe.example')).toBeNull();
    expect(getAllowedOperator('director@mc-coffe.example', undefined)).toBeNull();
  });
});

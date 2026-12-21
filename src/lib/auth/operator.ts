import { buildSeedDataset } from '@/data/seed';
import type { User } from '@/types/domain';

export const DEMO_OPERATOR_EMAIL = 'giamdoc@suongmaicoffee.vn';

export function getAllowedOperator(
  authenticatedEmail: string | null | undefined,
  allowedEmail: string | null | undefined
): User | null {
  const normalizedAllowedEmail = allowedEmail?.trim().toLowerCase();
  if (!normalizedAllowedEmail || authenticatedEmail?.trim().toLowerCase() !== normalizedAllowedEmail) {
    return null;
  }

  const seed = buildSeedDataset(new Date('2026-12-15T03:00:00Z'));
  const operator = seed.users.find((user) => user.role === 'buyer' && user.isActive);
  return operator
    ? {
        ...operator,
        email: normalizedAllowedEmail,
        fullName: 'Điều phối vận hành',
        avatarName: 'Điều phối MC Operations',
      }
    : null;
}

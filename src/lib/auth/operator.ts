import { buildSeedDataset } from '@/data/seed';
import type { User } from '@/types/domain';

export function getAllowedOperator(
  authenticatedEmail: string | null | undefined,
  allowedEmail: string | null | undefined
): User | null {
  const normalizedAllowedEmail = allowedEmail?.trim().toLowerCase();
  if (!normalizedAllowedEmail || authenticatedEmail?.trim().toLowerCase() !== normalizedAllowedEmail) {
    return null;
  }

  const seed = buildSeedDataset(new Date('2026-12-15T03:00:00Z'));
  const director = seed.users.find((user) => user.role === 'director' && user.isActive);
  return director ? { ...director, email: normalizedAllowedEmail } : null;
}

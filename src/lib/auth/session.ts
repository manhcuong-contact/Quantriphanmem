import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { buildSeedDataset } from '@/data/seed';
import { DEMO_OPERATOR_EMAIL, getAllowedOperator } from '@/lib/auth/operator';
import { isDemoLoginEnabled } from '@/lib/auth/mode';
import {
  createSupabaseServerClient,
  hasSupabaseAuthConfig,
} from '@/lib/supabase/server';
import type { User, UserRole } from '@/types/domain';
import { assertAuthenticated, assertPermission, type Permission } from './permissions';

export const SESSION_COOKIE_NAME = 'sm_session';
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 giờ

export interface SessionPayload {
  userId: string;
  email: string;
  role: UserRole;
  fullName: string;
  avatarName: string;
  exp: number;
}

export class AuthServiceUnavailableError extends Error {
  constructor() {
    super('Dịch vụ xác thực Supabase hiện không khả dụng. Vui lòng thử lại sau.');
    this.name = 'AuthServiceUnavailableError';
  }
}

const SessionPayloadSchema = z.object({
  userId: z.string().min(1),
  email: z.string().email(),
  role: z.enum(['warehouse', 'buyer', 'accountant', 'director', 'admin']),
  fullName: z.string().min(1),
  avatarName: z.string().min(1),
  exp: z.number().int().positive(),
});

function getSigningSecret(): string {
  const configuredSecret = process.env.AUTH_SESSION_SECRET;
  if (configuredSecret) return configuredSecret;

  if (process.env.NODE_ENV === 'production') {
    throw new Error('AUTH_SESSION_SECRET must be configured in production.');
  }

  return 'mc-coffe-local-dev-secret-change-in-prod';
}

function signPayload(encodedPayload: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');
}

export function createSessionToken(user: User, nowMs: number = Date.now()): string {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Phiên đăng nhập demo không được phép trong production.');
  }
  const payload: SessionPayload = {
    userId: user.id,
    email: user.email,
    role: user.role,
    fullName: user.fullName,
    avatarName: user.avatarName,
    exp: Math.floor(nowMs / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signPayload(encoded);
  return `${encoded}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined | null,
  nowMs?: number
): SessionPayload | null {
  if (process.env.NODE_ENV === 'production') return null;
  if (!token || !token.includes('.')) return null;
  const [encoded, sig, extra] = token.split('.');
  if (!encoded || !sig || extra) return null;

  const expectedSig = signPayload(encoded);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = SessionPayloadSchema.safeParse(
      JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'))
    );
    if (!parsed.success) return null;

    const currentTimeMs = nowMs ?? Date.now();
    if (parsed.data.exp <= Math.floor(currentTimeMs / 1000)) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

export function findDemoUserByEmailOrId(identifier: string): User | null {
  const seed = buildSeedDataset(new Date('2026-12-15T03:00:00Z'));
  return (
    seed.users.find(
      (u) => u.id === identifier || u.email.toLowerCase() === identifier.toLowerCase()
    ) ?? null
  );
}

/** Resolve the single operator from either the local demo cookie or Supabase Auth. */
export async function getCurrentUser(): Promise<User | null> {
  if (!isDemoLoginEnabled()) {
    const allowedEmail = process.env.AUTH_OPERATOR_EMAIL?.trim();
    if (!allowedEmail || !hasSupabaseAuthConfig()) return null;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getUser();
    if (error) {
      if (
        error.name === 'AuthSessionMissingError' ||
        error.status === 400 ||
        error.status === 401 ||
        error.status === 403
      ) {
        return null;
      }
      console.error('[auth] Supabase getUser failed:', error.message);
      throw new AuthServiceUnavailableError();
    }
    return getAllowedOperator(data.user?.email, allowedEmail);
  }

  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!raw) return null;

  const payload = verifySessionToken(raw);
  if (!payload) {
    return null;
  }

  const isDemoOperator =
    payload.email.trim().toLowerCase() === DEMO_OPERATOR_EMAIL;
  const demoOperator = getAllowedOperator(payload.email, DEMO_OPERATOR_EMAIL);
  if (
    isDemoOperator &&
    (!demoOperator || demoOperator.id !== payload.userId || demoOperator.role !== payload.role)
  ) {
    return null;
  }
  const user = isDemoOperator ? demoOperator : findDemoUserByEmailOrId(payload.userId);
  if (
    !user ||
    !user.isActive ||
    user.email !== payload.email ||
    user.role !== payload.role
  ) {
    return null;
  }
  return user;
}

export async function requireAuthenticatedUser(): Promise<User> {
  const user = await getCurrentUser();
  assertAuthenticated(user);
  return user;
}

export async function requireUserWithPermission(permission: Permission): Promise<User> {
  const user = await getCurrentUser();
  assertPermission(user, permission);
  return user;
}

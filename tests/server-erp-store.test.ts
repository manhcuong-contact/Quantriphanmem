import { beforeEach, describe, expect, it, vi } from 'vitest';

interface MockErpRow {
  id: string;
  revision: number;
  state: unknown;
  updated_at: string;
}

const mockDatabase = vi.hoisted(() => ({
  row: null as MockErpRow | null,
  forceConflict: false,
}));

vi.mock('server-only', () => ({}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: () => {
      const filters: Record<string, unknown> = {};
      let update: Record<string, unknown> | null = null;
      const builder = {
        select: () => builder,
        eq: (field: string, value: unknown) => {
          filters[field] = value;
          return builder;
        },
        maybeSingle: async () => {
          if (update) {
            const row = mockDatabase.row;
            if (
              mockDatabase.forceConflict ||
              !row ||
              row.id !== filters.id ||
              row.revision !== filters.revision
            ) {
              return { data: null, error: null };
            }
            mockDatabase.row = { ...row, ...update };
            return { data: { revision: mockDatabase.row.revision }, error: null };
          }
          const row = mockDatabase.row;
          return {
            data: row?.id === filters.id ? structuredClone(row) : null,
            error: null,
          };
        },
        upsert: async (row: MockErpRow) => {
          if (!mockDatabase.row) mockDatabase.row = structuredClone(row);
          return { error: null };
        },
        update: (values: Record<string, unknown>) => {
          update = values;
          return builder;
        },
      };
      return builder;
    },
  }),
}));

import { buildSeedDataset } from '@/data/seed';
import { ErpStore } from '@/lib/store/erp-store';
import {
  ErpStateConflictError,
  ErpStoreUnavailableError,
  getServerErpStore,
  withServerErpStore,
} from '@/lib/store/server-erp-store';

describe('Supabase ERP state persistence', () => {
  beforeEach(() => {
    mockDatabase.row = null;
    mockDatabase.forceConflict = false;
    process.env.ERP_STORAGE_MODE = 'supabase';
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://erp-test.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  });

  it('round-trips the store state, including in-memory maps', () => {
    const seed = buildSeedDataset(new Date('2026-12-15T03:00:00Z'));
    const store = new ErpStore(seed);
    const accountant = seed.users.find((user) => user.role === 'accountant');
    const invoice = seed.invoices[0];
    expect(accountant).toBeDefined();
    expect(invoice).toBeDefined();
    const match = store.runThreeWayMatch(accountant!, invoice.id);
    const state = store.serialize();
    const restored = ErpStore.fromState(JSON.parse(JSON.stringify(state)));

    expect(restored.serialize()).toEqual(state);
    expect(restored.listReceivingAndFinance(accountant!).matchResults[invoice.id]).toEqual(match);
  });

  it('initializes a row once and persists mutations across store instances', async () => {
    const admin = buildSeedDataset().users.find((user) => user.role === 'admin');
    expect(admin).toBeDefined();

    const initialOrderCount = await withServerErpStore(
      () => getServerErpStore().getSnapshot().purchaseOrders.length
    );
    expect(mockDatabase.row?.revision).toBe(0);

    await withServerErpStore(() => getServerErpStore().resetDemoData(admin!));
    expect(mockDatabase.row?.revision).toBe(1);

    const storedAuditCount = await withServerErpStore(
      () => getServerErpStore().getSnapshot().auditLogs.length
    );
    expect(storedAuditCount).toBeGreaterThan(0);
    expect(initialOrderCount).toBeGreaterThan(0);
    expect(mockDatabase.row?.revision).toBe(1);
  });

  it('rejects concurrent writes rather than overwriting newer state', async () => {
    const admin = buildSeedDataset().users.find((user) => user.role === 'admin');
    await withServerErpStore(() => getServerErpStore().getSnapshot());
    mockDatabase.forceConflict = true;

    await expect(
      withServerErpStore(() => getServerErpStore().resetDemoData(admin!))
    ).rejects.toBeInstanceOf(ErpStateConflictError);
    expect(mockDatabase.row?.revision).toBe(0);
  });

  it('fails explicitly when Supabase configuration is incomplete', async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    await expect(withServerErpStore(() => null)).rejects.toBeInstanceOf(
      ErpStoreUnavailableError
    );
  });

  it('refuses temporary memory storage in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('ERP_STORAGE_MODE', 'memory');

    try {
      await expect(withServerErpStore(() => null)).rejects.toBeInstanceOf(
        ErpStoreUnavailableError
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

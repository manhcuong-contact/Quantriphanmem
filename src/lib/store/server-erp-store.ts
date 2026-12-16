import 'server-only';

import { AsyncLocalStorage } from 'node:async_hooks';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  ErpStore,
  getServerErpStore as getMemoryErpStore,
  type ErpStoreState,
} from '@/lib/store/erp-store';

const STATE_ID = 'main';
const storeContext = new AsyncLocalStorage<ErpStore>();

interface ErpStateDatabase {
  public: {
    Tables: {
      erp_state: {
        Row: { id: string; revision: number; state: ErpStoreState; updated_at: string };
        Insert: { id: string; revision?: number; state: ErpStoreState; updated_at?: string };
        Update: {
          id?: string;
          revision?: number;
          state?: ErpStoreState;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
  };
}

export class ErpStateConflictError extends Error {
  constructor() {
    super('Dữ liệu vừa được thay đổi bởi yêu cầu khác. Vui lòng tải lại và thử lại.');
    this.name = 'ErpStateConflictError';
  }
}

export class ErpStoreUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ErpStoreUnavailableError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isErpStoreState(value: unknown): value is ErpStoreState {
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.data)) {
    return false;
  }
  const data = value.data;

  const arrayFields = [
    'departments',
    'users',
    'stores',
    'suppliers',
    'products',
    'supplierProducts',
    'inventory',
    'productBatches',
    'stockMovements',
    'wasteLogs',
    'recipes',
    'salesHistory',
    'budgets',
    'purchaseOrders',
    'poItems',
    'goodsReceipts',
    'invoices',
    'auditLogs',
  ];

  return (
    typeof data.referenceDate === 'string' &&
    typeof data.currentMonth === 'string' &&
    typeof data.nextMonth === 'string' &&
    arrayFields.every((field) => Array.isArray(data[field])) &&
    Array.isArray(value.approvals) &&
    Array.isArray(value.agentRuns) &&
    Array.isArray(value.payments) &&
    Array.isArray(value.matchResults) &&
    value.matchResults.every(
      (entry) => Array.isArray(entry) && entry.length === 2 && typeof entry[0] === 'string'
    )
  );
}

function getStorageConfig() {
  const mode = process.env.ERP_STORAGE_MODE?.trim().toLowerCase();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (mode && mode !== 'memory' && mode !== 'supabase') {
    throw new ErpStoreUnavailableError('ERP_STORAGE_MODE chỉ chấp nhận memory hoặc supabase.');
  }
  if (mode === 'memory') {
    if (process.env.NODE_ENV === 'production') {
      throw new ErpStoreUnavailableError('Không cho phép dùng bộ nhớ tạm làm kho ERP trong production.');
    }
    return null;
  }
  if (!url && !key && process.env.NODE_ENV !== 'production' && mode !== 'supabase') {
    return null;
  }
  if (!url || !key) {
    throw new ErpStoreUnavailableError(
      'Cần cấu hình NEXT_PUBLIC_SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY để lưu dữ liệu ERP.'
    );
  }
  return { url, key };
}

let adminClient: SupabaseClient<ErpStateDatabase> | undefined;

function getAdminClient(): SupabaseClient<ErpStateDatabase> | null {
  const config = getStorageConfig();
  if (!config) return null;
  if (!adminClient) {
    adminClient = createClient<ErpStateDatabase>(config.url, config.key, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });
  }
  return adminClient;
}

function throwStorageError(operation: string, error: unknown): never {
  const detail = isRecord(error) && typeof error.message === 'string' ? error.message : String(error);
  console.error(`[erp-store] Supabase ${operation} failed: ${detail}`);
  throw new ErpStoreUnavailableError(
    `Không thể ${operation} dữ liệu ERP trên Supabase. Kiểm tra service role key và migration 003.`
  );
}

async function loadState(
  client: SupabaseClient<ErpStateDatabase>,
  initializeIfMissing = true
): Promise<{ revision: number; store: ErpStore }> {
  let result;
  try {
    result = await client.from('erp_state').select('revision,state').eq('id', STATE_ID).maybeSingle();
  } catch (error) {
    throwStorageError('đọc', error);
  }
  if (result.error) throwStorageError('đọc', result.error);

  if (!result.data) {
    if (!initializeIfMissing) {
      throw new ErpStoreUnavailableError(
        'Không tìm thấy bản ghi ERP trong Supabase sau khi khởi tạo.'
      );
    }
    const seedState = new ErpStore().serialize();
    let initialization;
    try {
      initialization = await client.from('erp_state').upsert(
        { id: STATE_ID, revision: 0, state: seedState },
        { onConflict: 'id', ignoreDuplicates: true }
      );
    } catch (error) {
      throwStorageError('khởi tạo', error);
    }
    if (initialization.error) throwStorageError('khởi tạo', initialization.error);
    return loadState(client, false);
  }

  const row: unknown = result.data;
  if (
    !isRecord(row) ||
    typeof row.revision !== 'number' ||
    !Number.isSafeInteger(row.revision) ||
    row.revision < 0 ||
    !isErpStoreState(row.state)
  ) {
    throw new ErpStoreUnavailableError(
      'Dữ liệu ERP trên Supabase không hợp lệ hoặc không tương thích với phiên bản ứng dụng.'
    );
  }

  return {
    revision: row.revision,
    store: ErpStore.fromState(row.state),
  };
}

async function saveState(
  client: SupabaseClient<ErpStateDatabase>,
  revision: number,
  state: ErpStoreState
): Promise<void> {
  let result;
  try {
    result = await client
      .from('erp_state')
      .update({ revision: revision + 1, state, updated_at: new Date().toISOString() })
      .eq('id', STATE_ID)
      .eq('revision', revision)
      .select('revision')
      .maybeSingle();
  } catch (error) {
    throwStorageError('lưu', error);
  }
  if (result.error) throwStorageError('lưu', result.error);
  if (!result.data) throw new ErpStateConflictError();
}

export function getServerErpStore(): ErpStore {
  const scopedStore = storeContext.getStore();
  if (scopedStore) return scopedStore;
  if (process.env.NODE_ENV === 'production') {
    throw new ErpStoreUnavailableError(
      'Không thể truy cập ERP store ngoài phạm vi withServerErpStore.'
    );
  }
  return getMemoryErpStore();
}

export async function withServerErpStore<T>(action: () => T | Promise<T>): Promise<T> {
  const client = getAdminClient();
  if (!client) {
    return storeContext.run(getMemoryErpStore(), action);
  }

  const { revision, store } = await loadState(client);
  const before = JSON.stringify(store.serialize());
  const result = await storeContext.run(store, action);
  const nextState = store.serialize();
  if (JSON.stringify(nextState) !== before) {
    await saveState(client, revision, nextState);
  }
  return result;
}

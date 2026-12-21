import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const workflowMocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  resolveRequest: vi.fn(),
  classifyRequest: vi.fn(),
  runOrchestrator: vi.fn(),
  getStore: vi.fn(),
  withStore: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/session', () => ({
  requireUserWithPermission: workflowMocks.requireUser,
}));
vi.mock('@/lib/agents/procurement-request', () => ({
  resolveProcurementRequest: workflowMocks.resolveRequest,
}));
vi.mock('@/lib/agents/procurement-request-ai', () => ({
  classifyProcurementRequest: workflowMocks.classifyRequest,
}));
vi.mock('@/lib/agents/orchestrator', () => ({
  runProcurementOrchestrator: workflowMocks.runOrchestrator,
}));
vi.mock('@/lib/store/server-erp-store', () => ({
  getServerErpStore: workflowMocks.getStore,
  withServerErpStore: workflowMocks.withStore,
}));

import { NextRequest } from 'next/server';
import { buildSeedDataset } from '@/data/seed';
import { POST } from '@/app/api/workflow/autopilot/route';
import { ErpStore } from '@/lib/store/erp-store';
import type { OrchestratorOutput } from '@/lib/agents/orchestrator';

describe('autopilot budget preflight', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('does not save a PO when available budget is below the request', async () => {
    const seed = buildSeedDataset(new Date('2026-12-21T00:00:00+07:00'));
    const department = seed.departments.find((candidate) => candidate.code === 'DEPT-OPS')!;
    const budget = seed.budgets.find(
      (candidate) =>
        candidate.departmentId === department.id && candidate.fiscalMonth === seed.currentMonth
    )!;
    budget.allocatedVnd = 120_000_000;
    budget.reservedVnd = 22_000_000;
    budget.spentVnd = 97_840_000;

    const buyer = seed.users.find((candidate) => candidate.role === 'buyer')!;
    const product = seed.products[0];
    const supplier = seed.suppliers[0];
    const store = new ErpStore(seed);
    const createOrder = vi.spyOn(store, 'createOrder');
    workflowMocks.requireUser.mockResolvedValue(buyer);
    workflowMocks.resolveRequest.mockReturnValue({
      scenario: 'all_needed',
      departmentCode: 'DEPT-OPS',
      requestedSkus: [],
      recognized: true,
    });
    workflowMocks.getStore.mockReturnValue(store);
    workflowMocks.withStore.mockImplementation(async (action: () => unknown) => action());
    workflowMocks.runOrchestrator.mockResolvedValue({
      runGroupId: '00000000-0000-4000-8000-000000000001',
      scenario: 'all_needed',
      modeUsed: 'demo',
      isDemoReplay: true,
      demoBanner: null,
      finalPOStatus: 'pending_approval',
      auditorAdjustmentAttempts: 2,
      needsHumanItems: [],
      forecastResults: [],
      sourcingResults: [],
      draftPO: {
        poNumber: 'PO-AI-BUDGET',
        departmentId: department.id,
        departmentName: department.name,
        budgetMonth: seed.currentMonth,
        supplierId: supplier.id,
        supplierName: supplier.name,
        expectedDeliveryDate: '2026-12-24',
        totalAmountVnd: 2_400_000,
        items: [
          {
            productId: product.id,
            sku: product.sku,
            productName: product.name,
            qtyOrdered: 12,
            packUnit: product.packUnit,
            unitPriceVnd: 200_000,
            lineTotalVnd: 2_400_000,
            supplierId: supplier.id,
            supplierName: supplier.name,
            leadTimeDays: 3,
            note: 'Đề xuất định kỳ',
          },
        ],
      },
      rfqEmailDraft: null,
      budgetSummary: null,
      promptInjectionDetected: false,
      runs: [],
      resumedFromStep: null,
    } satisfies OrchestratorOutput);

    const request = new NextRequest('http://localhost/api/workflow/autopilot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'start',
        request: 'Kiểm tra tồn kho và đề xuất nhập hàng định kỳ.',
        requestId: '00000000-0000-4000-8000-000000000002',
      }),
    });
    const response = await POST(request);
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result).toMatchObject({
      finalStatus: 'needs_human',
      poId: null,
      poNumber: null,
      budgetSummary: {
        availableVnd: 160_000,
        requestedVnd: 2_400_000,
        passed: false,
        shortfallVnd: 2_240_000,
      },
      steps: [{}, {}, {}, { status: 'blocked', detail: expect.stringContaining('2.240.000') }],
    });
    expect(createOrder).not.toHaveBeenCalled();
  });

  it('does not run the default inventory scenario for an unrelated custom request', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test-key');
    const seed = buildSeedDataset(new Date('2026-12-21T00:00:00+07:00'));
    const buyer = seed.users.find((candidate) => candidate.role === 'buyer')!;
    const store = new ErpStore(seed);
    const createOrder = vi.spyOn(store, 'createOrder');
    workflowMocks.requireUser.mockResolvedValue(buyer);
    workflowMocks.resolveRequest.mockReturnValue({
      scenario: 'all_needed',
      departmentCode: 'DEPT-OPS',
      requestedSkus: [],
      recognized: false,
    });
    workflowMocks.classifyRequest.mockResolvedValue({
      ok: true,
      data: {
        scope: 'unsupported',
        requestedSkus: [],
        departmentCode: 'DEPT-OPS',
      },
      modelUsed: 'gemini-3.1-flash-lite',
      fromCache: false,
      tokenUsage: 5,
    });
    workflowMocks.getStore.mockReturnValue(store);
    workflowMocks.withStore.mockImplementation(async (action: () => unknown) => action());

    const request = new NextRequest('http://localhost/api/workflow/autopilot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'start',
        request: 'Viết giúp tôi kế hoạch tuyển dụng nhân viên.',
        requestId: '00000000-0000-4000-8000-000000000003',
      }),
    });
    const response = await POST(request);
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result).toMatchObject({
      finalStatus: 'needs_human',
      poId: null,
      modeUsed: 'gemini',
      geminiModelsUsed: ['gemini-3.1-flash-lite'],
      steps: [{ status: 'blocked', title: 'Cần làm rõ yêu cầu' }],
    });
    expect(workflowMocks.runOrchestrator).not.toHaveBeenCalled();
    expect(createOrder).not.toHaveBeenCalled();
  });

  it('blocks a direct request containing products from multiple departments', async () => {
    const seed = buildSeedDataset(new Date('2026-12-21T00:00:00+07:00'));
    const buyer = seed.users.find((candidate) => candidate.role === 'buyer')!;
    const operationsProduct = seed.products.find(
      (product) =>
        seed.departments.find((department) => department.id === product.departmentId)?.code ===
        'DEPT-OPS'
    )!;
    const marketingProduct = seed.products.find(
      (product) =>
        seed.departments.find((department) => department.id === product.departmentId)?.code ===
        'DEPT-MKT'
    )!;
    const store = new ErpStore(seed);
    workflowMocks.requireUser.mockResolvedValue(buyer);
    workflowMocks.resolveRequest.mockReturnValue({
      scenario: 'all_needed',
      departmentCode: 'DEPT-OPS',
      requestedSkus: [operationsProduct.sku, marketingProduct.sku],
      recognized: true,
    });
    workflowMocks.getStore.mockReturnValue(store);
    workflowMocks.withStore.mockImplementation(async (action: () => unknown) => action());

    const request = new NextRequest('http://localhost/api/workflow/autopilot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'start',
        request: `Đặt ${operationsProduct.name} và ${marketingProduct.name}`,
        requestId: '00000000-0000-4000-8000-000000000004',
      }),
    });
    const response = await POST(request);
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result).toMatchObject({
      finalStatus: 'needs_human',
      steps: [{
        status: 'blocked',
        detail: expect.stringContaining('một phòng ban'),
      }],
    });
    expect(workflowMocks.runOrchestrator).not.toHaveBeenCalled();
  });

  it('uses the catalog department for a specific SKU when the request does not name one', async () => {
    const seed = buildSeedDataset(new Date('2026-12-21T00:00:00+07:00'));
    const buyer = seed.users.find((candidate) => candidate.role === 'buyer')!;
    const marketingProduct = seed.products.find(
      (product) =>
        seed.departments.find((department) => department.id === product.departmentId)?.code ===
        'DEPT-MKT'
    )!;
    workflowMocks.requireUser.mockResolvedValue(buyer);
    workflowMocks.resolveRequest.mockReturnValue({
      scenario: 'all_needed',
      departmentCode: 'DEPT-OPS',
      departmentExplicit: false,
      requestedSkus: [marketingProduct.sku],
      recognized: true,
    });
    workflowMocks.getStore.mockReturnValue(new ErpStore(seed));
    workflowMocks.withStore.mockImplementation(async (action: () => unknown) => action());
    workflowMocks.runOrchestrator.mockResolvedValue({
      modeUsed: 'demo',
      finalPOStatus: 'needs_human',
      draftPO: null,
      runs: [],
      needsHumanItems: [],
      demoBanner: null,
    });

    const request = new NextRequest('http://localhost/api/workflow/autopilot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'start',
        request: `Mua thêm ${marketingProduct.name}`,
        requestId: '00000000-0000-4000-8000-000000000005',
      }),
    });
    const response = await POST(request);

    expect(response.status).toBe(200);
    expect(workflowMocks.runOrchestrator).toHaveBeenCalledWith(
      expect.objectContaining({ departmentCode: 'DEPT-MKT' }),
      expect.any(Object)
    );
  });

  it('blocks a specific SKU when the request names a different department', async () => {
    const seed = buildSeedDataset(new Date('2026-12-21T00:00:00+07:00'));
    const buyer = seed.users.find((candidate) => candidate.role === 'buyer')!;
    const marketingProduct = seed.products.find(
      (product) =>
        seed.departments.find((department) => department.id === product.departmentId)?.code ===
        'DEPT-MKT'
    )!;
    workflowMocks.requireUser.mockResolvedValue(buyer);
    workflowMocks.resolveRequest.mockReturnValue({
      scenario: 'all_needed',
      departmentCode: 'DEPT-OPS',
      departmentExplicit: true,
      requestedSkus: [marketingProduct.sku],
      recognized: true,
    });
    workflowMocks.getStore.mockReturnValue(new ErpStore(seed));
    workflowMocks.withStore.mockImplementation(async (action: () => unknown) => action());

    const request = new NextRequest('http://localhost/api/workflow/autopilot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'start',
        request: `Mua ${marketingProduct.name} cho phòng vận hành`,
        requestId: '00000000-0000-4000-8000-000000000006',
      }),
    });
    const response = await POST(request);
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result).toMatchObject({
      finalStatus: 'needs_human',
      steps: [{
        status: 'blocked',
        detail: expect.stringContaining('không thuộc phòng ban yêu cầu'),
      }],
    });
    expect(workflowMocks.runOrchestrator).not.toHaveBeenCalled();
  });
});

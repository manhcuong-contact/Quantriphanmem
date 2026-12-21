import { beforeEach, describe, expect, it, vi } from 'vitest';

const requestGeminiMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/ai/gemini-client', () => ({
  callGeminiStructured: requestGeminiMock,
}));

import { buildSeedDataset } from '@/data/seed';
import { classifyProcurementRequest } from '@/lib/agents/procurement-request-ai';

describe('Gemini procurement request classification', () => {
  beforeEach(() => {
    requestGeminiMock.mockReset();
  });

  it('sends the custom request and only the known product catalog for classification', async () => {
    const seed = buildSeedDataset(new Date('2026-12-15T03:00:00Z'));
    requestGeminiMock.mockResolvedValue({
      ok: true,
      data: {
        scope: 'specific_items',
        requestedSkus: ['PK-CUP-15'],
        departmentCode: 'DEPT-OPS',
      },
      modelUsed: 'gemini-3.1-flash-lite',
      fromCache: false,
      tokenUsage: 12,
    });

    const result = await classifyProcurementRequest(
      'Hãy đặt thêm ly giấy cho cửa hàng trung tâm.',
      seed
    );

    expect(result).toMatchObject({
      ok: true,
      modelUsed: 'gemini-3.1-flash-lite',
      data: {
        scope: 'specific_items',
        requestedSkus: ['PK-CUP-15'],
      },
    });
    const call = requestGeminiMock.mock.calls[0][0];
    expect(call.prompt).toContain('Hãy đặt thêm ly giấy');
    expect(call.prompt).toContain('PK-CUP-15');
    expect(call.systemInstruction).toContain('Never invent a SKU');
  });
});

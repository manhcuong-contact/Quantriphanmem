import { beforeEach, describe, expect, it, vi } from 'vitest';

const geminiMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/ai/gemini-client', () => ({
  callGeminiStructured: geminiMock,
}));

import { buildSeedDataset } from '@/data/seed';
import { runProcurementOrchestrator } from '@/lib/agents/orchestrator';

describe('Gemini Flash participation in agent runs', () => {
  beforeEach(() => {
    geminiMock.mockReset();
  });

  it('uses Gemini for the forecast and still blocks a new product with insufficient history', async () => {
    geminiMock.mockResolvedValue({
      ok: true,
      data: { summary: 'Syrup Tết chỉ có 8 ngày dữ liệu.', confidence: 0.95 },
      modelUsed: 'gemini-3.1-flash-lite',
      fromCache: false,
      tokenUsage: 7,
    });

    const result = await runProcurementOrchestrator(
      { scenario: 'scenario_4_new_product', mode: 'gemini' },
      buildSeedDataset(new Date('2026-12-15T03:00:00Z'))
    );

    expect(result.finalPOStatus).toBe('needs_human');
    expect(result.draftPO).toBeNull();
    expect(result.runs).toHaveLength(1);
    expect(result.runs[0]).toMatchObject({
      modelUsed: 'gemini-3.1-flash-lite',
      tokenUsage: 7,
      reasoning: 'Syrup Tết chỉ có 8 ngày dữ liệu.',
    });
    expect(geminiMock).toHaveBeenCalledTimes(1);
  });

  it('records the Flash model and token use for each successful agent narrative', async () => {
    geminiMock
      .mockResolvedValueOnce({
        ok: true,
        data: { summary: 'Dự báo hoàn tất.', confidence: 0.9 },
        modelUsed: 'gemini-3.1-flash-lite',
        fromCache: false,
        tokenUsage: 5,
      })
      .mockResolvedValueOnce({
        ok: true,
        data: { summary: 'Đã chọn nhà cung cấp.', confidence: 0.9 },
        modelUsed: 'gemini-3.1-flash-lite',
        fromCache: false,
        tokenUsage: 6,
      })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          emailSubject: 'Yêu cầu báo giá ly giấy',
          emailBody: 'Vui lòng gửi báo giá cho đơn hàng này.',
          reasoning: 'Đề xuất được lập theo nhu cầu.',
          confidence: 0.9,
        },
        modelUsed: 'gemini-3.1-flash-lite',
        fromCache: false,
        tokenUsage: 7,
      })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          recommendation: 'Ngân sách đạt.',
          reasoning: 'Đề xuất nằm trong hạn mức.',
          confidence: 0.9,
        },
        modelUsed: 'gemini-3.1-flash-lite',
        fromCache: false,
        tokenUsage: 8,
      });

    const result = await runProcurementOrchestrator(
      { scenario: 'scenario_1_normal', mode: 'gemini' },
      buildSeedDataset(new Date('2026-12-15T03:00:00Z'))
    );

    expect(result.runs.map((run) => run.modelUsed)).toEqual([
      'gemini-3.1-flash-lite',
      'gemini-3.1-flash-lite',
      'gemini-3.1-flash-lite',
      'gemini-3.1-flash-lite',
    ]);
    expect(result.runs.map((run) => run.tokenUsage)).toEqual([5, 6, 7, 8]);
    expect(geminiMock).toHaveBeenCalledTimes(4);
  });
});

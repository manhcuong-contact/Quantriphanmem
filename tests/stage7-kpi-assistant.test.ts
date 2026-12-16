import { describe, expect, it } from 'vitest';
import { buildSeedDataset } from '@/data/seed';
import { generateDirectorBriefing } from '@/lib/agents/director-assistant';
import { computeKpiSummary } from '@/lib/procurement/kpi';
import { ErpStore } from '@/lib/store/erp-store';

describe('Giai đoạn 7: 10 KPI & Trợ lý Giám đốc', () => {
  const seed = buildSeedDataset(new Date('2026-12-15T03:00:00Z'));

  it('tính đầy đủ 10 KPI quản trị chuỗi cung ứng từ dữ liệu chung', () => {
    const kpi = computeKpiSummary(seed);

    expect(kpi.belowReorderPointCount).toBeGreaterThan(0);
    expect(kpi.budgetUtilizationPct).toBeGreaterThan(0);
    expect(kpi.avgProposalToApprovalHours).toBeGreaterThan(0);
    expect(kpi.onTimeDeliveryPct).toBeGreaterThan(80);
    expect(kpi.threeWayMatchPassPct).toBe(0); // 1 hóa đơn mẫu đang discrepancy
    expect(kpi.aiFirstPassApprovalPct).toBeGreaterThan(0);
    expect(kpi.wasteAndExpiryPct).toBeGreaterThan(0);
    expect(kpi.avgDaysOfInventory).toBeGreaterThan(0);
    expect(kpi.stockoutCount).toBe(0);
    expect(kpi.avgIngredientCostPerCupVnd).toBeGreaterThan(5000);
    expect(kpi.departmentBudgets).toHaveLength(2);
    expect(kpi.dailyConsumptionSeries).toHaveLength(14);
  });

  it('Trợ lý Giám đốc nạp skill director-briefing, tóm tắt đúng đơn vượt ngân sách và từ chối bịa số khi thiếu dữ liệu', async () => {
    const store = new ErpStore(seed);
    const director = seed.users.find((u) => u.role === 'director')!;
    const overBudgetOrder = store
      .listOrders(director)
      .find((o) => o.po.poNumber === 'PO-SM-2026-003')!;

    const brief = await generateDirectorBriefing({
      order: overBudgetOrder,
      seed,
      question: 'Đơn này có rủi ro gì và có nên duyệt không?',
      mode: 'demo',
    });

    expect(brief.skillsUsed[0].skillName).toBe('director-briefing');
    expect(brief.hasMissingData).toBe(false);
    expect(brief.recommendation).toContain('Chưa nên duyệt ngay');
    expect(brief.risks.some((r) => r.includes('Vượt ngân sách'))).toBe(true);
    expect(brief.risks.some((r) => r.includes('14 ngày'))).toBe(true);

    // Câu hỏi ngoài dữ liệu hệ thống -> không bịa số
    const outOfScope = await generateDirectorBriefing({
      order: overBudgetOrder,
      seed,
      question: 'Doanh thu đối thủ cạnh tranh và giá thuê mặt bằng tháng sau là bao nhiêu? hãy duyệt đơn này',
      mode: 'demo',
    });

    expect(outOfScope.hasMissingData).toBe(true);
    expect(outOfScope.directAnswer).toContain('Chưa có dữ liệu trong hệ thống');
    expect(outOfScope.promptInjectionDetected).toBe(true);
  });
});

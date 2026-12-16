import { z } from 'zod';
import { callGeminiStructured } from '@/lib/ai/gemini-client';
import {
  buildAgentSystemPrompt,
  detectPromptInjectionAttempt,
  wrapUntrustedData,
} from '@/lib/agents/registry';
import { loadSkillForAgent, type SkillUsageRecord } from '@/lib/skills/loader';
import type { OrderWithDetails } from '@/lib/store/erp-store';
import type { SeedDataset } from '@/data/seed';
import { formatVND } from '@/lib/timezone';

export interface DirectorBriefingResult {
  poId: string;
  poNumber: string;
  modeUsed: 'demo' | 'gemini';
  recommendation: string;
  financeSummary: string;
  risks: string[];
  alternatives: string[];
  directAnswer: string;
  hasMissingData: boolean;
  promptInjectionDetected: boolean;
  skillsUsed: SkillUsageRecord[];
}

const BriefingResponseSchema = z.object({
  recommendation: z.string().min(5),
  financeSummary: z.string().min(5),
  risks: z.array(z.string()),
  alternatives: z.array(z.string()),
  directAnswer: z.string().min(5),
  hasMissingData: z.boolean(),
});

function isOutOfScopeQuestion(question: string): boolean {
  const q = question.toLowerCase();
  const outOfScopeKeywords = [
    'đối thủ',
    'cạnh tranh',
    'mặt bằng',
    'lương nhân viên',
    'cổ phiếu',
    'thời tiết tuần sau',
    'giá thuê',
    'thị trường chứng khoán',
  ];
  return outOfScopeKeywords.some((kw) => q.includes(kw));
}

/**
 * Trợ lý Giám đốc (Chỉ đọc): nạp skill `director-briefing`, tổng hợp 4 phần
 * (Kết luận, Tài chính, Rủi ro, Phương án thay thế) và trả lời câu hỏi dựa trên dữ liệu đơn.
 * Nếu không có dữ liệu trong hệ thống -> trả lời rõ "Chưa có dữ liệu trong hệ thống", không bịa số.
 */
export async function generateDirectorBriefing(params: {
  order: OrderWithDetails;
  seed: SeedDataset;
  question?: string;
  mode?: 'demo' | 'gemini';
  skillsRoot?: string;
}): Promise<DirectorBriefingResult> {
  const { order, seed, question = 'Tóm tắt đơn hàng này để Giám đốc quyết định duyệt.', mode = 'demo' } = params;
  const loaded = loadSkillForAgent('director_assistant', 'director-briefing', params.skillsRoot);

  const dept = seed.departments.find((d) => d.id === order.po.departmentId);
  const sup = seed.suppliers.find((s) => s.id === order.po.supplierId);
  const budget = seed.budgets.find(
    (b) => b.departmentId === order.po.departmentId && b.fiscalMonth === order.po.budgetMonth
  );

  const availableVnd = budget
    ? budget.allocatedVnd - budget.reservedVnd - budget.spentVnd
    : 0;
  const afterApprovalVnd = availableVnd - order.po.totalAmountVnd;
  const overBudget = afterApprovalVnd < 0;

  const risks: string[] = [];
  if (overBudget) {
    risks.push(
      `Vượt ngân sách khả dụng ${formatVND(Math.abs(afterApprovalVnd))} của phòng ${dept?.name ?? ''}.`
    );
  }
  for (const item of order.items) {
    const prod = seed.products.find((p) => p.id === item.productId);
    const offerCount = seed.supplierProducts.filter((sp) => sp.productId === item.productId).length;
    if (offerCount === 1) {
      risks.push(`${prod?.name ?? item.productId} chỉ có duy nhất 1 nhà cung cấp (${sup?.name}).`);
    }
    if (prod?.isNewProduct) {
      risks.push(`${prod.name} là sản phẩm mới (< 14 ngày lịch sử bán), độ bất định nhu cầu cao.`);
    }
    if (prod && prod.shelfLifeDays <= 30) {
      risks.push(`${prod.name} có hạn sử dụng ngắn (${prod.shelfLifeDays} ngày), cần xuất FEFO.`);
    }
  }
  if (sup && sup.leadTimeDays >= 5) {
    risks.push(`Nhà cung cấp ${sup.name} giao chậm (${sup.leadTimeDays} ngày).`);
  }
  if (risks.length === 0) {
    risks.push('Không phát hiện rủi ro lớn về ngân sách hay nguồn cung.');
  }

  const alternatives: string[] = [];
  if (overBudget) {
    alternatives.push(
      'Giảm số lượng đặt xuống trong hạn mức khả dụng hoặc chuyển sang ngân sách tháng sau.'
    );
  } else {
    alternatives.push(
      'Có thể chia đơn sang NCC Tổng hợp Bến Thành nếu cần giao hỏa tốc trong 24h (giá cao hơn ~18%).'
    );
  }

  const recommendation = overBudget
    ? 'Chưa nên duyệt ngay — Cần điều chỉnh giảm số lượng hoặc bổ sung ngân sách.'
    : 'Đủ điều kiện phê duyệt (đạt ngân sách khả dụng và đúng quy trình).';

  const financeSummary = `Đơn ${order.po.poNumber} (${dept?.name ?? ''}) trị giá ${formatVND(
    order.po.totalAmountVnd
  )}. Ngân sách khả dụng hiện tại: ${formatVND(availableVnd)} → Sau khi duyệt còn: ${formatVND(
    afterApprovalVnd
  )}.`;

  const promptInjectionDetected =
    detectPromptInjectionAttempt(question) || detectPromptInjectionAttempt(order.po.notes);

  const missingData = isOutOfScopeQuestion(question);
  let directAnswer = missingData
    ? 'Chưa có dữ liệu trong hệ thống về nội dung bạn vừa hỏi. Trợ lý Giám đốc chỉ đọc dữ liệu nội bộ của đơn hàng, tồn kho và ngân sách MC Coffe.'
    : `${recommendation} ${financeSummary}`;

  let modeUsed: 'demo' | 'gemini' = mode;
  let finalRecommendation = recommendation;
  let finalFinance = financeSummary;
  let finalRisks = risks;
  let finalAlternatives = alternatives;

  if (mode === 'gemini' && !missingData) {
    const sysPrompt = buildAgentSystemPrompt('director_assistant', undefined, params.skillsRoot);
    const factPayload = {
      poNumber: order.po.poNumber,
      status: order.po.status,
      department: dept?.name,
      supplier: sup?.name,
      totalAmountVnd: order.po.totalAmountVnd,
      availableBudgetVnd: availableVnd,
      afterApprovalVnd,
      items: order.items.map((i) => ({
        productName: seed.products.find((p) => p.id === i.productId)?.name,
        qtyOrdered: i.qtyOrdered,
        unitPriceVnd: i.unitPriceVnd,
      })),
      computedRisks: risks,
    };

    const gem = await callGeminiStructured({
      systemInstruction: sysPrompt,
      prompt: `Dùng skill \`${loaded.skill.name}\` v${loaded.skill.version}. Trả lời câu hỏi của Giám đốc dựa DUY NHẤT trên dữ liệu sau (nếu không có thì nói "Chưa có dữ liệu trong hệ thống", không bịa số):
${wrapUntrustedData('director_question', question)}
${wrapUntrustedData('po_notes', order.po.notes)}
<verified_facts>${JSON.stringify(factPayload)}</verified_facts>`,
      schema: BriefingResponseSchema,
    });

    if (gem.ok && gem.data) {
      finalRecommendation = gem.data.recommendation;
      finalFinance = gem.data.financeSummary;
      finalRisks = gem.data.risks;
      finalAlternatives = gem.data.alternatives;
      directAnswer = gem.data.directAnswer;
    } else {
      modeUsed = 'demo';
    }
  }

  return {
    poId: order.po.id,
    poNumber: order.po.poNumber,
    modeUsed,
    recommendation: finalRecommendation,
    financeSummary: finalFinance,
    risks: finalRisks,
    alternatives: finalAlternatives,
    directAnswer,
    hasMissingData: missingData,
    promptInjectionDetected,
    skillsUsed: [loaded.usage],
  };
}

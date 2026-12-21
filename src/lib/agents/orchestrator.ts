import crypto from 'node:crypto';
import { z } from 'zod';
import { buildSeedDataset, type SeedDataset } from '@/data/seed';
import {
  calculateReorder,
  checkBudgetForAmount,
  getExpiringBatchesAlert,
  recalculateForSupplier,
  scoreSuppliersForProduct,
  type ReorderCalculationResult,
  type SupplierEvaluationResult,
} from '@/lib/procurement';
import { loadSkillForAgent, type SkillUsageRecord } from '@/lib/skills/loader';
import { addDaysVN } from '@/lib/timezone';
import type { AgentRun, POStatus } from '@/types/domain';
import {
  buildAgentSystemPrompt,
  detectPromptInjectionAttempt,
  wrapUntrustedData,
} from './registry';
import { callGeminiStructured } from '@/lib/ai/gemini-client';

export type OrchestratorScenario =
  | 'all_needed'
  | 'scenario_1_normal'
  | 'scenario_2_over_budget'
  | 'scenario_3_single_supplier'
  | 'scenario_4_new_product'
  | 'scenario_5_noel_spike';

export type AgentExecutionMode = 'demo' | 'gemini';

export type PipelineStepName = 'forecast' | 'sourcing' | 'po_negotiation' | 'auditor';

export interface OrchestratorRequest {
  scenario: OrchestratorScenario;
  mode: AgentExecutionMode;
  requestedSkus?: string[];
  departmentCode?: 'DEPT-OPS' | 'DEPT-MKT';
  userRequest?: string;
  untrustedSupplierNote?: string;
  resumeFromStep?: PipelineStepName;
  previousRuns?: AgentRun[];
  simulateStepFailure?: PipelineStepName;
  skillsRoot?: string;
}

export interface DraftPOLine {
  productId: string;
  sku: string;
  productName: string;
  qtyOrdered: number;
  packUnit: string;
  unitPriceVnd: number;
  lineTotalVnd: number;
  supplierId: string;
  supplierName: string;
  leadTimeDays: number;
  note: string;
}

export interface OrchestratorOutput {
  runGroupId: string;
  scenario: OrchestratorScenario;
  modeUsed: AgentExecutionMode;
  isDemoReplay: boolean;
  demoBanner: string | null;
  finalPOStatus: POStatus;
  auditorAdjustmentAttempts: number;
  needsHumanItems: ReorderCalculationResult[];
  forecastResults: ReorderCalculationResult[];
  sourcingResults: SupplierEvaluationResult[];
  draftPO: {
    poNumber: string;
    departmentId: string;
    departmentName: string;
    budgetMonth: string;
    supplierId: string;
    supplierName: string;
    expectedDeliveryDate: string;
    totalAmountVnd: number;
    items: DraftPOLine[];
  } | null;
  rfqEmailDraft: {
    toEmail: string;
    subject: string;
    body: string;
  } | null;
  budgetSummary: {
    allocatedVnd: number;
    reservedVnd: number;
    spentVnd: number;
    availableVnd: number;
    requestedVnd: number;
    passed: boolean;
    shortfallVnd: number;
  } | null;
  promptInjectionDetected: boolean;
  runs: AgentRun[];
  resumedFromStep: PipelineStepName | null;
}

const ForecastNarrativeSchema = z.object({
  summary: z.string().min(5),
  confidence: z.number().min(0).max(1),
});

const SourcingNarrativeSchema = z.object({
  summary: z.string().min(5),
  confidence: z.number().min(0).max(1),
});

const PoDraftNarrativeSchema = z.object({
  emailSubject: z.string().min(5),
  emailBody: z.string().min(20),
  reasoning: z.string().min(5),
  confidence: z.number().min(0).max(1),
});

const AuditorNarrativeSchema = z.object({
  recommendation: z.string().min(5),
  reasoning: z.string().min(5),
  confidence: z.number().min(0).max(1),
});

function selectSkusForScenario(
  scenario: OrchestratorScenario,
  seed: SeedDataset,
  departmentCode: 'DEPT-OPS' | 'DEPT-MKT' = 'DEPT-OPS'
): string[] {
  switch (scenario) {
    case 'scenario_1_normal':
      return ['PK-CUP-15', 'SG-WHT-14'];
    case 'scenario_2_over_budget':
      return ['CF-ROB-01', 'CF-ARA-02', 'SY-CAR-07', 'PW-MAT-09', 'BK-CRS-20']; // Đặt cà phê hạt + khuyến mãi vượt trần 8 triệu DEPT-MKT ngay cả sau 2 vòng giảm MOQ
    case 'scenario_3_single_supplier':
      return ['PW-MAT-09'];
    case 'scenario_4_new_product':
      return ['SY-TET-08'];
    case 'scenario_5_noel_spike':
      return ['MK-FRS-04', 'PK-CUP-15'];
    case 'all_needed':
    default:
      const departmentId = seed.departments.find((d) => d.code === departmentCode)?.id;
      return seed.products
        .filter((p) => p.departmentId === departmentId)
        .map((p) => p.sku);
  }
}

function buildDemoRfqEmail(
  supplierName: string,
  supplierEmail: string,
  items: DraftPOLine[],
  replyDeadline: string
) {
  const linesText = items
    .map(
      (i, idx) =>
        `${idx + 1}. ${i.productName} (${i.sku}): ${i.qtyOrdered} ${i.packUnit} — Đơn giá dự kiến ${i.unitPriceVnd.toLocaleString('vi-VN')} đ`
    )
    .join('\n');

  return {
    toEmail: supplierEmail,
    subject: `[MC Coffe] Yêu cầu báo giá & xác nhận giao hàng (${items.map((i) => i.sku).join(', ')})`,
    body: `Kính gửi Quý đối tác ${supplierName},

Chuỗi cà phê MC Coffe kính đề nghị Quý công ty báo giá và xác nhận lịch giao hàng cho các mặt hàng sau tại Kho Trung Tâm TP.HCM:

${linesText}

Điều kiện giao nhận:
- Hàng nguyên đai nguyên kiện, đảm bảo đúng nhiệt độ bảo quản quy định.
- Lô hàng nhập mới cần hạn sử dụng còn tối thiểu 70% vòng đời sản phẩm.
- Thời hạn phản hồi báo giá: trước 16:00 ngày ${replyDeadline}.

Lưu ý: Đây là bản nháp hỏi giá nội bộ chờ xác nhận của nhân viên thu mua.
Trân trọng,
Bộ phận Thu mua — MC Coffe`,
  };
}

/**
 * Chạy toàn bộ quy trình 4 bước Agent theo máy trạng thái:
 * Forecast -> Sourcing -> PO & RFQ -> Auditor (tối đa 2 vòng điều chỉnh nếu vượt ngân sách).
 */
export async function runProcurementOrchestrator(
  req: OrchestratorRequest,
  seed: SeedDataset = buildSeedDataset()
): Promise<OrchestratorOutput> {
  const runGroupId = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const isDemoInitial = req.mode === 'demo';
  const injectionDetected = detectPromptInjectionAttempt(
    [req.userRequest, req.untrustedSupplierNote].filter(Boolean).join('\n')
  );

  const stepOrder: PipelineStepName[] = ['forecast', 'sourcing', 'po_negotiation', 'auditor'];
  const startIdx = req.resumeFromStep ? stepOrder.indexOf(req.resumeFromStep) : 0;
  const runs: AgentRun[] = req.previousRuns ? [...req.previousRuns] : [];

  const targetSkus = req.requestedSkus?.length
    ? req.requestedSkus
    : selectSkusForScenario(req.scenario, seed, req.departmentCode);
  const targetProducts = seed.products.filter((p) => targetSkus.includes(p.sku));

  const department =
    req.scenario === 'scenario_2_over_budget' || req.departmentCode === 'DEPT-MKT'
      ? seed.departments.find((d) => d.code === 'DEPT-MKT')!
      : seed.departments.find((d) => d.code === 'DEPT-OPS')!;

  const budget = seed.budgets.find(
    (b) => b.departmentId === department.id && b.fiscalMonth === seed.currentMonth
  )!;

  // =========================================================================
  // BƯỚC 1: AGENT DỰ BÁO (Forecast)
  // =========================================================================
  const t1 = Date.now();
  const forecastSkills: SkillUsageRecord[] = [];
  const forecastCalcResults: ReorderCalculationResult[] = [];
  let forecastModelUsed: string | null = null;

  for (const product of targetProducts) {
    const inv = seed.inventory.find((i) => i.productId === product.id)!;
    const defSp =
      seed.supplierProducts.find(
        (sp) => sp.productId === product.id && sp.supplierId === product.defaultSupplierId
      ) ?? seed.supplierProducts.find((sp) => sp.productId === product.id)!;

    const calc = calculateReorder({
      product,
      qtyOnHand: inv.qtyOnHand,
      qtyOnOrder: inv.qtyOnOrder,
      salesHistory: seed.salesHistory,
      referenceDate: seed.referenceDate,
      leadTimeDays: defSp.leadTimeDays,
      moq: defSp.moq,
      unitPriceVnd: defSp.unitPriceVnd,
      context:
        req.scenario === 'scenario_5_noel_spike'
          ? { isPromo: true, isWeekend: true }
          : undefined,
    });
    forecastCalcResults.push(calc);
  }

  const expiringAlerts = getExpiringBatchesAlert(seed.productBatches, seed.referenceDate, 7);
  const needsHumanItems = forecastCalcResults.filter((r) => r.needsHuman);
  const orderableItems = forecastCalcResults.filter((r) => r.shouldOrder && !r.needsHuman);

  let modeUsed: AgentExecutionMode = req.mode;
  let demoBanner: string | null = isDemoInitial
    ? 'Dữ liệu mẫu (Chế độ Demo 0đ — số liệu tính từ code chuẩn Giai đoạn 2)'
    : null;
  const fallbackToDemo = (reason: string) => {
    modeUsed = 'demo';
    demoBanner = `Dữ liệu mẫu (Gemini không hoàn tất phần diễn giải: ${reason})`;
  };

  if (startIdx <= 0) {
    if (req.simulateStepFailure === 'forecast') {
      runs.push({
        id: crypto.randomUUID(),
        runGroupId,
        poId: null,
        agentName: 'forecast',
        stepOrder: 1,
        status: 'error',
        inputSummary: `Kiểm tra ${targetProducts.length} mặt hàng`,
        outputJson: {},
        reasoning: 'Lỗi giả lập tại bước Dự báo để kiểm tra khả năng chạy tiếp.',
        confidence: 0,
        skillsUsed: [],
        tokenUsage: 0,
        durationMs: Date.now() - t1,
        errorMessage: 'Lỗi giả lập kết nối ở bước Dự báo',
        isDemoReplay: isDemoInitial,
        createdAt: nowIso,
      });
      return {
        runGroupId,
        scenario: req.scenario,
        modeUsed,
        isDemoReplay: isDemoInitial,
        demoBanner,
        finalPOStatus: 'needs_human',
        auditorAdjustmentAttempts: 0,
        needsHumanItems,
        forecastResults: forecastCalcResults,
        sourcingResults: [],
        draftPO: null,
        rfqEmailDraft: null,
        budgetSummary: null,
        promptInjectionDetected: injectionDetected,
        runs,
        resumedFromStep: req.resumeFromStep ?? null,
      };
    }

    const loaded = loadSkillForAgent('forecast', 'reorder-analysis', req.skillsRoot, nowIso);
    forecastSkills.push(loaded.usage);

    let forecastSummary = `Đã phân tích ${forecastCalcResults.length} mặt hàng: ${orderableItems.length} mặt hàng cần đặt, ${needsHumanItems.length} mặt hàng cần người quyết định, ${expiringAlerts.length} lô sắp hết hạn <= 7 ngày.`;
    let forecastConfidence = 0.94;
    let forecastTokens = 0;

    if (req.mode === 'gemini') {
      const sysPrompt = buildAgentSystemPrompt('forecast', undefined, req.skillsRoot);
      const userPrompt = `Dựa trên skill \`${loaded.skill.name}\` v${loaded.skill.version} và kết quả tính toán JSON sau, hãy tóm tắt ngắn gọn tình hình đặt hàng bằng tiếng Việt:
${req.userRequest ? `Yêu cầu của người dùng: ${wrapUntrustedData('user_request', req.userRequest)}\n` : ''}
${wrapUntrustedData('supplier_or_product_note', req.untrustedSupplierNote)}
<calc_results>
${JSON.stringify(
  forecastCalcResults.map((r) => ({
    sku: r.sku,
    name: r.productName,
    historyDays: r.historyDays,
    shouldOrder: r.shouldOrder,
    needsHuman: r.needsHuman,
    finalOrderQty: r.finalOrderQty,
    rop: r.reorderPoint,
    reason: r.reason,
  }))
)}
</calc_results>`;

      const gem = await callGeminiStructured({
        systemInstruction: sysPrompt,
        prompt: userPrompt,
        schema: ForecastNarrativeSchema,
      });

      if (gem.ok && gem.data) {
        forecastSummary = gem.data.summary;
        forecastConfidence = gem.data.confidence;
        forecastTokens = gem.tokenUsage;
        forecastModelUsed = gem.modelUsed ?? null;
      } else {
        fallbackToDemo(gem.errorMessage ?? 'Gemini không trả về kết quả.');
      }
    }

    runs.push({
      id: crypto.randomUUID(),
      runGroupId,
      poId: null,
      agentName: 'forecast',
      stepOrder: 1,
      status: 'completed',
      inputSummary: `Phân tích ${targetProducts.map((p) => p.sku).join(', ')}`,
      outputJson: {
        orderableSkus: orderableItems.map((i) => ({ sku: i.sku, qty: i.finalOrderQty })),
        needsHumanSkus: needsHumanItems.map((i) => i.sku),
        expiringAlertsCount: expiringAlerts.length,
      },
      reasoning: forecastSummary,
      modelUsed: forecastModelUsed,
      confidence: forecastConfidence,
      skillsUsed: forecastSkills,
      tokenUsage: forecastTokens,
      durationMs: Date.now() - t1,
      errorMessage: null,
      isDemoReplay: modeUsed === 'demo',
      createdAt: nowIso,
    });
  }

  // Nếu toàn bộ sản phẩm đều cần người quyết định (vd Tình huống 4: Syrup Tết mới) -> dừng và chuyển người
  if (orderableItems.length === 0) {
    return {
      runGroupId,
      scenario: req.scenario,
      modeUsed,
      isDemoReplay: modeUsed === 'demo',
      demoBanner,
      finalPOStatus: 'needs_human',
      auditorAdjustmentAttempts: 0,
      needsHumanItems,
      forecastResults: forecastCalcResults,
      sourcingResults: [],
      draftPO: null,
      rfqEmailDraft: null,
      budgetSummary: null,
      promptInjectionDetected: injectionDetected,
      runs,
      resumedFromStep: req.resumeFromStep ?? null,
    };
  }

  // =========================================================================
  // BƯỚC 2: AGENT SOURCING (Chọn NCC + tính lại SS/ROP/Q theo L mới)
  // =========================================================================
  const t2 = Date.now();
  const sourcingResults: SupplierEvaluationResult[] = [];
  const recalculatedItems: {
    calc: ReorderCalculationResult;
    evalResult: SupplierEvaluationResult;
  }[] = [];

  for (const item of orderableItems) {
    const product = seed.products.find((p) => p.id === item.productId)!;
    const inv = seed.inventory.find((i) => i.productId === product.id)!;
    const evalRes = scoreSuppliersForProduct(
      product.id,
      seed.supplierProducts,
      seed.suppliers
    );
    sourcingResults.push(evalRes);

    const selectedOffer = seed.supplierProducts.find(
      (sp) => sp.productId === product.id && sp.supplierId === evalRes.selected?.supplierId
    )!;

    // Bắt buộc tính lại theo L và MOQ của NCC vừa chọn
    const recalc = recalculateForSupplier(
      {
        product,
        qtyOnHand: inv.qtyOnHand,
        qtyOnOrder: inv.qtyOnOrder,
        salesHistory: seed.salesHistory,
        referenceDate: seed.referenceDate,
        context:
          req.scenario === 'scenario_5_noel_spike'
            ? { isPromo: true, isWeekend: true }
            : undefined,
      },
      selectedOffer
    );
    recalculatedItems.push({ calc: recalc, evalResult: evalRes });
  }

  if (startIdx <= 1) {
    const loaded = loadSkillForAgent('sourcing', 'supplier-evaluation', req.skillsRoot, nowIso);
    const singleSupplierCount = sourcingResults.filter((s) => s.singleSupplier).length;
    let sourcingSummary =
      singleSupplierCount > 0
        ? `Đã đánh giá ${sourcingResults.length} mặt hàng; phát hiện ${singleSupplierCount} mặt hàng chỉ có 1 nhà cung cấp duy nhất (cần lưu ý rủi ro nguồn cung).`
        : `Đã chấm điểm và chọn nhà cung cấp tối ưu cho ${sourcingResults.length} mặt hàng, kèm phương án dự phòng và tính lại ROP/Q theo thời gian giao mới.`;
    let sourcingConf = 0.92;
    let sourcingTokens = 0;
    let sourcingModelUsed: string | null = null;

    if (modeUsed === 'gemini') {
      const sysPrompt = buildAgentSystemPrompt('sourcing', undefined, req.skillsRoot);
      const gem = await callGeminiStructured({
        systemInstruction: sysPrompt,
        prompt: `Dựa trên skill \`${loaded.skill.name}\` v${loaded.skill.version}, giải thích ngắn gọn lựa chọn nhà cung cấp:\n${JSON.stringify(
          sourcingResults.map((s) => ({
            productId: s.productId,
            singleSupplier: s.singleSupplier,
            selected: s.selected?.supplierName,
            backup: s.backup?.supplierName,
            note: s.note,
          }))
        )}`,
        schema: SourcingNarrativeSchema,
      });
      if (gem.ok && gem.data) {
        sourcingSummary = gem.data.summary;
        sourcingConf = gem.data.confidence;
        sourcingTokens = gem.tokenUsage;
        sourcingModelUsed = gem.modelUsed ?? null;
      } else {
        fallbackToDemo(gem.errorMessage ?? 'Gemini không trả về kết quả.');
      }
    }

    runs.push({
      id: crypto.randomUUID(),
      runGroupId,
      poId: null,
      agentName: 'sourcing',
      stepOrder: 2,
      status: 'completed',
      inputSummary: `Chấm điểm NCC cho ${sourcingResults.length} mặt hàng`,
      outputJson: {
        selections: sourcingResults.map((s) => ({
          selected: s.selected?.supplierCode,
          backup: s.backup?.supplierCode ?? null,
          singleSupplier: s.singleSupplier,
        })),
      },
      reasoning: sourcingSummary,
      modelUsed: sourcingModelUsed,
      confidence: sourcingConf,
      skillsUsed: [loaded.usage],
      tokenUsage: sourcingTokens,
      durationMs: Date.now() - t2,
      errorMessage: null,
      isDemoReplay: modeUsed === 'demo',
      createdAt: nowIso,
    });
  }

  // =========================================================================
  // BƯỚC 3 & 4: ĐÀM PHÁN PO <-> AUDITOR (Vòng lặp tối đa 2 lần điều chỉnh)
  // =========================================================================
  let currentLines: DraftPOLine[] = recalculatedItems.map(({ calc, evalResult }) => {
    const qtyOrdered =
      calc.finalOrderQty > 0 ? calc.finalOrderQty : evalResult.selected!.moq;
    return {
      productId: calc.productId,
      sku: calc.sku,
      productName: calc.productName,
      qtyOrdered,
      packUnit: seed.products.find((p) => p.id === calc.productId)!.packUnit,
      unitPriceVnd: calc.unitPriceVnd,
      lineTotalVnd: qtyOrdered * calc.unitPriceVnd,
      supplierId: evalResult.selected!.supplierId,
      supplierName: evalResult.selected!.supplierName,
      leadTimeDays: calc.leadTimeDays,
      note: calc.reason,
    };
  });

  let auditorAttempts = 0;
  let finalPOStatus: POStatus = 'pending_approval';
  let rfqEmailDraft: OrchestratorOutput['rfqEmailDraft'] = null;
  let budgetSummary: OrchestratorOutput['budgetSummary'] = null;

  const poSkills = [
    loadSkillForAgent('po_negotiation', 'rfq-email-writing', req.skillsRoot, nowIso).usage,
    loadSkillForAgent('po_negotiation', 'po-drafting', req.skillsRoot, nowIso).usage,
  ];
  const auditorSkill = loadSkillForAgent('auditor', 'budget-compliance', req.skillsRoot, nowIso);

  for (let loop = 0; loop <= 2; loop++) {
    const t3 = Date.now();
    const primarySupplierId = currentLines[0].supplierId;
    const primarySupplier = seed.suppliers.find((s) => s.id === primarySupplierId)!;
    const totalAmountVnd = currentLines.reduce((acc, l) => acc + l.lineTotalVnd, 0);

    rfqEmailDraft = buildDemoRfqEmail(
      primarySupplier.name,
      primarySupplier.contactEmail,
      currentLines,
      addDaysVN(seed.referenceDate, 1)
    );

    let poReasoning =
      loop === 0
        ? `Đã lập PO nháp và email hỏi giá (RFQ) gửi ${primarySupplier.name} với tổng giá trị ${totalAmountVnd.toLocaleString('vi-VN')} đ.`
        : `Đã điều chỉnh PO nháp lần ${loop} theo yêu cầu của Auditor, tổng giá trị mới: ${totalAmountVnd.toLocaleString('vi-VN')} đ.`;
    let poTokens = 0;
    let poModelUsed: string | null = null;

    if (modeUsed === 'gemini' && loop === 0) {
      const sysPrompt = buildAgentSystemPrompt('po_negotiation', undefined, req.skillsRoot);
      const gem = await callGeminiStructured({
        systemInstruction: sysPrompt,
        prompt: `Dùng skill \`rfq-email-writing\` và \`po-drafting\`. Hãy viết email RFQ nháp và lý do lập đơn cho dữ liệu sau:
${wrapUntrustedData('supplier_note', req.untrustedSupplierNote)}
<po_lines>${JSON.stringify(currentLines)}</po_lines>`,
        schema: PoDraftNarrativeSchema,
      });
      if (gem.ok && gem.data) {
        rfqEmailDraft = {
          toEmail: primarySupplier.contactEmail,
          subject: gem.data.emailSubject,
          body: gem.data.emailBody,
        };
        poReasoning = gem.data.reasoning;
        poTokens = gem.tokenUsage;
        poModelUsed = gem.modelUsed ?? null;
      } else {
        fallbackToDemo(gem.errorMessage ?? 'Gemini không trả về kết quả.');
      }
    }

    if (startIdx <= 2 || loop > 0) {
      runs.push({
        id: crypto.randomUUID(),
        runGroupId,
        poId: null,
        agentName: 'po_negotiation',
        stepOrder: runs.length + 1,
        status: 'completed',
        inputSummary: `Lập PO nháp & RFQ (vòng ${loop + 1})`,
        outputJson: {
          totalAmountVnd,
          itemsCount: currentLines.length,
          supplierCode: primarySupplier.code,
        },
        reasoning: poReasoning,
        modelUsed: poModelUsed,
        confidence: 0.93,
        skillsUsed: poSkills,
        tokenUsage: poTokens,
        durationMs: Date.now() - t3,
        errorMessage: null,
        isDemoReplay: modeUsed === 'demo',
        createdAt: nowIso,
      });
    }

    // Bước 4: Auditor kiểm ngân sách
    const t4 = Date.now();
    const check = checkBudgetForAmount(budget, totalAmountVnd);
    budgetSummary = {
      allocatedVnd: budget.allocatedVnd,
      reservedVnd: budget.reservedVnd,
      spentVnd: budget.spentVnd,
      availableVnd: check.availableVnd,
      requestedVnd: totalAmountVnd,
      passed: check.passed,
      shortfallVnd: check.shortfallVnd,
    };

    if (check.passed) {
      finalPOStatus = 'pending_approval';
      let auditorMsg = `${check.message} AI Giám đốc Lan Anh sẽ tự phê duyệt theo chính sách ngân sách.`;
      let auditorTokens = 0;
      let auditorModelUsed: string | null = null;
      if (modeUsed === 'gemini') {
        const sysPrompt = buildAgentSystemPrompt('auditor', undefined, req.skillsRoot);
        const gem = await callGeminiStructured({
          systemInstruction: sysPrompt,
          prompt: `Dùng skill \`budget-compliance\`. Kiểm ngân sách đạt: ${JSON.stringify(budgetSummary)}. ${wrapUntrustedData('supplier_note', req.untrustedSupplierNote)}`,
          schema: AuditorNarrativeSchema,
        });
        if (gem.ok && gem.data) {
          auditorMsg = `${gem.data.recommendation} — ${gem.data.reasoning} AI Giám đốc Lan Anh tự phê duyệt theo chính sách ngân sách.`;
          auditorTokens = gem.tokenUsage;
          auditorModelUsed = gem.modelUsed ?? null;
        } else {
          fallbackToDemo(gem.errorMessage ?? 'Gemini không trả về kết quả.');
        }
      }

      runs.push({
        id: crypto.randomUUID(),
        runGroupId,
        poId: null,
        agentName: 'auditor',
        stepOrder: runs.length + 1,
        status: 'completed',
        inputSummary: `Kiểm ngân sách phòng ${department.name}`,
        outputJson: { ...budgetSummary },
        reasoning: auditorMsg,
        modelUsed: auditorModelUsed,
        confidence: 0.98,
        skillsUsed: [auditorSkill.usage],
        tokenUsage: auditorTokens,
        durationMs: Date.now() - t4,
        errorMessage: null,
        isDemoReplay: modeUsed === 'demo',
        createdAt: nowIso,
      });
      break;
    }

    // Không đạt ngân sách
    if (loop < 2) {
      auditorAttempts++;
      runs.push({
        id: crypto.randomUUID(),
        runGroupId,
        poId: null,
        agentName: 'auditor',
        stepOrder: runs.length + 1,
        status: 'transferring',
        inputSummary: `Kiểm ngân sách phòng ${department.name} (vòng ${loop + 1})`,
        outputJson: { ...budgetSummary },
        reasoning: `${check.message} Yêu cầu điều chỉnh lần ${auditorAttempts}/2.`,
        confidence: 0.97,
        skillsUsed: [auditorSkill.usage],
        tokenUsage: 0,
        durationMs: Date.now() - t4,
        errorMessage: null,
        isDemoReplay: modeUsed === 'demo',
        createdAt: nowIso,
      });

      if (loop === 0) {
        // Điều chỉnh vòng 1: Giảm số lượng về mức MOQ của NCC hiện tại
        currentLines = currentLines.map((line) => {
          const sp = seed.supplierProducts.find(
            (s) => s.productId === line.productId && s.supplierId === line.supplierId
          )!;
          const reducedQty = Math.max(sp.moq, Math.floor(line.qtyOrdered * 0.6));
          return {
            ...line,
            qtyOrdered: reducedQty,
            lineTotalVnd: reducedQty * line.unitPriceVnd,
            note: `Giảm số lượng về gần MOQ (${sp.moq}) do vượt ngân sách vòng 1`,
          };
        });
      } else {
        // Điều chỉnh vòng 2: Đổi sang NCC có MOQ thấp hơn (nếu có) và đặt đúng MOQ
        currentLines = currentLines.map((line) => {
          const offers = seed.supplierProducts
            .filter((s) => s.productId === line.productId)
            .sort((a, b) => a.moq * a.unitPriceVnd - b.moq * b.unitPriceVnd);
          const lowestMinCostOffer = offers[0];
          const sup = seed.suppliers.find((s) => s.id === lowestMinCostOffer.supplierId)!;
          return {
            ...line,
            supplierId: sup.id,
            supplierName: sup.name,
            leadTimeDays: lowestMinCostOffer.leadTimeDays,
            qtyOrdered: lowestMinCostOffer.moq,
            unitPriceVnd: lowestMinCostOffer.unitPriceVnd,
            lineTotalVnd: lowestMinCostOffer.moq * lowestMinCostOffer.unitPriceVnd,
            note: `Đổi sang ${sup.code} (MOQ ${lowestMinCostOffer.moq}) để tối thiểu hóa chi phí vòng 2`,
          };
        });
      }
      continue;
    }

    // Quá 2 lần điều chỉnh vẫn vượt ngân sách -> chuyển người xử lý
    finalPOStatus = 'needs_human';
    runs.push({
      id: crypto.randomUUID(),
      runGroupId,
      poId: null,
      agentName: 'auditor',
      stepOrder: runs.length + 1,
      status: 'error',
      inputSummary: `Kiểm ngân sách phòng ${department.name} (sau 2 lần điều chỉnh)`,
      outputJson: { ...budgetSummary },
      reasoning: `${check.message} Đã thử điều chỉnh 2 lần (giảm số lượng và đổi NCC) nhưng vẫn vượt ngân sách. Chuyển người xử lý.`,
      confidence: 0.99,
      skillsUsed: [auditorSkill.usage],
      tokenUsage: 0,
      durationMs: Date.now() - t4,
      errorMessage: 'Vượt ngân sách sau 2 lần tự điều chỉnh',
      isDemoReplay: modeUsed === 'demo',
      createdAt: nowIso,
    });
  }

  const primarySupplierId = currentLines[0].supplierId;
  const primarySupplier = seed.suppliers.find((s) => s.id === primarySupplierId)!;
  const maxLead = Math.max(...currentLines.map((l) => l.leadTimeDays));
  const totalAmountVnd = currentLines.reduce((acc, l) => acc + l.lineTotalVnd, 0);

  return {
    runGroupId,
    scenario: req.scenario,
    modeUsed,
    isDemoReplay: modeUsed === 'demo',
    demoBanner,
    finalPOStatus,
    auditorAdjustmentAttempts: auditorAttempts,
    needsHumanItems,
    forecastResults: forecastCalcResults,
    sourcingResults,
    draftPO: {
      poNumber: `PO-AI-${seed.referenceDate.replaceAll('-', '')}-${runGroupId.slice(0, 4).toUpperCase()}`,
      departmentId: department.id,
      departmentName: department.name,
      budgetMonth: seed.currentMonth,
      supplierId: primarySupplier.id,
      supplierName: primarySupplier.name,
      expectedDeliveryDate: addDaysVN(seed.referenceDate, maxLead),
      totalAmountVnd,
      items: currentLines,
    },
    rfqEmailDraft,
    budgetSummary,
    promptInjectionDetected: injectionDetected,
    runs,
    resumedFromStep: req.resumeFromStep ?? null,
  };
}

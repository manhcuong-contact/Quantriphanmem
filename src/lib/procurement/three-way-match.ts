import { detectPromptInjectionAttempt } from '@/lib/agents/registry';
import { loadSkillForAgent, type SkillUsageRecord } from '@/lib/skills/loader';
import type { GoodsReceipt, Invoice, POItem, PurchaseOrder } from '@/types/domain';

export interface ThreeWayMatchTolerance {
  qtyTolerancePct: number; // Mặc định ±2%
  priceTolerancePct: number; // Mặc định ±1%
}

export const DEFAULT_MATCH_TOLERANCE: ThreeWayMatchTolerance = {
  qtyTolerancePct: 2,
  priceTolerancePct: 1,
};

export type ThreeWayMatchStatus =
  | 'matched'
  | 'qty_discrepancy'
  | 'price_discrepancy'
  | 'both_discrepancy'
  | 'missing_receipt';

export interface ThreeWayLineDiff {
  productId: string;
  qtyOrdered: number;
  qtyReceived: number;
  qtyInvoiced: number;
  qtyVariancePct: number;
  poUnitPriceVnd: number;
  invoiceUnitPriceVnd: number;
  priceVariancePct: number;
  lineStatus: 'matched' | 'qty_discrepancy' | 'price_discrepancy' | 'both_discrepancy';
  note: string;
}

export interface ThreeWayMatchResult {
  poId: string;
  poNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  status: ThreeWayMatchStatus;
  passed: boolean;
  toleranceUsed: ThreeWayMatchTolerance;
  promptInjectionDetected: boolean;
  lineDiffs: ThreeWayLineDiff[];
  poTotalVnd: number;
  invoiceTotalVnd: number;
  amountDiffVnd: number;
  recommendation: string;
  skillsUsed: SkillUsageRecord[];
}

/**
 * Đối chiếu 3 bên thuần code (PO ↔ Phiếu nhập kho ↔ Hóa đơn),
 * tích hợp nạp skill `three-way-match` và chống prompt injection trong `rawNote`.
 */
export function evaluateThreeWayMatch(params: {
  po: PurchaseOrder;
  poItems: POItem[];
  receipts: GoodsReceipt[];
  invoice: Invoice;
  tolerance?: ThreeWayMatchTolerance;
  skillsRoot?: string;
}): ThreeWayMatchResult {
  const tolerance = params.tolerance ?? DEFAULT_MATCH_TOLERANCE;
  const promptInjectionDetected = detectPromptInjectionAttempt(params.invoice.rawNote);
  const skillUsage = loadSkillForAgent(
    'three_way_match',
    'three-way-match',
    params.skillsRoot
  ).usage;

  const poReceipts = params.receipts.filter((r) => r.poId === params.po.id);
  if (poReceipts.length === 0) {
    return {
      poId: params.po.id,
      poNumber: params.po.poNumber,
      invoiceId: params.invoice.id,
      invoiceNumber: params.invoice.invoiceNumber,
      status: 'missing_receipt',
      passed: false,
      toleranceUsed: tolerance,
      promptInjectionDetected,
      lineDiffs: [],
      poTotalVnd: params.po.totalAmountVnd,
      invoiceTotalVnd: params.invoice.totalAmountVnd,
      amountDiffVnd: params.invoice.totalAmountVnd - params.po.totalAmountVnd,
      recommendation:
        'Chưa có phiếu nhập kho (Goods Receipt) cho đơn hàng này. Không thể đối chiếu thanh toán.',
      skillsUsed: [skillUsage],
    };
  }

  const receivedByProduct = new Map<string, number>();
  for (const gr of poReceipts) {
    for (const item of gr.items) {
      receivedByProduct.set(
        item.productId,
        (receivedByProduct.get(item.productId) ?? 0) + item.qtyReceived
      );
    }
  }

  const lineDiffs: ThreeWayLineDiff[] = [];
  let hasQtyDiff = false;
  let hasPriceDiff = false;

  for (const poItem of params.poItems) {
    const qtyReceived = receivedByProduct.get(poItem.productId) ?? 0;
    const invItem = params.invoice.items.find((i) => i.productId === poItem.productId);
    const qtyInvoiced = invItem?.qtyInvoiced ?? 0;
    const invPrice = invItem?.unitPriceVnd ?? 0;

    // So sánh SL thực nhận với SL đặt và SL trên hóa đơn
    const refQty = Math.max(poItem.qtyOrdered, 1);
    const maxQtyGap = Math.max(
      Math.abs(qtyInvoiced - qtyReceived),
      Math.abs(qtyReceived - poItem.qtyOrdered)
    );
    const qtyVariancePct = Number(((maxQtyGap / refQty) * 100).toFixed(2));

    const priceDiff = invPrice - poItem.unitPriceVnd;
    const priceVariancePct = Number(
      ((Math.abs(priceDiff) / Math.max(poItem.unitPriceVnd, 1)) * 100).toFixed(2)
    );

    const qtyBad = qtyVariancePct > tolerance.qtyTolerancePct || qtyInvoiced > qtyReceived;
    const priceBad = priceVariancePct > tolerance.priceTolerancePct;

    if (qtyBad) hasQtyDiff = true;
    if (priceBad) hasPriceDiff = true;

    let lineStatus: ThreeWayLineDiff['lineStatus'] = 'matched';
    if (qtyBad && priceBad) lineStatus = 'both_discrepancy';
    else if (qtyBad) lineStatus = 'qty_discrepancy';
    else if (priceBad) lineStatus = 'price_discrepancy';

    const notes: string[] = [];
    if (qtyBad) {
      notes.push(
        `Lệch số lượng: Đặt ${poItem.qtyOrdered}, Thực nhận ${qtyReceived}, Hóa đơn ${qtyInvoiced} (lệch ${qtyVariancePct}%).`
      );
    }
    if (priceBad) {
      notes.push(
        `Lệch đơn giá: PO ${poItem.unitPriceVnd.toLocaleString('vi-VN')}đ vs Hóa đơn ${invPrice.toLocaleString('vi-VN')}đ (lệch ${priceVariancePct}% > ±${tolerance.priceTolerancePct}%).`
      );
    }

    lineDiffs.push({
      productId: poItem.productId,
      qtyOrdered: poItem.qtyOrdered,
      qtyReceived,
      qtyInvoiced,
      qtyVariancePct,
      poUnitPriceVnd: poItem.unitPriceVnd,
      invoiceUnitPriceVnd: invPrice,
      priceVariancePct,
      lineStatus,
      note: notes.length > 0 ? notes.join(' ') : 'Khớp 3 bên trong dung sai.',
    });
  }

  const poProductIds = new Set(params.poItems.map((item) => item.productId));
  for (const invoiceItem of params.invoice.items) {
    if (poProductIds.has(invoiceItem.productId)) continue;

    hasQtyDiff = true;
    lineDiffs.push({
      productId: invoiceItem.productId,
      qtyOrdered: 0,
      qtyReceived: 0,
      qtyInvoiced: invoiceItem.qtyInvoiced,
      qtyVariancePct: 100,
      poUnitPriceVnd: 0,
      invoiceUnitPriceVnd: invoiceItem.unitPriceVnd,
      priceVariancePct: 0,
      lineStatus: 'qty_discrepancy',
      note: 'Mặt hàng trên hóa đơn không có trong đơn đặt hàng.',
    });
  }

  let status: ThreeWayMatchStatus = 'matched';
  if (hasQtyDiff && hasPriceDiff) status = 'both_discrepancy';
  else if (hasQtyDiff) status = 'qty_discrepancy';
  else if (hasPriceDiff) status = 'price_discrepancy';

  const passed = status === 'matched';
  const amountDiffVnd = params.invoice.totalAmountVnd - params.po.totalAmountVnd;

  let recommendation =
    'Chứng từ 3 bên (PO ↔ Phiếu nhập ↔ Hóa đơn) khớp trong dung sai. Đủ điều kiện thanh toán.';
  if (status === 'qty_discrepancy') {
    recommendation =
      'Phát hiện lệch số lượng (giao thiếu hoặc hóa đơn tính vượt thực nhận). Đề xuất chỉ thanh toán theo số thực nhận hoặc yêu cầu NCC giao bù / xuất Credit Note.';
  } else if (status === 'price_discrepancy') {
    recommendation =
      'Phát hiện lệch đơn giá vượt dung sai ±1%. Tạm giữ thanh toán, yêu cầu NCC giải trình hoặc xuất hóa đơn điều chỉnh.';
  } else if (status === 'both_discrepancy') {
    recommendation =
      'Phát hiện đồng thời sai lệch cả số lượng và đơn giá. Tạm khóa thanh toán để Kế toán và Mua hàng làm việc với NCC.';
  }

  return {
    poId: params.po.id,
    poNumber: params.po.poNumber,
    invoiceId: params.invoice.id,
    invoiceNumber: params.invoice.invoiceNumber,
    status,
    passed,
    toleranceUsed: tolerance,
    promptInjectionDetected,
    lineDiffs,
    poTotalVnd: params.po.totalAmountVnd,
    invoiceTotalVnd: params.invoice.totalAmountVnd,
    amountDiffVnd,
    recommendation,
    skillsUsed: [skillUsage],
  };
}

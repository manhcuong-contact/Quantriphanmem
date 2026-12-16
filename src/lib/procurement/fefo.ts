import { addDaysVN } from '@/lib/timezone';
import type { ProductBatch } from '@/types/domain';

export interface FefoAllocationItem {
  batchId: string;
  batchCode: string;
  expiryDate: string;
  qtyAllocated: number;
  remainingAfterIssue: number;
}

export interface FefoAllocationResult {
  requestedQty: number;
  allocatedQty: number;
  shortfallQty: number;
  allocations: FefoAllocationItem[];
  skippedExpiredBatches: { batchId: string; batchCode: string; expiryDate: string; qtyRemaining: number }[];
}

export interface BatchExpiryAlert {
  batchId: string;
  productId: string;
  batchCode: string;
  expiryDate: string;
  daysLeft: number;
  qtyRemaining: number;
  severity: 'expired' | 'expiring_soon';
  message: string;
}

function diffDaysVN(fromDate: string, toDate: string): number {
  const [y1, m1, d1] = fromDate.split('-').map(Number);
  const [y2, m2, d2] = toDate.split('-').map(Number);
  const utc1 = Date.UTC(y1, m1 - 1, d1);
  const utc2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((utc2 - utc1) / 86_400_000);
}

/**
 * Xuất kho theo nguyên tắc FEFO (First Expired, First Out):
 * Lô nào còn hạn và hết hạn sớm nhất sẽ được xuất trước; lô đã hết hạn bị chặn xuất.
 */
export function allocateFEFO(
  batches: ProductBatch[],
  qtyToIssue: number,
  referenceDate: string
): FefoAllocationResult {
  if (qtyToIssue <= 0) {
    return {
      requestedQty: qtyToIssue,
      allocatedQty: 0,
      shortfallQty: 0,
      allocations: [],
      skippedExpiredBatches: [],
    };
  }

  const nonEmpty = batches.filter((b) => b.qtyRemaining > 0);
  const expired = nonEmpty
    .filter((b) => b.expiryDate < referenceDate)
    .map((b) => ({
      batchId: b.id,
      batchCode: b.batchCode,
      expiryDate: b.expiryDate,
      qtyRemaining: b.qtyRemaining,
    }));

  const usable = nonEmpty
    .filter((b) => b.expiryDate >= referenceDate)
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

  let remainingToPick = qtyToIssue;
  const allocations: FefoAllocationItem[] = [];

  for (const batch of usable) {
    if (remainingToPick <= 0) break;
    const pick = Math.min(batch.qtyRemaining, remainingToPick);
    allocations.push({
      batchId: batch.id,
      batchCode: batch.batchCode,
      expiryDate: batch.expiryDate,
      qtyAllocated: Number(pick.toFixed(3)),
      remainingAfterIssue: Number((batch.qtyRemaining - pick).toFixed(3)),
    });
    remainingToPick = Number((remainingToPick - pick).toFixed(3));
  }

  const allocatedQty = Number((qtyToIssue - remainingToPick).toFixed(3));

  return {
    requestedQty: qtyToIssue,
    allocatedQty,
    shortfallQty: remainingToPick,
    allocations,
    skippedExpiredBatches: expired,
  };
}

/**
 * Quét các lô hàng còn tồn để cảnh báo lô hết hạn hoặc sắp hết hạn trong `warningDays` ngày (mặc định 7 ngày).
 */
export function getExpiringBatchesAlert(
  batches: ProductBatch[],
  referenceDate: string,
  warningDays = 7
): BatchExpiryAlert[] {
  const thresholdDate = addDaysVN(referenceDate, warningDays);
  return batches
    .filter((b) => b.qtyRemaining > 0 && b.expiryDate <= thresholdDate)
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
    .map((b) => {
      const daysLeft = diffDaysVN(referenceDate, b.expiryDate);
      const isExpired = daysLeft < 0;
      return {
        batchId: b.id,
        productId: b.productId,
        batchCode: b.batchCode,
        expiryDate: b.expiryDate,
        daysLeft,
        qtyRemaining: b.qtyRemaining,
        severity: isExpired ? 'expired' : 'expiring_soon',
        message: isExpired
          ? `Lô ${b.batchCode} đã quá hạn ${Math.abs(daysLeft)} ngày (còn ${b.qtyRemaining}), cần hủy và ghi waste_logs.`
          : `Lô ${b.batchCode} sắp hết hạn sau ${daysLeft} ngày (còn ${b.qtyRemaining}), ưu tiên xuất FEFO hoặc chạy khuyến mãi.`,
      };
    });
}

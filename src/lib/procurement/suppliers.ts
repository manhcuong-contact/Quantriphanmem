import type { Supplier, SupplierProduct } from '@/types/domain';

export interface SupplierScoringWeights {
  price: number; // Mặc định 0.50
  leadTime: number; // Mặc định 0.30
  onTime: number; // Mặc định 0.20
}

export const DEFAULT_SUPPLIER_WEIGHTS: SupplierScoringWeights = {
  price: 0.5,
  leadTime: 0.3,
  onTime: 0.2,
};

export interface ScoredSupplierOffer {
  supplierId: string;
  supplierCode: string;
  supplierName: string;
  productId: string;
  unitPriceVnd: number;
  leadTimeDays: number;
  moq: number;
  onTimeRate: number;
  priceScore: number;
  leadTimeScore: number;
  onTimeScore: number;
  totalScore: number;
  rank: number;
}

export interface SupplierEvaluationResult {
  productId: string;
  singleSupplier: boolean;
  selected: ScoredSupplierOffer | null;
  backup: ScoredSupplierOffer | null;
  rankedOffers: ScoredSupplierOffer[];
  weightsUsed: SupplierScoringWeights;
  note: string;
}

/**
 * Chuẩn hóa trọng số sao cho tổng = 1 (nếu người dùng chỉnh trọng số).
 */
export function normalizeSupplierWeights(
  weights: SupplierScoringWeights = DEFAULT_SUPPLIER_WEIGHTS
): SupplierScoringWeights {
  if (weights.price < 0 || weights.leadTime < 0 || weights.onTime < 0) {
    throw new Error('Trọng số chấm điểm nhà cung cấp không được âm.');
  }
  const sum = weights.price + weights.leadTime + weights.onTime;
  if (sum <= 0) {
    throw new Error('Tổng trọng số chấm điểm nhà cung cấp phải lớn hơn 0.');
  }
  return {
    price: weights.price / sum,
    leadTime: weights.leadTime / sum,
    onTime: weights.onTime / sum,
  };
}

/**
 * Điểm nhà cung cấp = 50% giá (giá thấp nhất / giá) + 30% thời gian giao (ngắn nhất / thời gian) + 20% tỷ lệ giao đúng hạn.
 */
export function scoreSuppliersForProduct(
  productId: string,
  supplierProducts: SupplierProduct[],
  suppliers: Supplier[],
  weights: SupplierScoringWeights = DEFAULT_SUPPLIER_WEIGHTS
): SupplierEvaluationResult {
  const w = normalizeSupplierWeights(weights);
  const supplierMap = new Map(suppliers.filter((s) => s.isActive).map((s) => [s.id, s]));

  const offers = supplierProducts.filter(
    (sp) => sp.productId === productId && supplierMap.has(sp.supplierId)
  );

  if (offers.length === 0) {
    return {
      productId,
      singleSupplier: false,
      selected: null,
      backup: null,
      rankedOffers: [],
      weightsUsed: w,
      note: 'Không có nhà cung cấp nào đang hoạt động cho mặt hàng này.',
    };
  }

  const minPrice = Math.min(...offers.map((o) => o.unitPriceVnd));
  const minLeadTime = Math.min(...offers.map((o) => o.leadTimeDays));

  const scored = offers
    .map((offer) => {
      const sup = supplierMap.get(offer.supplierId)!;
      const priceScore = minPrice / offer.unitPriceVnd;
      const leadTimeScore = minLeadTime / offer.leadTimeDays;
      const onTimeScore = sup.onTimeRate;

      const totalScore = Number(
        (w.price * priceScore + w.leadTime * leadTimeScore + w.onTime * onTimeScore).toFixed(4)
      );

      return {
        supplierId: sup.id,
        supplierCode: sup.code,
        supplierName: sup.name,
        productId,
        unitPriceVnd: offer.unitPriceVnd,
        leadTimeDays: offer.leadTimeDays,
        moq: offer.moq,
        onTimeRate: sup.onTimeRate,
        priceScore: Number(priceScore.toFixed(4)),
        leadTimeScore: Number(leadTimeScore.toFixed(4)),
        onTimeScore: Number(onTimeScore.toFixed(4)),
        totalScore,
        rank: 0,
      };
    })
    .sort((a, b) => b.totalScore - a.totalScore || a.unitPriceVnd - b.unitPriceVnd)
    .map((item, idx) => ({ ...item, rank: idx + 1 }));

  const singleSupplier = scored.length === 1;
  const selected = scored[0] ?? null;
  const backup = scored[1] ?? null;

  const note = singleSupplier
    ? `Cảnh báo rủi ro nguồn cung: Chỉ có 1 nhà cung cấp (${selected?.supplierName}), không có phương án dự phòng.`
    : `Đã chọn ${selected?.supplierName} (điểm ${selected?.totalScore}); dự phòng: ${backup?.supplierName} (điểm ${backup?.totalScore}).`;

  return {
    productId,
    singleSupplier,
    selected,
    backup,
    rankedOffers: scored,
    weightsUsed: w,
    note,
  };
}

import { addDaysVN } from '@/lib/timezone';
import type { Product, SalesHistoryRecord, SupplierProduct } from '@/types/domain';

export interface DailyDemandPoint {
  date: string;
  qty: number;
  isWeekend: boolean;
  isRainy: boolean;
  isPromo: boolean;
}

export interface DemandStats {
  historyDays: number;
  dailyMean: number; // d
  dailyStdDev: number; // σ
  insufficientHistory: boolean; // < 14 ngày
}

export interface SeasonalFactors {
  weekendFactor: number;
  rainyFactor: number;
  promoFactor: number;
  notes: string[];
}

export interface ForecastContext {
  isWeekend?: boolean;
  isRainy?: boolean;
  isPromo?: boolean;
  customFactor?: number;
}

export interface ReorderCalculationInput {
  product: Pick<
    Product,
    'id' | 'sku' | 'name' | 'packUnit' | 'packSize' | 'shelfLifeDays' | 'reorderCycleDays'
  >;
  qtyOnHand: number;
  qtyOnOrder: number;
  salesHistory: SalesHistoryRecord[];
  referenceDate: string; // YYYY-MM-DD (Asia/Ho_Chi_Minh)
  leadTimeDays: number; // L
  moq: number;
  unitPriceVnd: number;
  packMultiple?: number; // Bội số đóng gói theo đơn vị nhập (mặc định 1)
  incomingRemainingShelfLifeDays?: number; // Hạn sử dụng còn lại của lô mới (mặc định product.shelfLifeDays)
  context?: ForecastContext;
}

export interface ReorderCalculationResult {
  productId: string;
  sku: string;
  productName: string;
  historyDays: number;
  needsHuman: boolean;
  reason: string;
  shouldOrder: boolean;
  baseDailyMean: number; // d gốc 30 ngày
  adjustedDailyMean: number; // d sau hệ số mùa/KM
  dailyStdDev: number; // σ
  appliedFactor: number;
  seasonalFactors: SeasonalFactors;
  leadTimeDays: number; // L
  reorderCycleDays: number; // R
  safetyStock: number; // SS = 1.65 * σ * √L
  reorderPoint: number; // ROP = d * L + SS
  inventoryPosition: number; // tồn hiện có + hàng đang về
  rawOrderQty: number; // Q thô
  roundedOrderQty: number; // Q sau làm tròn quy cách và MOQ
  finalOrderQty: number; // Q cuối sau kiểm tra hạn sử dụng
  moqApplied: boolean;
  shelfLifeCapped: boolean;
  shelfLifeCapQty: number | null;
  shelfLifeCapReason: string | null;
  belowMoqDueToExpiry: boolean;
  unitPriceVnd: number;
  estimatedTotalVnd: number;
  warnings: string[];
}

const Z_SCORE_95 = 1.65;
const MIN_HISTORY_DAYS = 14;
const STATS_WINDOW_DAYS = 30;
const SEASONAL_WINDOW_DAYS = 90;

/**
 * Gom lịch sử tiêu thụ của 6 cửa hàng thành chuỗi nhu cầu theo từng ngày.
 */
export function aggregateDailyDemand(
  salesHistory: SalesHistoryRecord[],
  productId: string,
  referenceDate: string,
  windowDays: number
): DailyDemandPoint[] {
  const startDate = addDaysVN(referenceDate, -windowDays);
  const byDate = new Map<string, DailyDemandPoint>();

  for (const row of salesHistory) {
    if (row.productId !== productId) continue;
    if (row.saleDate < startDate || row.saleDate >= referenceDate) continue;

    const existing = byDate.get(row.saleDate);
    if (existing) {
      existing.qty += row.qtyConsumed;
      existing.isWeekend = existing.isWeekend || row.isWeekend;
      existing.isRainy = existing.isRainy || row.isRainy;
      existing.isPromo = existing.isPromo || row.isPromo;
    } else {
      byDate.set(row.saleDate, {
        date: row.saleDate,
        qty: row.qtyConsumed,
        isWeekend: row.isWeekend,
        isRainy: row.isRainy,
        isPromo: row.isPromo,
      });
    }
  }

  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Tính nhu cầu trung bình ngày (d) và độ lệch chuẩn (σ) trong 30 ngày gần nhất.
 */
export function calculateDemandStats(dailyPoints: DailyDemandPoint[]): DemandStats {
  const n = dailyPoints.length;
  if (n === 0) {
    return {
      historyDays: 0,
      dailyMean: 0,
      dailyStdDev: 0,
      insufficientHistory: true,
    };
  }

  const sum = dailyPoints.reduce((acc, p) => acc + p.qty, 0);
  const mean = sum / n;
  const variance =
    dailyPoints.reduce((acc, p) => acc + (p.qty - mean) ** 2, 0) / n;

  return {
    historyDays: n,
    dailyMean: Number(mean.toFixed(4)),
    dailyStdDev: Number(Math.sqrt(variance).toFixed(4)),
    insufficientHistory: n < MIN_HISTORY_DAYS,
  };
}

/**
 * Ước lượng hệ số cuối tuần, ngày mưa và khuyến mãi từ dữ liệu 90 ngày.
 * Nếu không đủ dữ liệu cho một yếu tố thì dùng 1.0 và ghi chú rõ.
 */
export function estimateSeasonalFactors(
  salesHistory: SalesHistoryRecord[],
  productId: string,
  referenceDate: string
): SeasonalFactors {
  const points = aggregateDailyDemand(
    salesHistory,
    productId,
    referenceDate,
    SEASONAL_WINDOW_DAYS
  );
  const notes: string[] = [];

  if (points.length < MIN_HISTORY_DAYS) {
    notes.push(
      `Chưa đủ ${MIN_HISTORY_DAYS} ngày dữ liệu (hiện có ${points.length} ngày), dùng hệ số mặc định 1.0.`
    );
    return { weekendFactor: 1.0, rainyFactor: 1.0, promoFactor: 1.0, notes };
  }

  const normalNonPromo = points.filter((p) => !p.isWeekend && !p.isRainy && !p.isPromo);
  const baseline =
    normalNonPromo.length > 0
      ? normalNonPromo.reduce((a, p) => a + p.qty, 0) / normalNonPromo.length
      : 0;

  if (baseline <= 0) {
    notes.push('Không có ngày chuẩn (ngày thường không mưa, không KM), dùng hệ số 1.0.');
    return { weekendFactor: 1.0, rainyFactor: 1.0, promoFactor: 1.0, notes };
  }

  const weekendPoints = points.filter((p) => p.isWeekend && !p.isPromo);
  let weekendFactor = 1.0;
  if (weekendPoints.length >= 2) {
    const avg = weekendPoints.reduce((a, p) => a + p.qty, 0) / weekendPoints.length;
    weekendFactor = Number((avg / baseline).toFixed(3));
  } else {
    notes.push('Không đủ dữ liệu ngày cuối tuần, dùng hệ số cuối tuần = 1.0.');
  }

  const rainyPoints = points.filter((p) => p.isRainy && !p.isWeekend && !p.isPromo);
  let rainyFactor = 1.0;
  if (rainyPoints.length >= 2) {
    const avg = rainyPoints.reduce((a, p) => a + p.qty, 0) / rainyPoints.length;
    rainyFactor = Number((avg / baseline).toFixed(3));
  } else {
    notes.push('Không đủ dữ liệu ngày mưa, dùng hệ số ngày mưa = 1.0.');
  }

  const promoPoints = points.filter((p) => p.isPromo);
  let promoFactor = 1.0;
  if (promoPoints.length >= 2) {
    const avg = promoPoints.reduce((a, p) => a + p.qty, 0) / promoPoints.length;
    promoFactor = Number((avg / baseline).toFixed(3));
  } else {
    notes.push('Không có đợt khuyến mãi trong 90 ngày, dùng hệ số khuyến mãi = 1.0.');
  }

  return { weekendFactor, rainyFactor, promoFactor, notes };
}

/**
 * Làm tròn lên theo quy cách đóng gói (packMultiple) và không thấp hơn MOQ.
 */
export function roundUpToPackAndMoq(
  rawQty: number,
  moq: number,
  packMultiple = 1
): { qty: number; moqApplied: boolean } {
  if (rawQty <= 0) {
    return { qty: 0, moqApplied: false };
  }
  const step = Math.max(1, Math.round(packMultiple));
  const roundedPack = Math.ceil(rawQty / step) * step;
  const roundedMoq = Math.ceil(moq / step) * step;
  if (roundedPack < roundedMoq) {
    return { qty: roundedMoq, moqApplied: true };
  }
  return { qty: roundedPack, moqApplied: false };
}

/**
 * Tính toán điểm đặt hàng (ROP), tồn an toàn (SS), số lượng đặt (Q),
 * làm tròn MOQ và cắt giảm nếu vượt quá lượng tiêu thụ trước khi hết hạn.
 */
export function calculateReorder(input: ReorderCalculationInput): ReorderCalculationResult {
  const {
    product,
    qtyOnHand,
    qtyOnOrder,
    salesHistory,
    referenceDate,
    leadTimeDays,
    moq,
    unitPriceVnd,
    packMultiple = 1,
    incomingRemainingShelfLifeDays = product.shelfLifeDays,
    context = {},
  } = input;

  const daily30 = aggregateDailyDemand(
    salesHistory,
    product.id,
    referenceDate,
    STATS_WINDOW_DAYS
  );
  const stats = calculateDemandStats(daily30);
  const seasonalFactors = estimateSeasonalFactors(
    salesHistory,
    product.id,
    referenceDate
  );

  const inventoryPosition = Number((qtyOnHand + qtyOnOrder).toFixed(3));
  const R = product.reorderCycleDays || 7;
  const L = Math.max(1, leadTimeDays);

  // Quy tắc: Dưới 14 ngày dữ liệu -> không tự tính, chuyển người quyết định
  if (stats.insufficientHistory) {
    return {
      productId: product.id,
      sku: product.sku,
      productName: product.name,
      historyDays: stats.historyDays,
      needsHuman: true,
      reason: `Mặt hàng mới hoặc chỉ có ${stats.historyDays} ngày dữ liệu (< 14 ngày tối thiểu). Không tự tính ROP/Q, chuyển người quyết định.`,
      shouldOrder: false,
      baseDailyMean: stats.dailyMean,
      adjustedDailyMean: stats.dailyMean,
      dailyStdDev: stats.dailyStdDev,
      appliedFactor: 1.0,
      seasonalFactors,
      leadTimeDays: L,
      reorderCycleDays: R,
      safetyStock: 0,
      reorderPoint: 0,
      inventoryPosition,
      rawOrderQty: 0,
      roundedOrderQty: 0,
      finalOrderQty: 0,
      moqApplied: false,
      shelfLifeCapped: false,
      shelfLifeCapQty: null,
      shelfLifeCapReason: null,
      belowMoqDueToExpiry: false,
      unitPriceVnd,
      estimatedTotalVnd: 0,
      warnings: [
        `Thiếu lịch sử bán (${stats.historyDays}/14 ngày). Cần nhân viên mua hàng ước lượng thủ công.`,
      ],
    };
  }

  // Áp dụng hệ số ngữ cảnh nếu có (cuối tuần / mưa / khuyến mãi / hệ số tùy chỉnh)
  let appliedFactor = context.customFactor ?? 1.0;
  if (context.isWeekend) appliedFactor *= seasonalFactors.weekendFactor;
  if (context.isRainy) appliedFactor *= seasonalFactors.rainyFactor;
  if (context.isPromo) appliedFactor *= seasonalFactors.promoFactor;
  appliedFactor = Number(appliedFactor.toFixed(3));

  const adjustedDailyMean = Number((stats.dailyMean * appliedFactor).toFixed(4));
  const safetyStock = Number(
    (Z_SCORE_95 * stats.dailyStdDev * Math.sqrt(L)).toFixed(3)
  );
  const reorderPoint = Number((adjustedDailyMean * L + safetyStock).toFixed(3));
  const shouldOrder = adjustedDailyMean > 0 && inventoryPosition <= reorderPoint;

  if (!shouldOrder) {
    return {
      productId: product.id,
      sku: product.sku,
      productName: product.name,
      historyDays: stats.historyDays,
      needsHuman: false,
      reason: `Tồn khả dụng (${inventoryPosition}) > ROP (${reorderPoint}), chưa cần đặt thêm.`,
      shouldOrder: false,
      baseDailyMean: stats.dailyMean,
      adjustedDailyMean,
      dailyStdDev: stats.dailyStdDev,
      appliedFactor,
      seasonalFactors,
      leadTimeDays: L,
      reorderCycleDays: R,
      safetyStock,
      reorderPoint,
      inventoryPosition,
      rawOrderQty: 0,
      roundedOrderQty: 0,
      finalOrderQty: 0,
      moqApplied: false,
      shelfLifeCapped: false,
      shelfLifeCapQty: null,
      shelfLifeCapReason: null,
      belowMoqDueToExpiry: false,
      unitPriceVnd,
      estimatedTotalVnd: 0,
      warnings: [],
    };
  }

  const rawOrderQty = Math.max(
    0,
    Number((adjustedDailyMean * (L + R) + safetyStock - inventoryPosition).toFixed(3))
  );

  const { qty: roundedOrderQty, moqApplied } = roundUpToPackAndMoq(
    rawOrderQty,
    moq,
    packMultiple
  );

  // Kiểm tra giới hạn hạn sử dụng cho lô nhập mới
  const maxConsumableBeforeExpiry = Math.floor(
    adjustedDailyMean * Math.max(1, incomingRemainingShelfLifeDays)
  );

  let finalOrderQty = roundedOrderQty;
  let shelfLifeCapped = false;
  let shelfLifeCapQty: number | null = null;
  let shelfLifeCapReason: string | null = null;
  let belowMoqDueToExpiry = false;
  const warnings: string[] = [];

  if (roundedOrderQty > maxConsumableBeforeExpiry) {
    shelfLifeCapped = true;
    shelfLifeCapQty = maxConsumableBeforeExpiry;
    finalOrderQty = maxConsumableBeforeExpiry;
    shelfLifeCapReason = `Cắt từ ${roundedOrderQty} xuống ${finalOrderQty} ${product.packUnit} vì lô mới chỉ còn hạn ${incomingRemainingShelfLifeDays} ngày (dự kiến dùng tối đa ${maxConsumableBeforeExpiry} ${product.packUnit} trước khi hết hạn).`;
    warnings.push(shelfLifeCapReason);

    if (finalOrderQty < moq) {
      belowMoqDueToExpiry = true;
      warnings.push(
        `Số lượng an toàn theo HSD (${finalOrderQty}) thấp hơn MOQ của NCC (${moq}). Cần người xử lý hoặc đổi NCC có MOQ thấp hơn.`
      );
    }
  }

  if (appliedFactor > 1.25) {
    warnings.push(
      `Nhu cầu dự báo tăng cao (hệ số x${appliedFactor}) so với bình quân 30 ngày.`
    );
  }

  return {
    productId: product.id,
    sku: product.sku,
    productName: product.name,
    historyDays: stats.historyDays,
    needsHuman: belowMoqDueToExpiry,
    reason: shouldOrder
      ? `Tồn + đang về (${inventoryPosition}) ≤ ROP (${reorderPoint}). Đề xuất đặt ${finalOrderQty} ${product.packUnit}.`
      : 'Đủ tồn kho',
    shouldOrder: true,
    baseDailyMean: stats.dailyMean,
    adjustedDailyMean,
    dailyStdDev: stats.dailyStdDev,
    appliedFactor,
    seasonalFactors,
    leadTimeDays: L,
    reorderCycleDays: R,
    safetyStock,
    reorderPoint,
    inventoryPosition,
    rawOrderQty,
    roundedOrderQty,
    finalOrderQty,
    moqApplied,
    shelfLifeCapped,
    shelfLifeCapQty,
    shelfLifeCapReason,
    belowMoqDueToExpiry,
    unitPriceVnd,
    estimatedTotalVnd: Math.round(finalOrderQty) * Math.round(unitPriceVnd),
    warnings,
  };
}

/**
 * Sau khi Sourcing chọn nhà cung cấp mới (L mới, MOQ mới, đơn giá mới),
 * bắt buộc tính lại SS, ROP, Q và kiểm tra hạn sử dụng theo L mới.
 */
export function recalculateForSupplier(
  baseInput: Omit<ReorderCalculationInput, 'leadTimeDays' | 'moq' | 'unitPriceVnd'>,
  supplierProduct: Pick<SupplierProduct, 'leadTimeDays' | 'moq' | 'unitPriceVnd'>
): ReorderCalculationResult {
  return calculateReorder({
    ...baseInput,
    leadTimeDays: supplierProduct.leadTimeDays,
    moq: supplierProduct.moq,
    unitPriceVnd: supplierProduct.unitPriceVnd,
  });
}

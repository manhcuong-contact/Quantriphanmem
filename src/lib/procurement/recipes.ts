import type { Product, RecipeItem, SupplierProduct } from '@/types/domain';

export interface CupForecastInput {
  drinkSku: string;
  projectedCups: number;
}

export interface IngredientDemandFromCups {
  productId: string;
  sku: string;
  productName: string;
  totalUnitQty: number;
  unit: string;
  packUnit: string;
  packSize: number;
  packsNeededExact: number;
  packsNeededRounded: number;
}

export interface DrinkCostBreakdown {
  drinkSku: string;
  drinkName: string;
  sellingPriceVnd: number;
  ingredientCostVnd: number;
  grossMarginVnd: number;
  grossMarginPct: number;
}

/**
 * Quy đổi số ly bán dự kiến sang nhu cầu nguyên liệu theo công thức `recipes`,
 * trình bày kết quả theo đơn vị nhập hàng (`packUnit`).
 */
export function convertCupsToIngredientDemand(
  cupForecasts: CupForecastInput[],
  recipes: RecipeItem[],
  products: Product[]
): IngredientDemandFromCups[] {
  const productMap = new Map(products.map((p) => [p.id, p]));
  const totalsByProduct = new Map<string, number>();

  for (const forecast of cupForecasts) {
    if (forecast.projectedCups <= 0) continue;
    const drinkLines = recipes.filter((r) => r.drinkSku === forecast.drinkSku);
    for (const line of drinkLines) {
      const addedQty = forecast.projectedCups * line.qtyPerCup;
      totalsByProduct.set(
        line.productId,
        (totalsByProduct.get(line.productId) ?? 0) + addedQty
      );
    }
  }

  const result: IngredientDemandFromCups[] = [];
  for (const [productId, totalUnitQty] of totalsByProduct.entries()) {
    const product = productMap.get(productId);
    if (!product) continue;
    const packsNeededExact = Number((totalUnitQty / product.packSize).toFixed(3));
    result.push({
      productId,
      sku: product.sku,
      productName: product.name,
      totalUnitQty: Number(totalUnitQty.toFixed(2)),
      unit: product.unit,
      packUnit: product.packUnit,
      packSize: product.packSize,
      packsNeededExact,
      packsNeededRounded: Math.ceil(packsNeededExact),
    });
  }

  return result.sort((a, b) => a.sku.localeCompare(b.sku));
}

/**
 * Tính giá vốn nguyên liệu mỗi ly dựa trên công thức pha chế và đơn giá ưu tiên từ NCC.
 */
export function calculateDrinkIngredientCost(
  recipes: RecipeItem[],
  products: Product[],
  supplierProducts: SupplierProduct[]
): DrinkCostBreakdown[] {
  const productMap = new Map(products.map((p) => [p.id, p]));
  const pricePerUnitMap = new Map<string, number>();

  for (const p of products) {
    const offers = supplierProducts.filter((sp) => sp.productId === p.id);
    if (offers.length === 0) continue;
    const preferred = offers.find((o) => o.isPreferred) ?? offers[0];
    pricePerUnitMap.set(p.id, preferred.unitPriceVnd / p.packSize);
  }

  const grouped = new Map<string, RecipeItem[]>();
  for (const r of recipes) {
    const list = grouped.get(r.drinkSku) ?? [];
    list.push(r);
    grouped.set(r.drinkSku, list);
  }

  const breakdowns: DrinkCostBreakdown[] = [];
  for (const [drinkSku, lines] of grouped.entries()) {
    const first = lines[0];
    let totalCost = 0;
    for (const line of lines) {
      const product = productMap.get(line.productId);
      if (!product) continue;
      const unitCost = pricePerUnitMap.get(line.productId) ?? 0;
      totalCost += line.qtyPerCup * unitCost;
    }
    const ingredientCostVnd = Math.round(totalCost);
    const grossMarginVnd = first.sellingPriceVnd - ingredientCostVnd;
    const grossMarginPct = Number(
      ((grossMarginVnd / first.sellingPriceVnd) * 100).toFixed(1)
    );

    breakdowns.push({
      drinkSku,
      drinkName: first.drinkName,
      sellingPriceVnd: first.sellingPriceVnd,
      ingredientCostVnd,
      grossMarginVnd,
      grossMarginPct,
    });
  }

  return breakdowns;
}

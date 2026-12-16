import type { SeedDataset } from '@/data/seed';
import type { OrchestratorScenario } from './orchestrator';

export interface ProcurementRequestIntent {
  scenario: OrchestratorScenario;
  departmentCode: 'DEPT-OPS' | 'DEPT-MKT';
  requestedSkus: string[];
}

const DISTINCTIVE_SINGLE_TERMS = new Set(['matcha', 'syrup', 'arabica', 'robusta']);

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

export function resolveProcurementRequest(
  request: string,
  seed: SeedDataset
): ProcurementRequestIntent {
  const normalizedRequest = normalizeText(request);
  const requestedSkus = seed.products
    .filter((product) => {
      const sku = normalizeText(product.sku);
      const name = normalizeText(product.name);
      const nameTerms = name.split(/[^a-z0-9]+/).filter(Boolean);
      const searchablePhrases = nameTerms.flatMap((_, index) =>
        [2, 3].map((length) => nameTerms.slice(index, index + length).join(' '))
      );
      return (
        normalizedRequest.includes(sku) ||
        searchablePhrases.some(
          (phrase) =>
            phrase.includes(' ') &&
            phrase.length >= 5 &&
            normalizedRequest.includes(phrase)
        ) ||
        nameTerms.some(
          (term) =>
            DISTINCTIVE_SINGLE_TERMS.has(term) && normalizedRequest.includes(term)
        )
      );
    })
    .map((product) => product.sku);

  let scenario: OrchestratorScenario = 'all_needed';
  if (/vuot ngan sach|qua ngan sach|ngan sach thap/.test(normalizedRequest)) {
    scenario = 'scenario_2_over_budget';
  } else if (/ncc duy nhat|nha cung cap duy nhat|matcha/.test(normalizedRequest)) {
    scenario = 'scenario_3_single_supplier';
  } else if (/san pham moi|duoi 14 ngay|syrup tet/.test(normalizedRequest)) {
    scenario = 'scenario_4_new_product';
  } else if (/noel|giang sinh|khuyen mai|dot bien/.test(normalizedRequest)) {
    scenario = 'scenario_5_noel_spike';
  }

  return {
    scenario,
    departmentCode: /marketing|tiep thi|phong marketing/.test(normalizedRequest)
      ? 'DEPT-MKT'
      : 'DEPT-OPS',
    requestedSkus,
  };
}

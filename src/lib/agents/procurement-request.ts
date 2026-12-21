import type { SeedDataset } from '@/data/seed';
import type { OrchestratorScenario } from './orchestrator';

export interface ProcurementRequestIntent {
  scenario: OrchestratorScenario;
  departmentCode: 'DEPT-OPS' | 'DEPT-MKT';
  departmentExplicit?: boolean;
  requestedSkus: string[];
  recognized: boolean;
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
  const genericInventoryRequest =
    /kiem tra (?:tinh hinh )?(?:ton kho|hang ton)|kiem ke (?:ton kho|hang ton)|de xuat nhap hang dinh ky|kiem tra nhu cau nhap hang/.test(
      normalizedRequest
    );
  const procurementAction =
    /nhap hang|de xuat|dat hang|mua\b|thu mua|ton kho|kiem ke|reorder|stock|tim nguon|nguon cung/.test(
      normalizedRequest
    );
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

  const marketingDepartmentExplicit = /marketing|tiep thi|phong marketing/.test(
    normalizedRequest
  );
  const operationsDepartmentExplicit =
    /van hanh|phong ops|bo phan ops|operations/.test(normalizedRequest);
  const departmentExplicit = marketingDepartmentExplicit || operationsDepartmentExplicit;

  return {
    scenario,
    departmentCode: marketingDepartmentExplicit ? 'DEPT-MKT' : 'DEPT-OPS',
    departmentExplicit,
    requestedSkus,
    recognized: genericInventoryRequest || (requestedSkus.length > 0 && procurementAction),
  };
}

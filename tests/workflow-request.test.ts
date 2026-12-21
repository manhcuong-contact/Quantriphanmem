import { describe, expect, it } from 'vitest';
import { buildSeedDataset } from '@/data/seed';
import { resolveProcurementRequest } from '@/lib/agents/procurement-request';

describe('Yêu cầu tự nhiên cho quy trình thu mua', () => {
  const seed = buildSeedDataset(new Date('2026-12-15T03:00:00Z'));

  it('nhận diện SKU theo tên tiếng Việt có dấu và cho phép nhiều mặt hàng', () => {
    const intent = resolveProcurementRequest(
      'Kiểm tra tồn kho, đề xuất nhập đường cát trắng và ly giấy',
      seed
    );

    expect(new Set(intent.requestedSkus)).toEqual(new Set(['SG-WHT-14', 'PK-CUP-15']));
    expect(intent.scenario).toBe('all_needed');
    expect(intent.recognized).toBe(true);
  });

  it('nhận diện tình huống ngoại lệ và phòng ban từ mô tả tự nhiên', () => {
    const intent = resolveProcurementRequest(
      'Đánh giá nguồn cung Matcha cho phòng marketing',
      seed
    );

    expect(intent.scenario).toBe('scenario_3_single_supplier');
    expect(intent.requestedSkus).toContain('PW-MAT-09');
    expect(intent.departmentCode).toBe('DEPT-MKT');
    expect(intent.departmentExplicit).toBe(true);
    expect(intent.recognized).toBe(true);
  });

  it('does not silently turn unrelated requests into the default inventory run', () => {
    const intent = resolveProcurementRequest('Viết giúp tôi kế hoạch tuyển dụng nhân viên.', seed);
    const productQuestion = resolveProcurementRequest('Cho tôi biết Matcha có vị gì.', seed);

    expect(intent.recognized).toBe(false);
    expect(intent.requestedSkus).toEqual([]);
    expect(productQuestion.recognized).toBe(false);
  });

  it('recognizes explicit general stock checks without requiring a product name', () => {
    const intent = resolveProcurementRequest(
      'Kiểm tra tồn kho và đề xuất nhập hàng định kỳ.',
      seed
    );

    expect(intent.recognized).toBe(true);
  });

  it('recognizes an explicit operations department for mismatch validation', () => {
    const intent = resolveProcurementRequest('Mua Matcha cho phòng vận hành', seed);

    expect(intent.departmentCode).toBe('DEPT-OPS');
    expect(intent.departmentExplicit).toBe(true);
    expect(intent.requestedSkus).toContain('PW-MAT-09');
  });
});

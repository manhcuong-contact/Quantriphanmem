import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('requires a session to start an agent workflow', async ({ request }) => {
  const response = await request.post('/api/workflow/autopilot', {
    data: {
      action: 'start',
      request: 'Kiểm tra tồn kho',
      requestId: randomUUID(),
    },
  });

  expect(response.status()).toBe(401);
});

test('runs a sample request and lets the AI director approve and complete the PO', async ({ page }) => {
  await page.goto('/login?next=/office');
  await page.getByRole('button', { name: 'Vào MC Operations' }).click();

  await expect(page).toHaveURL(/\/office$/);
  await expect(page.getByText('Demo 0đ · chưa cấu hình GEMINI_API_KEY')).toBeVisible();

  const requestField = page.getByLabel('Yêu cầu công việc cho các AI Agent');
  await requestField.fill('Kiểm tra tồn kho kho và đề xuất nhập hàng định kỳ.');
  await page.getByRole('button', { name: '▶ Chạy yêu cầu' }).click();

  await expect(page.getByText(/Hoàn tất PO-[^:]+:/)).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText(/Không gọi Gemini \(chạy Demo\)/)).toBeVisible();
  await expect(page.getByText('Lan Anh (AI Giám đốc)', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Duyệt & cho Agent tiếp tục/ })).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: /Hoa Kiểm soát ngân sách ✓ Hoàn tất/ })
  ).toBeVisible();

  await page.goto('/audit');
  await expect(
    page.getByRole('heading', { name: 'Nhật ký Kiểm toán (Append-only Audit Logs)' })
  ).toBeVisible();

  await page.goto('/budgets');
  await expect(page.getByRole('spinbutton', { name: /Điều chỉnh phân bổ/ }).first()).toBeVisible();

  await page.goto('/approvals');
  await expect(page.getByText('Bạn đang đăng nhập với quyền không phải Giám đốc')).toBeVisible();
  const approvalButtons = page.getByRole('button', { name: 'Duyệt đơn' });
  if ((await approvalButtons.count()) > 0) {
    await expect(approvalButtons.first()).toBeDisabled();
  }
});

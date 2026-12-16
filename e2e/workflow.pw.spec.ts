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

test('runs a sample request, pauses for approval, then completes the PO', async ({ page }) => {
  await page.goto('/login?next=/office');
  await page.getByRole('button', { name: 'Vào văn phòng MC Coffe' }).click();

  await expect(page).toHaveURL(/\/office$/);
  await expect(page.getByText('Demo 0đ · chưa cấu hình GEMINI_API_KEY')).toBeVisible();

  const requestField = page.getByLabel('Yêu cầu công việc cho các AI Agent');
  await page.getByRole('button', { name: 'Đường trắng + ly giấy' }).click();
  await expect(requestField).toHaveValue(
    'Đề xuất nhập thêm đường cát trắng và ly giấy cho tháng này.'
  );
  await page.getByRole('button', { name: '▶ Chạy yêu cầu' }).click();

  await expect(page.getByText(/đã sẵn sàng\. Bạn duyệt bước cuối/)).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText(/Chưa gửi đơn cho nhà cung cấp/)).toBeVisible();
  await page.getByRole('button', { name: 'Duyệt & cho Agent tiếp tục' }).click();

  await expect(page.getByText(/Hoàn tất PO-[^:]+: các Agent đã nhận hàng/)).toBeVisible({
    timeout: 30_000,
  });
  await expect(
    page.getByRole('button', { name: /Hoa Kiểm soát ngân sách ✓ Hoàn tất/ })
  ).toBeVisible();
});

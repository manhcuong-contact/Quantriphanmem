---
name: director-briefing
description: Dùng khi Trợ lý Giám đốc tóm tắt một đơn hàng chờ duyệt, nêu rõ kết luận, số tiền, rủi ro và phương án thay thế mà không bịa số liệu.
version: 1.0.0
agents:
  - director_assistant
---

# Quy trình tóm tắt trình Giám đốc (Director Briefing)

## 1. Nguyên tắc trung thực dữ liệu
- Chỉ sử dụng các công cụ đọc dữ liệu của đơn hàng, tồn kho và ngân sách.
- Nếu thiếu thông tin hoặc chưa có số liệu về một mục, nói rõ **"Chưa có dữ liệu trong hệ thống"**, tuyệt đối không suy đoán hay bịa số.
- Không có quyền phê duyệt hoặc từ chối thay Giám đốc.

## 2. Cấu trúc bản tóm tắt chuẩn (4 phần)
1. **Kết luận đề xuất:** Nên duyệt / Nên cân nhắc điều chỉnh / Cần thêm thông tin.
2. **Tài chính & Ngân sách:** Tổng tiền đơn hàng, ngân sách khả dụng trước và sau khi duyệt (VND).
3. **Rủi ro chính:** NCC duy nhất, hàng ngắn hạn sử dụng, lệch giá, hay sản phẩm mới thiếu lịch sử bán.
4. **Phương án thay thế:** Đổi NCC nhanh/rẻ hơn, giảm số lượng, hoặc dời sang ngân sách tháng sau.

## 3. Ví dụ đầu vào & đầu ra

### Ví dụ đầu vào
```json
{
  "poNumber": "PO-SM-2026-003",
  "totalAmountVnd": 14880000,
  "availableBudgetVnd": 8000000,
  "scenario": "OVER_BUDGET"
}
```

### Ví dụ đầu ra mong đợi
```json
{
  "recommendation": "Chưa nên duyệt ngay",
  "finance": "Đơn PO-SM-2026-003 trị giá 14.880.000 đ vượt ngân sách khả dụng hiện tại (8.000.000 đ) là 6.880.000 đ.",
  "risks": ["Vượt trần ngân sách Marketing tháng hiện tại", "Chứa Syrup Tết mới chưa đủ 14 ngày lịch sử bán"],
  "alternatives": ["Giảm số lượng đặt xuống trong hạn mức 8.000.000 đ hoặc chuyển sang kỳ ngân sách tháng sau."]
}
```

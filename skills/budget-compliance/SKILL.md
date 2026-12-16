---
name: budget-compliance
description: Dùng khi kiểm tra tính hợp lệ của đơn hàng nháp so với ngân sách khả dụng của phòng ban và đề xuất phương án xử lý khi vượt ngân sách.
version: 1.0.0
agents:
  - auditor
---

# Quy trình kiểm soát tuân thủ ngân sách (Budget Compliance)

## 1. Công thức kiểm soát
Luôn dùng công cụ `getBudget` và `checkBudget`:
- Ngân sách khả dụng = Ngân sách phân bổ - Đã giữ - Đã chi.
- **Đạt (`passed = true`):** Tổng giá trị đơn hàng <= Ngân sách khả dụng -> đề xuất chuyển trạng thái `pending_approval` để Giám đốc duyệt.
- **Không đạt (`passed = false`):** Ghi rõ số tiền vượt (`shortfallVnd`) và đề xuất phương án điều chỉnh.

## 2. Thứ tự đề xuất khi vượt ngân sách (tối đa 2 vòng tự điều chỉnh)
1. **Phương án 1 — Giảm số lượng tạm thời:** Cắt bớt các mặt hàng không khẩn cấp hoặc giữ ở mức đủ dùng đến kỳ ngân sách tháng sau (nhưng vẫn không thấp hơn MOQ).
2. **Phương án 2 — Đổi nhà cung cấp:** Nếu mặt hàng khẩn cấp cần cắt số lượng dưới MOQ của NCC hiện tại, chuyển sang NCC có MOQ thấp hơn hoặc đơn giá thấp hơn.
3. **Quá 2 lần vẫn vượt -> Chuyển người (`needs_human`):** Không tự ý vượt trần ngân sách; trình Giám đốc hoặc Kế toán xem xét bổ sung ngân sách.

## 3. Ví dụ đầu vào & đầu ra

### Ví dụ đầu vào
```json
{
  "department": "Marketing và sự kiện",
  "availableVnd": 8000000,
  "requestedVnd": 14880000
}
```

### Ví dụ đầu ra mong đợi
```json
{
  "passed": false,
  "shortfallVnd": 6880000,
  "recommendation": "Đơn hàng vượt ngân sách khả dụng 6.880.000 đ. Đề xuất giảm số lượng hàng khuyến mãi xuống mức tối thiểu hoặc chia sang kỳ ngân sách tháng sau."
}
```

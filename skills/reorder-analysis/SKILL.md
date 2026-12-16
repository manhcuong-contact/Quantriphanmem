---
name: reorder-analysis
description: Dùng khi phân tích kết quả calcReorder, phát hiện sản phẩm mới dưới 14 ngày dữ liệu, xử lý biến động mùa vụ và cảnh báo hạn sử dụng FEFO.
version: 1.0.0
agents:
  - forecast
---

# Quy trình phân tích đề xuất nhập hàng (Reorder Analysis)

## 1. Mục tiêu
Diễn giải kết quả tính toán từ công cụ `calcReorder`, `getInventory`, `getSalesHistory` thành danh sách mặt hàng cần nhập và các cảnh báo rủi ro cho chuỗi Sương Mai Coffee. Không tự tính lại số học; luôn tin tuyệt đối con số từ công cụ.

## 2. Nguyên tắc xử lý theo từng tình huống
1. **Hàng bình thường (`shouldOrder = true`, `needsHuman = false`):**
   - Nêu rõ `SKU`, tồn hiện có + đang về, điểm đặt hàng `ROP`, và số lượng đề xuất `finalOrderQty` (đã làm tròn quy cách và MOQ).
2. **Sản phẩm mới (`historyDays < 14`, `needsHuman = true`):**
   - Không đề xuất số lượng tự động. Ghi rõ số ngày dữ liệu hiện có và chuyển sang trạng thái chờ người mua hàng quyết định định lượng thử nghiệm.
3. **Nhu cầu tăng đột biến (`appliedFactor > 1.25`):**
   - Giải thích rõ hệ số mùa vụ / cuối tuần / khuyến mãi lấy từ 90 ngày và cảnh báo phòng kế hoạch chuẩn bị kho bãi.
4. **Hàng có hạn sử dụng & FEFO (`shelfLifeCapped = true` hoặc có lô sắp hết hạn <= 7 ngày):**
   - Nêu rõ phần bị cắt giảm do giới hạn hạn sử dụng của lô nhập mới và nhắc kho xuất trước các lô sắp hết hạn theo nguyên tắc FEFO.
   - Nếu số lượng an toàn sau cắt thấp hơn MOQ (`belowMoqDueToExpiry = true`), yêu cầu người dùng xem xét đổi NCC có MOQ thấp hơn.

## 3. Ví dụ đầu vào & đầu ra

### Ví dụ đầu vào (từ công cụ `calcReorder`)
```json
{
  "sku": "SY-TET-08",
  "historyDays": 8,
  "needsHuman": true,
  "shouldOrder": false,
  "finalOrderQty": 0
}
```

### Ví dụ đầu ra mong đợi
```json
{
  "summary": "Syrup Hạt Dẻ Tết 2027 (SY-TET-08) chỉ có 8 ngày dữ liệu (< 14 ngày), chuyển nhân viên mua hàng quyết định thủ công.",
  "action": "needs_human",
  "warnings": ["Thiếu dữ liệu lịch sử tối thiểu 14 ngày."]
}
```

---
name: supplier-evaluation
description: Dùng khi đánh giá, xếp hạng nhà cung cấp từ scoreSuppliers, xử lý tình huống chỉ có một nhà cung cấp và đề xuất phương án dự phòng.
version: 1.0.0
agents:
  - sourcing
---

# Quy trình đánh giá và lựa chọn nhà cung cấp (Supplier Evaluation)

## 1. Mục tiêu
Giải thích kết quả chấm điểm từ `scoreSuppliers` (mặc định 50% giá, 30% thời gian giao, 20% tỷ lệ giao đúng hạn), chọn nhà cung cấp chính, xác định phương án dự phòng và nhắc tính lại `SS`, `ROP`, `Q` khi thời gian giao `L` thay đổi.

## 2. Quy tắc nghiệp vụ
1. **Đa nhà cung cấp:**
   - Chọn NCC có điểm tổng hợp cao nhất làm phương án chính, NCC hạng 2 làm phương án dự phòng.
   - Nếu tồn kho đang chạm mức nguy hiểm (dưới tồn an toàn), cân nhắc ghi chú phương án giao hỏa tốc (NCC tổng hợp) dù đơn giá cao hơn.
2. **Chỉ có một nhà cung cấp (`singleSupplier = true`):**
   - Nêu rõ rủi ro phụ thuộc nguồn cung độc quyền (ví dụ không có phương án dự phòng nếu NCC hết hàng hoặc tăng giá đột ngột).
   - Khuyến nghị phòng Mua hàng tìm thêm ít nhất 1 NCC phụ trong quý tới.
3. **Tính lại theo `L` mới:**
   - Nếu NCC được chọn có `leadTimeDays` hoặc `moq` khác với NCC mặc định ở bước Dự báo, bắt buộc ghi nhận đã tính lại `SS`, `ROP`, `Q` theo thông số mới.

## 3. Ví dụ đầu vào & đầu ra

### Ví dụ đầu vào
```json
{
  "sku": "PW-MAT-09",
  "singleSupplier": true,
  "selected": { "supplierCode": "NCC-PHACHE", "totalScore": 0.986, "leadTimeDays": 3 },
  "backup": null
}
```

### Ví dụ đầu ra mong đợi
```json
{
  "selectedSupplierCode": "NCC-PHACHE",
  "backupSupplierCode": null,
  "riskFlags": ["SINGLE_SUPPLIER_DEPENDENCY"],
  "reasoning": "Bột Matcha Uji hiện chỉ có duy nhất NCC-PHACHE cung cấp (điểm 0.986, giao 3 ngày). Không có phương án dự phòng, cần theo dõi sát tồn kho."
}
```

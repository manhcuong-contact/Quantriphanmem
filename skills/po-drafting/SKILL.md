---
name: po-drafting
description: Dùng khi lập đơn đặt hàng nháp (Draft PO) từ kết quả dự báo và nhà cung cấp đã chọn, đảm bảo đủ điều khoản thanh toán, giao nhận và trường bắt buộc.
version: 1.0.0
agents:
  - po_negotiation
---

# Quy trình lập Đơn đặt hàng nháp (PO Drafting)

## 1. Các trường bắt buộc của Draft PO
- Mã phòng ban chịu ngân sách (`departmentId`) và tháng ngân sách (`budgetMonth`).
- Mã nhà cung cấp (`supplierId`) và ngày giao dự kiến (`expectedDeliveryDate` = hôm nay + `leadTimeDays`).
- Danh sách `items`: `productId`, `qtyOrdered` (đã làm tròn quy cách/MOQ/HSD), `unitPriceVnd` (số nguyên VND), `lineTotalVnd`.
- Điều khoản giao nhận & thanh toán chuẩn Sương Mai Coffee.

## 2. Điều khoản chuẩn theo nhóm hàng
- **Hàng lạnh / đông lạnh:** Giao xe chuyên dụng đúng dải nhiệt (`2-4°C` hoặc `-18°C`), kiểm tra cảm quan và hạn sử dụng tại cửa kho trung tâm.
- **Hàng khô / bao bì:** Đóng kiện nguyên vẹn, không ẩm mốc, đúng quy cách tem nhãn.
- **Thanh toán:** Chuyển khoản sau khi đối chiếu 3 bên (PO ↔ Phiếu nhập kho ↔ Hóa đơn tài chính).

## 3. Ví dụ đầu vào & đầu ra

### Ví dụ đầu vào
```json
{
  "supplierCode": "NCC-BAOBI",
  "leadTimeDays": 4,
  "items": [{ "sku": "PK-CUP-15", "qtyOrdered": 20, "unitPriceVnd": 450000 }]
}
```

### Ví dụ đầu ra mong đợi
```json
{
  "status": "draft",
  "paymentTerms": "Chuyển khoản trong 15 ngày sau đối chiếu 3 bên",
  "deliveryTerms": "Giao tại Kho Trung Tâm Sương Mai TP.HCM, nguyên đai nguyên kiện",
  "totalAmountVnd": 9000000
}
```

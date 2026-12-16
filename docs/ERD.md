# Sơ đồ Thực thể Kết hợp (ERD) — MC Coffe

Hệ thống sử dụng một nguồn dữ liệu chung (Single Source of Truth) trên PostgreSQL/Supabase, kết nối xuyên suốt 3 phân hệ: **Kho trung tâm**, **Thu mua (AI Agent)** và **Kế toán & Kiểm soát ngân sách**.

## 1. Sơ đồ ERD (Mermaid)

```mermaid
erDiagram
    departments ||--o{ users : "gồm"
    departments ||--o{ products : "phụ trách"
    departments ||--o{ budgets : "được cấp"
    departments ||--o{ purchase_orders : "chi ngân sách"

    users ||--o{ purchase_orders : "tạo / duyệt"
    users ||--o{ approvals : "thực hiện"
    users ||--o{ stock_movements : "ghi nhận"
    users ||--o{ goods_receipts : "nhận hàng"
    users ||--o{ invoices : "nhập hóa đơn"
    users ||--o{ payments : "thanh toán"
    users ||--o{ audit_logs : "truy vết"

    stores ||--o{ sales_history : "tiêu thụ"
    stores ||--o{ stock_movements : "xuất đến"

    suppliers ||--o{ supplier_products : "cung cấp"
    suppliers ||--o{ purchase_orders : "nhận đơn"
    suppliers ||--o{ invoices : "phát hành"

    products ||--o{ supplier_products : "có báo giá"
    products ||--|| inventory : "tồn kho trung tâm"
    products ||--o{ product_batches : "chia lô HSD"
    products ||--o{ stock_movements : "biến động"
    products ||--o{ waste_logs : "hao hụt"
    products ||--o{ recipes : "định lượng ly"
    products ||--o{ sales_history : "lịch sử dùng"
    products ||--o{ po_items : "chi tiết đặt"

    product_batches ||--o{ stock_movements : "FEFO"
    product_batches ||--o{ waste_logs : "hết hạn/hủy"

    purchase_orders ||--o{ po_items : "gồm dòng hàng"
    purchase_orders ||--o{ approvals : "lịch sử duyệt"
    purchase_orders ||--o{ goods_receipts : "phiếu nhập"
    purchase_orders ||--o{ invoices : "hóa đơn NCC"
    purchase_orders ||--o{ payments : "thanh toán"
    purchase_orders ||--o{ agent_runs : "vết AI xử lý"

    goods_receipts ||--o{ goods_receipt_items : "chi tiết nhập"
    invoices ||--o{ invoice_items : "chi tiết hóa đơn"
    invoices ||--o{ payments : "được trả"
```

## 2. Danh sách bảng và ràng buộc nghiệp vụ cốt lõi

| Nhóm | Bảng | Vai trò chính |
|---|---|---|
| **Tổ chức & RBAC** | `departments`, `users`, `stores` | 2 phòng ban (`Vận hành cửa hàng`, `Marketing và sự kiện`), 5 vai trò (`warehouse`, `buyer`, `accountant`, `director`, `admin`), 6 cửa hàng TP.HCM. |
| **Danh mục & Công thức** | `products`, `recipes`, `suppliers`, `supplier_products` | 20 mặt hàng, công thức quy đổi ly → nguyên liệu, 6 NCC với giá/MOQ/quy cách/lead time riêng. |
| **Kho & FEFO** | `inventory`, `product_batches`, `stock_movements`, `waste_logs` | Tồn kho trung tâm **chỉ** thay đổi qua trigger từ `stock_movements`; quản lý lô hạn sử dụng và xuất kho FEFO. |
| **Nhu cầu 90 ngày** | `sales_history` | Lịch sử tiêu thụ 90 ngày theo 6 cửa hàng (cuối tuần, ngày mưa, khuyến mãi). |
| **Ngân sách & Mua hàng** | `budgets`, `purchase_orders`, `po_items`, `approvals` | Ngân sách khả dụng = `allocated_vnd - reserved_vnd - spent_vnd`; khóa transaction khi duyệt, cấm tự duyệt đơn mình tạo. |
| **Nhận hàng & Kế toán** | `goods_receipts`, `goods_receipt_items`, `invoices`, `invoice_items`, `payments` | Đối chiếu 3 bên (PO ↔ Phiếu nhập ↔ Hóa đơn) trước khi thanh toán. |
| **AI & Kiểm toán** | `agent_runs`, `audit_logs` | Lưu vết chạy từng bước AI, tên & phiên bản skill đã nạp; `audit_logs` chỉ thêm (append-only), cấm sửa/xóa ở mức DB. |

## 3. Quy tắc dữ liệu bắt buộc
1. **Tiền tệ:** Mọi cột tiền (`*_vnd`) dùng kiểu `BIGINT` (số nguyên VND, không dùng số thực).
2. **Múi giờ:** Chuẩn `Asia/Ho_Chi_Minh`.
3. **Bất biến tồn kho:** Không cho phép cập nhật trực tiếp `inventory.qty_on_hand` từ API; mọi biến động đi qua `stock_movements`.
4. **Bất biến nhật ký:** Trigger DB chặn mọi lệnh `UPDATE` và `DELETE` trên `audit_logs`.
5. **Tách biệt nhiệm vụ (SoD):** Trigger và RPC chặn `approver_id = purchase_orders.created_by`.
6. **Bảo mật RLS:** Bật Row Level Security trên toàn bộ các bảng.

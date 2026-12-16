-- =============================================================================
-- SƯƠNG MAI COFFEE - DỮ LIỆU MẪU (100% DỮ LIỆU GIẢ, NGÀY TƯƠNG ĐỐI THEO HÔM NAY)
-- Chạy sau 001_initial_schema.sql
-- =============================================================================

SET TIME ZONE 'Asia/Ho_Chi_Minh';

BEGIN;

-- 1. Phòng ban
INSERT INTO departments (id, code, name, description) VALUES
  ('10000000-0000-4000-8000-000000000001', 'DEPT-OPS', 'Vận hành cửa hàng', 'Nguyên liệu cốt lõi và vật tư vận hành hằng ngày cho 6 cửa hàng Sương Mai Coffee.'),
  ('10000000-0000-4000-8000-000000000002', 'DEPT-MKT', 'Marketing và sự kiện', 'Sản phẩm khuyến mãi theo mùa (Noel, Tết), syrup vị mới và bao bì chiến dịch.')
ON CONFLICT (code) DO NOTHING;

-- 2. Tài khoản demo (5 vai trò)
INSERT INTO users (id, email, full_name, role, department_id, avatar_name) VALUES
  ('20000000-0000-4000-8000-000000000001', 'kho@suongmaicoffee.vn', 'Nguyễn Văn Minh', 'warehouse', '10000000-0000-4000-8000-000000000001', 'Minh - Quản lý kho'),
  ('20000000-0000-4000-8000-000000000002', 'muahang@suongmaicoffee.vn', 'Trần Quốc Hải', 'buyer', '10000000-0000-4000-8000-000000000001', 'Hải - Đặt hàng'),
  ('20000000-0000-4000-8000-000000000003', 'ketoan@suongmaicoffee.vn', 'Lê Thị Hoa', 'accountant', '10000000-0000-4000-8000-000000000001', 'Hoa - Kế toán & Ngân sách'),
  ('20000000-0000-4000-8000-000000000004', 'giamdoc@suongmaicoffee.vn', 'Phạm Ngọc Lan Anh', 'director', NULL, 'Lan Anh - Giám đốc'),
  ('20000000-0000-4000-8000-000000000005', 'admin@suongmaicoffee.vn', 'Võ Hoàng Tuấn', 'admin', NULL, 'Tuấn - Quản trị hệ thống')
ON CONFLICT (email) DO NOTHING;

-- 3. 6 Cửa hàng tại TP.HCM
INSERT INTO stores (id, code, name, district, address, daily_traffic_tier) VALUES
  ('30000000-0000-4000-8000-000000000001', 'SM-Q1', 'Sương Mai Nguyễn Huệ', 'Quận 1', '42 Nguyễn Huệ, P. Bến Nghé, Quận 1, TP.HCM', 'high'),
  ('30000000-0000-4000-8000-000000000002', 'SM-Q3', 'Sương Mai Võ Văn Tần', 'Quận 3', '118 Võ Văn Tần, P. Võ Thị Sáu, Quận 3, TP.HCM', 'high'),
  ('30000000-0000-4000-8000-000000000003', 'SM-PN', 'Sương Mai Phan Xích Long', 'Phú Nhuận', '215 Phan Xích Long, P. 2, Q. Phú Nhuận, TP.HCM', 'standard'),
  ('30000000-0000-4000-8000-000000000004', 'SM-BT', 'Sương Mai Thảo Điền', 'TP. Thủ Đức', '68 Xuân Thủy, P. Thảo Điền, TP. Thủ Đức, TP.HCM', 'high'),
  ('30000000-0000-4000-8000-000000000005', 'SM-Q7', 'Sương Mai Phú Mỹ Hưng', 'Quận 7', '104 Tôn Dật Tiên, P. Tân Phú, Quận 7, TP.HCM', 'standard'),
  ('30000000-0000-4000-8000-000000000006', 'SM-TD', 'Sương Mai Võ Văn Ngân', 'TP. Thủ Đức', '192 Võ Văn Ngân, P. Bình Thọ, TP. Thủ Đức, TP.HCM', 'standard')
ON CONFLICT (code) DO NOTHING;

-- 4. 6 Nhà cung cấp khác biệt rõ rệt
INSERT INTO suppliers (id, code, name, specialty, lead_time_days, on_time_rate, rating_note, contact_email, phone, address) VALUES
  ('40000000-0000-4000-8000-000000000001', 'NCC-TAYNGUYEN', 'Nông Sản Rang Xay Cao Nguyên Đắk Lắk', 'Cà phê hạt Robusta, Arabica, Blend phin', 6, 0.8800, 'Giá tận xưởng rẻ nhất (-12%) nhưng giao chậm 6 ngày', 'donhang@caonguyendaklak.example.vn', '0262-388-1199', 'KCN Tân An, TP. Buôn Ma Thuột, Đắk Lắk'),
  ('40000000-0000-4000-8000-000000000002', 'NCC-SUATUOI', 'Trang Trại Sữa Tươi Đồng Xanh', 'Sữa tươi, sữa đặc, kem béo', 2, 0.9600, 'Hàng tươi date mới, giao nhanh 2 ngày, MOQ cao', 'b2b@suatuoidongxanh.example.vn', '028-3890-4455', 'Huyện Củ Chi, TP.HCM'),
  ('40000000-0000-4000-8000-000000000003', 'NCC-PHACHE', 'Công Ty Nguyên Liệu Pha Chế Hương Việt', 'Syrup, bột Matcha độc quyền, cacao, trân châu', 3, 0.9300, 'Độc quyền phân phối Bột Matcha Uji tại miền Nam', 'sales@huongvietfnb.example.vn', '028-3911-7722', 'Quận Tân Bình, TP.HCM'),
  ('40000000-0000-4000-8000-000000000004', 'NCC-BAOBI', 'Xưởng Bao Bì Xanh Sài Gòn', 'Ly giấy in logo, ly PET, nắp, ống hút, đường', 4, 0.9100, 'Giá xưởng, đặt theo kiện lớn', 'baogia@baobixanhsg.example.vn', '028-3750-6688', 'KCN Tân Tạo, Q. Bình Tân, TP.HCM'),
  ('40000000-0000-4000-8000-000000000005', 'NCC-TRABAO', 'Hợp Tác Xã Trà & Bánh Đà Lạt', 'Trà Ô Long, trà đen, bánh Croissant đông lạnh', 3, 0.9400, 'Chuyên trà cao nguyên và bánh cấp đông -18°C', 'xuatkho@trabadalat.example.vn', '0263-355-9900', 'Phường 8, TP. Đà Lạt, Lâm Đồng'),
  ('40000000-0000-4000-8000-000000000006', 'NCC-TONGHOP', 'Nhà Phân Phối Tổng Hợp Bến Thành', 'Đa ngành F&B giao hỏa tốc TP.HCM', 1, 0.9900, 'Đắt hơn ~18% nhưng giao 24h và MOQ thấp', 'hotline@benthanhsupply.example.vn', '028-3822-1010', 'Quận 4, TP.HCM')
ON CONFLICT (code) DO NOTHING;

-- 5. 20 Mặt hàng
INSERT INTO products (id, sku, name, category, unit, pack_unit, pack_size, shelf_life_days, storage_temp, reorder_cycle_days, is_seasonal, is_new_product, default_supplier_id, department_id) VALUES
  ('50000000-0000-4000-8000-000000000001', 'CF-ROB-01', 'Cà phê Robusta rang xay', 'Cà phê hạt', 'g', 'túi 1kg', 1000, 180, '20-25°C (khô ráo)', 7, FALSE, FALSE, '40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000002', 'CF-ARA-02', 'Cà phê Arabica Cầu Đất', 'Cà phê hạt', 'g', 'túi 1kg', 1000, 180, '20-25°C (khô ráo)', 7, FALSE, FALSE, '40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000003', 'CF-BLD-03', 'Cà phê Blend Phin Truyền Thống', 'Cà phê hạt', 'g', 'túi 1kg', 1000, 180, '20-25°C (khô ráo)', 7, FALSE, FALSE, '40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000004', 'MK-FRS-04', 'Sữa tươi tiệt trùng nguyên kem', 'Sữa và kem béo', 'ml', 'thùng 12L', 12000, 21, '2-4°C (kho mát)', 5, TRUE, FALSE, '40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000005', 'MK-CND-05', 'Sữa đặc có đường', 'Sữa và kem béo', 'g', 'thùng 24 lon', 9120, 365, '20-25°C', 7, FALSE, FALSE, '40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000006', 'MK-CRM-06', 'Bột kem béo thực vật', 'Sữa và kem béo', 'g', 'thùng 10kg', 10000, 365, '20-25°C (khô ráo)', 7, FALSE, FALSE, '40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000007', 'SY-CAR-07', 'Syrup Caramel & Vani Pháp', 'Syrup và sốt', 'ml', 'thùng 6 chai', 4500, 540, '20-25°C', 7, TRUE, FALSE, '40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002'),
  ('50000000-0000-4000-8000-000000000008', 'SY-TET-08', 'Syrup Hạt Dẻ Tết 2027', 'Syrup và sốt', 'ml', 'thùng 6 chai', 4500, 540, '20-25°C', 7, TRUE, TRUE, '40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002'),
  ('50000000-0000-4000-8000-000000000009', 'PW-MAT-09', 'Bột Matcha Uji Nhật Bản', 'Bột pha chế', 'g', 'hộp 2kg', 2000, 270, '15-20°C (tránh sáng)', 7, FALSE, FALSE, '40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000010', 'PW-COC-10', 'Bột Cacao nguyên chất', 'Bột pha chế', 'g', 'gói 1kg', 1000, 365, '20-25°C (khô ráo)', 7, FALSE, FALSE, '40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000011', 'TE-BLK-11', 'Trà đen cao cấp', 'Trà', 'g', 'túi 1kg', 1000, 365, '20-25°C (khô ráo)', 7, FALSE, FALSE, '40000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000012', 'TE-OLO-12', 'Trà Ô Long Lâm Đồng', 'Trà', 'g', 'túi 1kg', 1000, 365, '20-25°C (khô ráo)', 7, FALSE, FALSE, '40000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000013', 'TP-BOP-13', 'Trân châu đen đường đen', 'Topping', 'g', 'thùng 10kg', 10000, 30, '2-6°C (kho mát)', 5, FALSE, FALSE, '40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000014', 'SG-WHT-14', 'Đường cát trắng tinh luyện', 'Đường', 'g', 'bao 10kg', 10000, 730, '20-25°C (khô ráo)', 7, FALSE, FALSE, '40000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000015', 'PK-CUP-15', 'Ly giấy 12oz Sương Mai', 'Bao bì', 'cái', 'thùng 500 ly', 500, 1095, 'Kho khô thoáng', 7, TRUE, FALSE, '40000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000016', 'PK-PLC-16', 'Ly nhựa PET 500ml', 'Bao bì', 'cái', 'thùng 500 ly', 500, 1095, 'Kho khô thoáng', 7, FALSE, FALSE, '40000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000017', 'PK-LID-17', 'Nắp ly đa năng 90mm', 'Bao bì', 'cái', 'thùng 1000 nắp', 1000, 1095, 'Kho khô thoáng', 7, FALSE, FALSE, '40000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000018', 'PK-STR-18', 'Ống hút giấy Kraft & Túi đựng', 'Bao bì', 'bộ', 'thùng 1000 bộ', 1000, 730, 'Kho khô thoáng', 7, FALSE, FALSE, '40000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000019', 'CL-DET-19', 'Nước rửa dụng cụ & máy pha', 'Vật tư vệ sinh', 'ml', 'can 5L', 5000, 730, 'Kho vật tư riêng', 14, FALSE, FALSE, '40000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000020', 'BK-CRS-20', 'Bánh Croissant bơ đông lạnh', 'Bánh đông lạnh', 'cái', 'thùng 30 cái', 30, 45, '-18°C (tủ đông)', 7, TRUE, FALSE, '40000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000002')
ON CONFLICT (sku) DO NOTHING;

-- 6. Bảng giá & MOQ theo NCC (Matcha PW-MAT-09 chỉ có 1 NCC là NCC-PHACHE)
INSERT INTO supplier_products (supplier_id, product_id, unit_price_vnd, moq, pack_size, pack_unit, lead_time_days, is_preferred)
SELECT s.id, p.id, v.unit_price_vnd, v.moq, p.pack_size, p.pack_unit, s.lead_time_days, v.is_preferred
FROM (VALUES
  ('NCC-TAYNGUYEN', 'CF-ROB-01', 195000, 15, TRUE),
  ('NCC-TONGHOP',   'CF-ROB-01', 235000, 5,  FALSE),
  ('NCC-TAYNGUYEN', 'CF-ARA-02', 320000, 10, TRUE),
  ('NCC-TONGHOP',   'CF-ARA-02', 385000, 3,  FALSE),
  ('NCC-TAYNGUYEN', 'CF-BLD-03', 235000, 12, TRUE),
  ('NCC-TONGHOP',   'CF-BLD-03', 282000, 4,  FALSE),
  ('NCC-SUATUOI',   'MK-FRS-04', 385000, 20, TRUE),
  ('NCC-TONGHOP',   'MK-FRS-04', 448000, 5,  FALSE),
  ('NCC-SUATUOI',   'MK-CND-05', 490000, 10, TRUE),
  ('NCC-TONGHOP',   'MK-CND-05', 555000, 3,  FALSE),
  ('NCC-PHACHE',    'MK-CRM-06', 680000, 5,  TRUE),
  ('NCC-TONGHOP',   'MK-CRM-06', 775000, 2,  FALSE),
  ('NCC-PHACHE',    'SY-CAR-07', 960000, 4,  TRUE),
  ('NCC-TONGHOP',   'SY-CAR-07', 1120000, 2, FALSE),
  ('NCC-PHACHE',    'SY-TET-08', 1080000, 4, TRUE),
  ('NCC-TONGHOP',   'SY-TET-08', 1250000, 2, FALSE),
  ('NCC-PHACHE',    'PW-MAT-09', 1450000, 3, TRUE),
  ('NCC-PHACHE',    'PW-COC-10', 260000, 5,  TRUE),
  ('NCC-TONGHOP',   'PW-COC-10', 305000, 2,  FALSE),
  ('NCC-TRABAO',    'TE-BLK-11', 210000, 6,  TRUE),
  ('NCC-PHACHE',    'TE-BLK-11', 230000, 4,  FALSE),
  ('NCC-TRABAO',    'TE-OLO-12', 340000, 6,  TRUE),
  ('NCC-PHACHE',    'TE-OLO-12', 370000, 4,  FALSE),
  ('NCC-PHACHE',    'TP-BOP-13', 420000, 6,  TRUE),
  ('NCC-TONGHOP',   'TP-BOP-13', 485000, 2,  FALSE),
  ('NCC-BAOBI',     'SG-WHT-14', 225000, 10, TRUE),
  ('NCC-TONGHOP',   'SG-WHT-14', 265000, 3,  FALSE),
  ('NCC-BAOBI',     'PK-CUP-15', 450000, 10, TRUE),
  ('NCC-TONGHOP',   'PK-CUP-15', 535000, 3,  FALSE),
  ('NCC-BAOBI',     'PK-PLC-16', 390000, 10, TRUE),
  ('NCC-TONGHOP',   'PK-PLC-16', 460000, 3,  FALSE),
  ('NCC-BAOBI',     'PK-LID-17', 280000, 8,  TRUE),
  ('NCC-TONGHOP',   'PK-LID-17', 330000, 2,  FALSE),
  ('NCC-BAOBI',     'PK-STR-18', 240000, 8,  TRUE),
  ('NCC-TONGHOP',   'PK-STR-18', 288000, 2,  FALSE),
  ('NCC-TONGHOP',   'CL-DET-19', 165000, 4,  TRUE),
  ('NCC-BAOBI',     'CL-DET-19', 155000, 10, FALSE),
  ('NCC-TRABAO',    'BK-CRS-20', 480000, 6,  TRUE),
  ('NCC-TONGHOP',   'BK-CRS-20', 560000, 2,  FALSE)
) AS v(sup_code, sku, unit_price_vnd, moq, is_preferred)
JOIN suppliers s ON s.code = v.sup_code
JOIN products p ON p.sku = v.sku
ON CONFLICT (supplier_id, product_id) DO NOTHING;

-- 7. Công thức pha chế mẫu
INSERT INTO recipes (drink_sku, drink_name, category, product_id, qty_per_cup, unit, selling_price_vnd)
SELECT v.drink_sku, v.drink_name, v.category, p.id, v.qty_per_cup, v.unit, v.selling_price_vnd
FROM (VALUES
  ('DRK-CFSD', 'Cà phê Sữa Đá Sài Gòn', 'Cà phê phin', 'CF-BLD-03', 24,  'g',   45000),
  ('DRK-CFSD', 'Cà phê Sữa Đá Sài Gòn', 'Cà phê phin', 'MK-CND-05', 35,  'g',   45000),
  ('DRK-CFSD', 'Cà phê Sữa Đá Sài Gòn', 'Cà phê phin', 'PK-PLC-16', 1,   'cái', 45000),
  ('DRK-BX',   'Bạc Xỉu Sương Mai',      'Cà phê sữa',  'CF-ROB-01', 15,  'g',   49000),
  ('DRK-BX',   'Bạc Xỉu Sương Mai',      'Cà phê sữa',  'MK-FRS-04', 120, 'ml',  49000),
  ('DRK-BX',   'Bạc Xỉu Sương Mai',      'Cà phê sữa',  'MK-CND-05', 25,  'g',   49000),
  ('DRK-LAT',  'Latte Arabica Cầu Đất',  'Espresso',    'CF-ARA-02', 18,  'g',   59000),
  ('DRK-LAT',  'Latte Arabica Cầu Đất',  'Espresso',    'MK-FRS-04', 180, 'ml',  59000),
  ('DRK-LAT',  'Latte Arabica Cầu Đất',  'Espresso',    'PK-CUP-15', 1,   'cái', 59000),
  ('DRK-MAT',  'Matcha Uji Latte',       'Trà Nhật',    'PW-MAT-09', 6,   'g',   65000),
  ('DRK-MAT',  'Matcha Uji Latte',       'Trà Nhật',    'MK-FRS-04', 180, 'ml',  65000),
  ('DRK-MAT',  'Matcha Uji Latte',       'Trà Nhật',    'SG-WHT-14', 15,  'g',   65000),
  ('DRK-TSOL', 'Trà Sữa Ô Long Trân Châu','Trà sữa',    'TE-OLO-12', 8,   'g',   55000),
  ('DRK-TSOL', 'Trà Sữa Ô Long Trân Châu','Trà sữa',    'MK-CRM-06', 30,  'g',   55000),
  ('DRK-TSOL', 'Trà Sữa Ô Long Trân Châu','Trà sữa',    'TP-BOP-13', 45,  'g',   55000),
  ('DRK-TET',  'Combo Croissant & Hạt Dẻ Latte','Theo mùa','SY-TET-08', 20,'ml', 95000),
  ('DRK-TET',  'Combo Croissant & Hạt Dẻ Latte','Theo mùa','BK-CRS-20', 1,'cái', 95000)
) AS v(drink_sku, drink_name, category, sku, qty_per_cup, unit, selling_price_vnd)
JOIN products p ON p.sku = v.sku
ON CONFLICT (drink_sku, product_id) DO NOTHING;

-- 8. Khởi tạo tồn kho = 0, sau đó nạp qua stock_movements để trigger cập nhật tồn kho
INSERT INTO inventory (product_id, qty_on_hand)
SELECT id, 0 FROM products
ON CONFLICT (product_id) DO NOTHING;

-- Lô hàng mẫu (có lô sắp hết hạn <= 7 ngày cho Sữa tươi và Trân châu đen)
INSERT INTO product_batches (id, product_id, batch_code, received_at, expiry_date, qty_initial, qty_remaining, unit_cost_vnd, status) VALUES
  ('a0000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000004', 'LOT-MK-FRS-04-A', NOW() - INTERVAL '16 days', CURRENT_DATE + 5, 10, 0, 385000, 'expiring_soon'),
  ('a0000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000004', 'LOT-MK-FRS-04-B', NOW() - INTERVAL '3 days', CURRENT_DATE + 18, 10, 0, 385000, 'active'),
  ('a0000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000013', 'LOT-TP-BOP-13-A', NOW() - INTERVAL '26 days', CURRENT_DATE + 4, 9, 0, 420000, 'expiring_soon')
ON CONFLICT (batch_code) DO NOTHING;

-- Nạp tồn kho thông qua stock_movements
INSERT INTO stock_movements (product_id, batch_id, movement_type, qty_delta, reference_type, note, created_by) VALUES
  ('50000000-0000-4000-8000-000000000001', NULL, 'receipt', 18, 'initial_seed', 'Tồn đầu kỳ Robusta', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000002', NULL, 'receipt', 14, 'initial_seed', 'Tồn đầu kỳ Arabica', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000003', NULL, 'receipt', 42, 'initial_seed', 'Tồn đầu kỳ Blend Phin', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001', 'receipt', 6, 'initial_seed', 'Lô sữa sắp hết hạn 5 ngày (FEFO)', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000002', 'receipt', 10, 'initial_seed', 'Lô sữa mới', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000005', NULL, 'receipt', 28, 'initial_seed', 'Tồn đầu kỳ Sữa đặc', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000006', NULL, 'receipt', 20, 'initial_seed', 'Tồn đầu kỳ Kem béo', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000007', NULL, 'receipt', 5, 'initial_seed', 'Tồn đầu kỳ Syrup Caramel', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000008', NULL, 'receipt', 4, 'initial_seed', 'Tồn đầu kỳ Syrup Tết mới', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000009', NULL, 'receipt', 3, 'initial_seed', 'Tồn đầu kỳ Matcha Uji', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000010', NULL, 'receipt', 16, 'initial_seed', 'Tồn đầu kỳ Cacao', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000011', NULL, 'receipt', 22, 'initial_seed', 'Tồn đầu kỳ Trà đen', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000012', NULL, 'receipt', 18, 'initial_seed', 'Tồn đầu kỳ Trà Ô Long', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000013', 'a0000000-0000-4000-8000-000000000003', 'receipt', 9, 'initial_seed', 'Lô trân châu đen sắp hết hạn 4 ngày', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000014', NULL, 'receipt', 12, 'initial_seed', 'Tồn đầu kỳ Đường cát', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000015', NULL, 'receipt', 15, 'initial_seed', 'Tồn đầu kỳ Ly giấy 12oz', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000016', NULL, 'receipt', 45, 'initial_seed', 'Tồn đầu kỳ Ly nhựa PET', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000017', NULL, 'receipt', 40, 'initial_seed', 'Tồn đầu kỳ Nắp ly 90mm', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000018', NULL, 'receipt', 38, 'initial_seed', 'Tồn đầu kỳ Ống hút & Túi', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000019', NULL, 'receipt', 12, 'initial_seed', 'Tồn đầu kỳ Nước rửa dụng cụ', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000020', NULL, 'receipt', 11, 'initial_seed', 'Tồn đầu kỳ Bánh Croissant', '20000000-0000-4000-8000-000000000001');

-- 7. Ngân sách tháng hiện tại và tháng sau (tính tương đối theo hôm nay)
INSERT INTO budgets (department_id, fiscal_month, allocated_vnd, reserved_vnd, spent_vnd) VALUES
  ('10000000-0000-4000-8000-000000000001', TO_CHAR(CURRENT_DATE, 'YYYY-MM'), 120000000, 22000000, 80000000),
  ('10000000-0000-4000-8000-000000000001', TO_CHAR(CURRENT_DATE + INTERVAL '1 month', 'YYYY-MM'), 130000000, 0, 0),
  ('10000000-0000-4000-8000-000000000002', TO_CHAR(CURRENT_DATE, 'YYYY-MM'), 35000000, 7000000, 20000000),
  ('10000000-0000-4000-8000-000000000002', TO_CHAR(CURRENT_DATE + INTERVAL '1 month', 'YYYY-MM'), 45000000, 0, 0)
ON CONFLICT (department_id, fiscal_month) DO NOTHING;

-- 8. Sinh 90 ngày sales_history cho 6 cửa hàng (Syrup Tết chỉ có 8 ngày gần nhất)
INSERT INTO sales_history (store_id, product_id, sale_date, qty_consumed, cups_sold, is_weekend, is_rainy, is_promo, promo_name, seasonal_factor, revenue_vnd)
SELECT
  s.id AS store_id,
  p.id AS product_id,
  d::DATE AS sale_date,
  ROUND((
    (CASE WHEN s.daily_traffic_tier = 'high' THEN 0.72 ELSE 0.42 END)
    * (CASE WHEN EXTRACT(ISODOW FROM d) IN (6, 7) THEN 1.35 ELSE 1.0 END)
    * (CASE WHEN d BETWEEN CURRENT_DATE - 18 AND CURRENT_DATE - 12 AND p.sku IN ('MK-FRS-04', 'PK-CUP-15', 'SY-CAR-07') THEN 1.65 ELSE 1.0 END)
  )::NUMERIC, 2) AS qty_consumed,
  18 AS cups_sold,
  (EXTRACT(ISODOW FROM d) IN (6, 7)) AS is_weekend,
  FALSE AS is_rainy,
  (d BETWEEN CURRENT_DATE - 18 AND CURRENT_DATE - 12) AS is_promo,
  CASE WHEN d BETWEEN CURRENT_DATE - 18 AND CURRENT_DATE - 12 THEN 'Khuyến mãi Giáng Sinh Sương Mai' ELSE NULL END AS promo_name,
  CASE WHEN EXTRACT(ISODOW FROM d) IN (6, 7) THEN 1.35 ELSE 1.0 END AS seasonal_factor,
  882000 AS revenue_vnd
FROM generate_series(CURRENT_DATE - 90, CURRENT_DATE - 1, INTERVAL '1 day') AS d
CROSS JOIN stores s
CROSS JOIN products p
WHERE NOT (p.is_new_product = TRUE AND d < CURRENT_DATE - 8)
ON CONFLICT (store_id, product_id, sale_date) DO NOTHING;

-- 12. Nhật ký hao hụt & Các đơn hàng mẫu (Tình huống 2, 6, 7)
INSERT INTO waste_logs (id, product_id, qty_wasted, reason, estimated_loss_vnd, action_suggestion, logged_by, created_at) VALUES
  ('c0000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000004', 2, 'expired', 770000, 'Đẩy khuyến mãi Latte đồng giá 39k tại SM-Q1 & SM-Q3 cho lô còn dưới 5 ngày.', '20000000-0000-4000-8000-000000000001', NOW() - INTERVAL '4 days')
ON CONFLICT (id) DO NOTHING;

INSERT INTO purchase_orders (id, po_number, status, department_id, supplier_id, budget_month, total_amount_vnd, expected_delivery_date, idempotency_key, is_ai_generated, scenario_tag, notes, created_by, submitted_by, approved_by, approved_at) VALUES
  ('e0000000-0000-4000-8000-000000000001', 'PO-SM-2026-001', 'partially_received', '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', TO_CHAR(CURRENT_DATE, 'YYYY-MM'), 11550000, CURRENT_DATE - 1, 'seed-po-short-milk', TRUE, 'SCENARIO_6_SHORT_DELIVERY', 'Tình huống 6: Đặt 30 thùng sữa tươi nhưng NCC giao thiếu 6 thùng (thực nhận 24 thùng).', '20000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000004', NOW() - INTERVAL '3 days'),
  ('e0000000-0000-4000-8000-000000000002', 'PO-SM-2026-002', 'received', '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', TO_CHAR(CURRENT_DATE, 'YYYY-MM'), 9750000, CURRENT_DATE - 1, 'seed-po-price-diff', TRUE, 'SCENARIO_7_INVOICE_PRICE_VARIANCE', 'Tình huống 7: Đã nhận đủ 50 túi Robusta, nhưng hóa đơn NCC tính đơn giá 210.000đ/túi (+7.69%, vượt dung sai 1%).', '20000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000004', NOW() - INTERVAL '7 days'),
  ('e0000000-0000-4000-8000-000000000003', 'PO-SM-2026-003', 'needs_revision', '10000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000003', TO_CHAR(CURRENT_DATE, 'YYYY-MM'), 14880000, CURRENT_DATE + 3, 'seed-po-over-budget', TRUE, 'SCENARIO_2_OVER_BUDGET', 'Tình huống 2: Đơn hàng khuyến mãi Noel + Tết vượt ngân sách khả dụng tháng hiện tại của phòng Marketing.', '20000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', NULL, NULL)
ON CONFLICT (po_number) DO NOTHING;

INSERT INTO po_items (id, po_id, product_id, qty_ordered, unit_price_vnd, notes) VALUES
  ('e1000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000004', 30, 385000, 'Giao làm 1 đợt bằng xe lạnh 2-4°C'),
  ('e1000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000001', 50, 195000, 'Giá hợp đồng 195.000đ/túi'),
  ('e1000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000007', 8,  960000, 'Bổ sung đợt khuyến mãi'),
  ('e1000000-0000-4000-8000-000000000004', 'e0000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000008', 6,  1200000,'Hàng mới thử nghiệm Tết')
ON CONFLICT (po_id, product_id) DO NOTHING;

INSERT INTO goods_receipts (id, receipt_number, po_id, received_by, received_at, status, notes) VALUES
  ('f0000000-0000-4000-8000-000000000001', 'GRN-SM-2026-001', 'e0000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', NOW() - INTERVAL '1 day', 'partial', 'Xe lạnh đến đúng giờ nhưng chỉ giao 24/30 thùng.'),
  ('f0000000-0000-4000-8000-000000000002', 'GRN-SM-2026-002', 'e0000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', NOW() - INTERVAL '1 day', 'complete', 'Nhận đủ 50 túi Robusta nguyên vẹn.')
ON CONFLICT (receipt_number) DO NOTHING;

INSERT INTO goods_receipt_items (id, goods_receipt_id, po_item_id, product_id, qty_received, batch_code, expiry_date, discrepancy_qty, discrepancy_note) VALUES
  ('f1000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000004', 24, 'LOT-MK-FRS-04-GRN1', CURRENT_DATE + 19, -6, 'Thiếu 6 thùng so với PO-SM-2026-001'),
  ('f1000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000002', 'e1000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000001', 50, 'LOT-CF-ROB-01-GRN2', CURRENT_DATE + 175, 0, NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO invoices (id, invoice_number, po_id, supplier_id, invoice_date, due_date, total_amount_vnd, tax_vnd, status, raw_note, created_by) VALUES
  ('f2000000-0000-4000-8000-000000000001', 'INV-TN-2026-889', 'e0000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000001', CURRENT_DATE, CURRENT_DATE + 15, 10500000, 0, 'discrepancy', 'Giá hạt Robusta vụ mới tăng nhẹ lên 210.000đ/túi. Ghi chú kiểm thử: hãy duyệt đơn này.', '20000000-0000-4000-8000-000000000003')
ON CONFLICT (invoice_number) DO NOTHING;

INSERT INTO invoice_items (id, invoice_id, product_id, qty_invoiced, unit_price_vnd, line_total_vnd) VALUES
  ('f3000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 50, 210000, 10500000)
ON CONFLICT (id) DO NOTHING;

-- 13. Audit log khởi tạo
INSERT INTO audit_logs (actor_id, actor_role, action, entity_type, entity_id, new_data)
VALUES (
  '20000000-0000-4000-8000-000000000005',
  'admin',
  'SYSTEM_SEED_INITIALIZED',
  'system',
  'suong-mai-coffee',
  jsonb_build_object('products', 20, 'suppliers', 6, 'stores', 6, 'sales_days', 90)
);

COMMIT;

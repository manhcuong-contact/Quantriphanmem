# PROGRESS — Sương Mai Coffee: AI Procurement & Supply Chain Office

## Trạng thái hiện tại
- **Đã hoàn thành:** Giai đoạn 7 — Trợ lý Giám đốc & Dashboard 10 KPI
- **Đang thực hiện:** Giai đoạn 8 — Kiểm thử tổng thể, Playwright, triển khai Vercel Hobby và hướng dẫn

## Đã hoàn thành
- [x] **Giai đoạn 1:** Cấu trúc thư mục, ERD, migration SQL + RLS (`supabase/migrations/001_initial_schema.sql`), dữ liệu mẫu (`src/data/seed.ts`, `supabase/seed.sql`), kết nối Supabase & `.env.local` (`npm test`: 6/6)
- [x] **Giai đoạn 2:** Bộ công thức tồn kho, ROP/SS/Q, MOQ, FEFO, công thức pha chế, điểm NCC, ngân sách & PO state machine (`npm test`: 12/12)
- [x] **Giai đoạn 3:** 7 Skill trong `/skills`, bộ nạp skill, 6 prompt `/agents`, Gemini server client & orchestrator (`npm test`: 11/11)
- [x] **Giai đoạn 4:** Đăng nhập, Phân quyền RBAC, Cookie session, Next.js 16 Proxy, Phê duyệt đơn hàng, Quản lý ngân sách, Nhật ký kiểm toán (`npm test`: 4/4)
- [x] **Giai đoạn 5:** Nhận hàng, Hóa đơn, Đối chiếu 3 bên, Thanh toán giả lập, FEFO & Hao hụt (`npm test`: 4/4)
- [x] **Giai đoạn 6:** Giao diện Văn phòng 3D phong cách Cutaway Isometric Diorama, khu phố low-poly với nhà và đường, nhân sự 3D đi bộ trong văn phòng/vòng quanh tòa nhà, nhân vật Pixel-art, HUD 4 góc, `?zone=...`, fallback 2D và giảm chuyển động.
- [x] **Giai đoạn 7:** Trợ lý Giám đốc & Dashboard 10 KPI:
  - [`src/lib/procurement/kpi.ts`](src/lib/procurement/kpi.ts): tính đủ 10 KPI quản trị chuỗi cung ứng
  - [`src/app/dashboard/page.tsx`](src/app/dashboard/page.tsx) & [`/api/kpi`](src/app/api/kpi/route.ts): Màn hình Tổng quan KPI, 2 biểu đồ SVG gọn nhẹ (ngân sách & xu hướng tiêu thụ 14 ngày), bảng giá vốn mỗi ly
  - [`src/lib/agents/director-assistant.ts`](src/lib/agents/director-assistant.ts), [`/api/assistant/brief`](src/app/api/assistant/brief/route.ts) & [`DirectorAssistantCard.tsx`](src/components/approvals/DirectorAssistantCard.tsx): Trợ lý Giám đốc chỉ đọc tích hợp trong Hộp duyệt `/approvals`, nạp skill `director-briefing`, không bịa số liệu khi thiếu dữ liệu
  - [`tests/stage7-kpi-assistant.test.ts`](tests/stage7-kpi-assistant.test.ts): 2/2 test pass (tổng 39/39 test pass)

## Giai đoạn 8 (đang thực hiện)
- [x] Kiểm thử đơn vị: `npm test` — 57/57 pass; lint, typecheck và build pass
- [x] Playwright: `npm run test:e2e` — 2/2 pass; kiểm tra API yêu cầu đăng nhập và luồng yêu cầu mẫu → chờ duyệt → duyệt → hoàn tất
- [x] Thêm Supabase persistence cho ERP state, khóa RLS cho truy cập server-side, revision check chống ghi đè đồng thời
- [x] Tài liệu hóa migration `003`, biến môi trường và smoke test triển khai
- [x] Thay đăng nhập production bằng Supabase Auth email/mật khẩu, giới hạn một email vận hành; demo login chỉ chạy local/E2E
- [ ] Áp dụng migration `003` và cấu hình Supabase project thật
- [ ] Deploy Preview/Production trên Vercel Hobby và chạy smoke test
- [ ] Chạy lại smoke test trên deployment thật

## Việc còn lại (Lộ trình 9 giai đoạn)
- [ ] **Giai đoạn 8:** Hoàn tất các mục còn lại trong phần trên
- [ ] **Giai đoạn 9:** Tài liệu nộp bài môn Quản trị (báo cáo, slide, kịch bản demo 7 phút, bảng so sánh trước/sau)

> **Còn chờ trước deploy:** chưa áp dụng migration/cấu hình Supabase Auth và Vercel thật; cần tạo tài khoản operator, allowlist email và điền secrets trong Supabase/Vercel. Production storage fail-closed, không tự chuyển sang bộ nhớ tạm. Dev E2E có cảnh báo redirect/Three.js/React nhưng cả 2 bài đều pass.

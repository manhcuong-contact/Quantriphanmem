# MC Operations — AI Procurement & Supply Chain Platform

Nền tảng điều phối chuỗi cung ứng cho doanh nghiệp mẫu **MC Coffe** (6 cửa hàng tại TP.HCM + 1 kho trung tâm), kết nối **Kho — Thu mua — Tài chính — Phê duyệt** trên một nguồn dữ liệu chung. Không gian văn phòng 3D thể hiện các phòng chức năng, khu làm việc chung và nhân sự di chuyển bên trong.

> Đồ án môn Quản trị — Chi phí 0 đồng, 100% dữ liệu giả định.

## 1. Công nghệ sử dụng
- **Frontend & Server:** Next.js 16 (App Router), TypeScript, Tailwind CSS v4
- **AI SDK:** `@google/genai` (chỉ gọi ở server; tự dùng Gemini khi có `GEMINI_API_KEY`, nếu thiếu thì chạy Demo)
- **Database:** Supabase PostgreSQL; server-side ERP state is stored in a revision-checked JSONB row
- **Authentication:** Supabase Auth cookie session in production; HMAC demo session only for local/E2E
- **3D Office:** React Three Fiber & `@react-three/drei` (tải lười ở Giai đoạn 6)
- **Validation & Test:** Zod, Vitest, Playwright

## 2. Cấu trúc thư mục
```text
├── docs/
│   └── ERD.md                       # Sơ đồ ERD và quy tắc toàn vẹn dữ liệu
├── supabase/
│   ├── migrations/
│   │   ├── 001_initial_schema.sql   # Schema chuẩn hóa, trigger, RPC và RLS
│   │   ├── 002_cancel_po_inventory_cleanup.sql
│   │   └── 003_erp_state.sql       # Kho trạng thái ERP dùng bởi ứng dụng hiện tại
│   └── seed.sql                     # Dữ liệu mẫu tương đối theo ngày hôm nay
├── src/
│   ├── app/                         # Next.js App Router pages & API routes
│   ├── data/
│   │   └── seed.ts                  # Dữ liệu mẫu chuẩn cho chế độ demo & test
│   ├── lib/
│   │   └── timezone.ts              # Chuẩn múi giờ Asia/Ho_Chi_Minh & định dạng VND
│   └── types/
│       └── domain.ts                # Kiểu dữ liệu & Zod schemas
├── tests/
│   └── stage1-seed.test.ts          # Kiểm thử toàn vẹn dữ liệu mẫu Giai đoạn 1
├── .env.example
└── PROGRESS.md                      # Nhật ký tiến độ qua từng giai đoạn
```

## 3. Cài đặt & Chạy thử

```bash
# 1. Cài đặt thư viện
npm install

# 2. Tạo file biến môi trường (không commit file này)
cp .env.example .env.local
# Điền GEMINI_API_KEY để bật Gemini; GEMINI_MODEL=auto chọn model đầu tiên trong
# GEMINI_FALLBACK_MODELS, các model tiếp theo là dự phòng khi prompt vượt context.
# Gemini API không nhận model ID chung "auto"; đây là cơ chế chọn model phía ứng dụng.
# Model dự phòng không khắc phục được quota cấp project hoặc lỗi 429.
# Khởi động lại server sau khi đổi biến môi trường.

# 3. Chạy kiểm thử đơn vị (Vitest)
npm test

# 4. Chạy kiểm thử trình duyệt (cài Chromium một lần)
npx playwright install chromium
npm run test:e2e

# 5. Kiểm tra TypeScript & khởi động dev server
npm run typecheck
npm run dev
```

## Supabase persistence và triển khai

Ứng dụng hiện đọc/ghi toàn bộ trạng thái ERP qua bảng `public.erp_state`. Bảng này giữ dữ liệu trong Supabase qua các lần khởi động và giữa các Vercel instance; cập nhật dùng revision để phát hiện ghi đồng thời, không âm thầm ghi đè. Khi bảng chưa có dữ liệu, ứng dụng tạo dữ liệu mẫu ban đầu ở lần truy cập đầu tiên. `seed.sql` không cần chạy cho bảng trạng thái này.

1. Tạo project Supabase. Trong **SQL Editor**, chạy `supabase/migrations/003_erp_state.sql`. Nếu muốn tạo thêm schema quan hệ tham chiếu trong dự án, chạy các migration `001` và `002` trước.
2. Trong **Project Settings → API**, lấy **Project URL**, **publishable key** và **service_role secret key**. Không đưa service-role key vào mã nguồn, biến `NEXT_PUBLIC_*`, trình duyệt hoặc tin nhắn.
3. Trong **Authentication → Users**, tạo một tài khoản điều hành đã xác minh email; tắt đăng ký công khai. Đặt `AUTH_OPERATOR_EMAIL` bằng đúng email tài khoản đó.
4. Với local persistent auth, điền `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` và `AUTH_OPERATOR_EMAIL` trong `.env.local`; đặt `ERP_STORAGE_MODE=supabase`.
5. Trên Vercel, thêm các biến trên cho môi trường cần triển khai và đặt `ERP_STORAGE_MODE=supabase`. Production yêu cầu Supabase Auth và chỉ chấp nhận `AUTH_OPERATOR_EMAIL`; mật khẩu Supabase Auth không lưu trong mã nguồn. Không dùng `AUTH_SESSION_SECRET` hoặc giá trị Playwright làm secret production.
6. Redeploy và kiểm tra đăng nhập, tạo yêu cầu, xác nhận AI Giám đốc tự duyệt đơn đạt điều kiện, tải lại trang rồi xác nhận dữ liệu vẫn còn. Gemini là tùy chọn; không cần Gemini API key để lưu dữ liệu.

Trong `development`, khi không có cấu hình Supabase, ứng dụng vẫn hỗ trợ bộ nhớ tạm và đăng nhập demo để chạy thử; dữ liệu đó không bền vững. Production bắt buộc cấu hình Supabase và không được dùng `ERP_STORAGE_MODE=memory`. Nếu hai thao tác ghi cùng lúc, yêu cầu cập nhật cũ nhận HTTP `409`; tải lại dữ liệu rồi thử lại.

**Chế độ production:** đăng nhập dùng Supabase Auth email/mật khẩu và chỉ một email trong `AUTH_OPERATOR_EMAIL` được ánh xạ thành vai trò Điều phối vận hành. Vai trò này có thể chạy quy trình, quản lý ngân sách, xem kiểm toán và sử dụng các màn hình vận hành, nhưng không thể tự duyệt PO hoặc đặt lại dữ liệu demo. Lan Anh vẫn là Giám đốc AI. `NEXT_PUBLIC_DEMO_MODE` chỉ bật đăng nhập nhanh cho development/E2E; nó không bật đăng nhập mật khẩu rỗng trong production. Các Agent mô phỏng những vai trò còn lại, không cần đăng nhập riêng.

## 4. Đăng nhập demo

Ở local/E2E, trang đăng nhập có nút **Vào MC Operations** cho người điều hành. Production hiển thị email/mật khẩu Supabase Auth cho email allowlist. Các Agent Kho, Thu mua và Tài chính phối hợp bên trong quy trình thay vì yêu cầu đổi qua lại giữa năm tài khoản.

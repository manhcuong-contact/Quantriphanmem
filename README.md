<div align="center">

# MC Operations

### Nền tảng Điều phối Thu mua & Chuỗi cung ứng AI cho MC Coffe

Kết nối **Kho — Thu mua — Tài chính — Phê duyệt** trên một luồng dữ liệu thống nhất, kết hợp thuật toán nghiệp vụ có kiểm soát, **Gemini Flash multi-model auto-fallback** và không gian **văn phòng 3D tương tác**.

[![Next.js](https://img.shields.io/badge/Next.js-16.5-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.3-149ECA?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.3-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Three.js](https://img.shields.io/badge/Three.js-R3F-000000?logo=threedotjs&logoColor=white)](https://docs.pmnd.rs/react-three-fiber)
[![Supabase](https://img.shields.io/badge/Supabase-Auth_%26_PostgreSQL-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com/)
[![Gemini Flash](https://img.shields.io/badge/AI-Gemini_Flash_Multi--Model-4285F4?logo=google&logoColor=white)](https://ai.google.dev/)
[![Unit Tests](https://img.shields.io/badge/Tests-78_passed_(Vitest)-2F5D50?logo=vitest&logoColor=white)](./tests)

[Tính năng nổi bật](#-tính-năng-nổi-bật) · [Kiến trúc & Quy trình](#-kiến-trúc-hệ-thống) · [Đội ngũ Agent](#-đội-ngũ-ai-agent--kỹ-năng) · [Cài đặt nhanh](#-cài-đặt--chạy-local) · [Triển khai Supabase & Vercel](#-triển-khai-supabase--vercel)

</div>

---

> **Lưu ý học thuật:** Đây là đồ án môn Quản trị (chi phí **0 đồng**). **MC Coffe**, 6 cửa hàng tại TP.HCM, 6 nhà cung cấp, ngân sách và toàn bộ số liệu bán hàng/KPI đều là **dữ liệu mô phỏng** phục vụ thiết kế và kiểm chứng quy trình, không phải số liệu của một doanh nghiệp đang hoạt động.

## Tổng quan

Trong vận hành chuỗi bán lẻ F&B, quyết định nhập hàng không dừng ở câu hỏi *"sắp hết thì đặt"*, mà cần cân bằng giữa dự báo tiêu thụ, thời gian giao hàng, MOQ, hạn sử dụng, hạn mức ngân sách và đối chiếu chứng từ trước khi thanh toán.

**MC Operations** mô phỏng một trung tâm điều phối thống nhất cho **MC Coffe** (6 cửa hàng TP.HCM + 1 kho trung tâm, 20 SKU nguyên vật liệu & bao bì, 6 nhà cung cấp, dữ liệu lịch sử 90 ngày):

- **Tự động hóa khép kín từ yêu cầu đến thanh toán** với 5 AI Agent phối hợp qua 7 bước kiểm soát.
- **Trực quan hóa bằng văn phòng 3D** phong cách cutaway isometric (React Three Fiber & Three.js): các nhân vật di chuyển giữa phòng ban theo đúng tiến trình bàn giao công việc, hỗ trợ góc quay, chế độ ánh sáng, fallback 2D và giảm chuyển động.
- **AI có kiểm soát (Guardrailed AI):** Gemini Flash chỉ hỗ trợ phân loại yêu cầu tự nhiên và diễn giải/soạn nháp. Mọi phép tính tồn kho, giá, lựa chọn nhà cung cấp, kiểm tra ngân sách và quyền phê duyệt đều do logic xác định phía server thực thi.

---

## Tính năng nổi bật

| Nhóm chức năng | Mô tả chi tiết |
| :--- | :--- |
| **Văn phòng 3D (`/office`)** | Không gian 5 khu chức năng cùng phòng họp, phòng ăn, lưu trữ; nhân vật Agent di chuyển theo từng bước xử lý, đếm giây thực thi, timeout client 45s và fallback 2D tự động khi không có WebGL. |
| **Định lượng tồn kho & FEFO** | Tính tự động điểm đặt hàng (**ROP**), tồn an toàn (**SS**), lượng đặt (**Q**), xét **MOQ** và ưu tiên xuất lô gần hết hạn (**FEFO**). Mặt hàng dưới 14 ngày lịch sử không tự đặt mà chuyển người xem xét. |
| **Đánh giá nhà cung cấp** | Xếp hạng báo giá theo giá, thời gian giao (*lead time*), MOQ và độ tin cậy; tự động gợi ý phương án dự phòng để giảm rủi ro đứt gãy nguồn cung. |
| **Kiểm soát ngân sách & PO** | Tính ngân sách khả dụng (`Cấp − Đã giữ chỗ − Đã chi`), chặn đơn vượt hạn mức, tách biệt vai trò tạo và phê duyệt (**SoD**). |
| **Đối chiếu 3 bên & Thanh toán** | So khớp **PO ↔ Phiếu nhận hàng ↔ Hóa đơn** theo dung sai trước khi cho phép thanh toán; theo dõi nhận thiếu và hao hụt/hết hạn. |
| **Dashboard 10 KPI (`/dashboard`)** | Theo dõi 10 chỉ số vận hành, biểu đồ ngân sách, xu hướng tiêu thụ 14 ngày, giá vốn nguyên liệu mỗi ly và cảnh báo lô sắp hết hạn. |
| **Trợ lý Giám đốc (`/approvals`)** | Tóm tắt chỉ đọc cho ban điều hành theo kỹ năng `director-briefing`, không bịa số liệu khi thiếu dữ liệu đầu vào. |
| **Gemini Flash Auto-Fallback** | Tự động timeout mỗi lượt (mặc định 10s), tự chuyển sang model Flash dự phòng khi gặp `404`, `503`/quá tải, `429`, timeout hoặc vượt context, kèm cơ chế **cooldown** ưu tiên model khỏe. |

---

## Đội ngũ AI Agent & Kỹ năng

| Nhân vật | Khu vực / Vai trò | Nhiệm vụ chính |
| :--- | :--- | :--- |
| **Minh** | Kho & Dự báo | Kiểm tra tồn kho khả dụng, hàng đang về, ROP/SS/Q, hạn sử dụng FEFO và ghi nhận nhập kho. |
| **Lan** | Nguồn cung & NCC | Đánh giá, xếp hạng nhà cung cấp theo đa tiêu chí và đề xuất nguồn dự phòng. |
| **Hải** | Thu mua & Đàm phán | Lập đề xuất đơn đặt hàng (**PO**) và bản nháp email hỏi giá (**RFQ**). |
| **Hoa** | Tài chính & Tuân thủ | Kiểm tra hạn mức ngân sách, điều kiện tuân thủ, đối chiếu 3 bên và tạo thanh toán. |
| **Lan Anh** | AI Giám đốc | Tự động phê duyệt và phát hành PO khi mọi chính sách và kiểm soát đều đạt. |

Các Agent nạp hướng dẫn nghiệp vụ từ 7 file kỹ năng trong [`skills/`](./skills): `reorder-analysis`, `supplier-evaluation`, `po-drafting`, `rfq-email-writing`, `budget-compliance`, `three-way-match` và `director-briefing`.

---

## Kiến trúc hệ thống

```mermaid
flowchart LR
    UI["Trình duyệt<br/>Next.js 16 · Tailwind v4 · 3D Office (R3F)"] --> API["Server API Route Handlers<br/>Zod Validation · RBAC · Rate Limit"]
    API --> Rules["Tầng nghiệp vụ xác định<br/>ROP/SS/Q · FEFO · Ngân sách · 3-Way Match · KPI"]
    API --> AI["Gemini Client (server-only)<br/>gemini-3.5-flash-lite → gemini-3.1-flash-lite<br/>(timeout · cooldown · Demo fallback)"]
    Rules --> Store["Supabase Persistence<br/>public.erp_state (JSONB + revision check)"]
    API --> Auth["Supabase Auth<br/>(production allowlist) / Demo HMAC (local)"]
```

### Nguyên tắc kiểm soát & bảo mật AI
- **Chỉ gọi Gemini ở phía server:** API key không bao giờ gửi xuống trình duyệt hay dùng prefix `NEXT_PUBLIC_`.
- **Chỉ chấp nhận model Gemini Flash** (`assertFlashModel` regex); nếu thiếu key hoặc dịch vụ lỗi, hệ thống chuyển sang chế độ **Demo** và báo rõ trạng thái thực tế (tên model, số lượt gọi và token đã dùng).
- **Chống ghi đè đồng thời:** `public.erp_state` kiểm tra `revision` ở mỗi lần ghi; hai thao tác song song xung đột sẽ trả `HTTP 409`.
- **Phân quyền rõ ràng:** Trong production, chỉ email nằm trong `AUTH_OPERATOR_EMAIL` (xác thực qua Supabase Auth) mới truy cập quyền điều phối vận hành; Operator không thể tự duyệt PO hoặc xóa dữ liệu demo.

---

## Màn hình & API chính

<details>
<summary><strong>Xem danh sách trang giao diện (15 routes)</strong></summary>

| Đường dẫn | Mục đích |
| :--- | :--- |
| `/` | Trang giới thiệu tổng quan hệ thống |
| `/office` | Văn phòng 3D điều phối và chạy quy trình tự động (`?zone=...`) |
| `/dashboard` | Tổng quan 10 KPI chuỗi cung ứng, biểu đồ & giá vốn mỗi ly |
| `/inventory` | Tồn kho, ROP, lô hàng FEFO và cảnh báo hạn sử dụng |
| `/orders`, `/orders/[id]` | Danh sách và chi tiết đơn đặt hàng (PO) |
| `/approvals` | Hộp phê duyệt & Trợ lý Giám đốc chỉ đọc |
| `/budgets` | Ngân sách theo phòng ban (cấp, giữ chỗ, đã chi, khả dụng) |
| `/receiving` | Nhận hàng, hóa đơn, đối chiếu 3 bên và thanh toán |
| `/waste` | Ghi nhận hao hụt, hàng hỏng/hết hạn |
| `/audit` | Nhật ký kiểm toán toàn bộ quyết định và luồng Agent |
| `/agents`, `/skills` | Danh mục AI Agent và thư viện 7 kỹ năng nghiệp vụ |
| `/login` | Đăng nhập (Supabase Auth trên production / Demo trên local) |
| `/credits` | Nguồn tài nguyên 3D và phông chữ |

</details>

<details>
<summary><strong>Xem danh sách API endpoints (23 route handlers)</strong></summary>

- **Quy trình & AI:** `/api/workflow/autopilot`, `/api/agents/run`, `/api/assistant/brief`, `/api/skills`, `/api/office/state`
- **Tồn kho & Vận hành:** `/api/inventory`, `/api/inventory/issue`, `/api/waste`, `/api/kpi`, `/api/audit`
- **Thu mua & Tài chính:** `/api/orders`, `/api/orders/[id]`, `/api/orders/[id]/approve`, `/api/orders/[id]/send`, `/api/budgets`, `/api/receipts`, `/api/invoices`, `/api/invoices/[id]/match`, `/api/payments`
- **Xác thực & Quản trị:** `/api/auth/login`, `/api/auth/logout`, `/api/auth/session`, `/api/admin/reset`

</details>

---

## Cấu trúc thư mục

```text
├── docs/
│   ├── ERD.md                          # Sơ đồ ERD và bất biến dữ liệu
│   └── CREDITS.md                      # Nguồn tài nguyên 3D & font
├── e2e/
│   └── workflow.pw.spec.ts             # Kiểm thử luồng E2E bằng Playwright
├── skills/                             # 7 kỹ năng nghiệp vụ Markdown cho Agent
├── supabase/
│   ├── migrations/
│   │   ├── 001_initial_schema.sql      # Schema quan hệ tham chiếu + RLS
│   │   ├── 002_cancel_po_inventory_cleanup.sql
│   │   └── 003_erp_state.sql           # Bảng JSONB revision-checked đang dùng
│   └── seed.sql                        # Dữ liệu mẫu tương đối theo ngày hiện tại
├── src/
│   ├── app/                            # Next.js App Router pages & API routes
│   ├── components/                     # Giao diện dùng chung & Office 3D (R3F)
│   ├── data/seed.ts                    # Dữ liệu mẫu chuẩn cho MC Coffe
│   ├── lib/
│   │   ├── agents/                     # Orchestrator, AI Director, phân loại yêu cầu
│   │   ├── ai/gemini-client.ts         # Multi-Flash auto-fallback, timeout & cooldown
│   │   ├── auth/                       # Supabase Auth allowlist & demo HMAC session
│   │   ├── procurement/                # ROP/SS/Q, FEFO, nhà cung cấp, 3-way match, KPI
│   │   ├── skills/                     # Bộ nạp 7 kỹ năng Markdown
│   │   ├── store/                      # ERP store (memory dev / Supabase revision-checked)
│   │   └── supabase/                   # Khởi tạo client Supabase phía server
│   ├── proxy.ts                        # Next.js 16 Proxy bảo vệ route
│   └── types/domain.ts                 # Kiểu dữ liệu & Zod schemas
├── tests/                              # 15 file unit test (78 tests bằng Vitest)
├── .env.example                        # Mẫu biến môi trường (không commit .env.local)
└── PROGRESS.md                         # Nhật ký tiến độ qua các giai đoạn
```

---

## Công nghệ sử dụng

- **Framework & Ngôn ngữ:** Next.js `16.5.1` (App Router, Cache Components, Proxy), React `19.3.1`, TypeScript `5`, Tailwind CSS `4.3.3`
- **3D & Trực quan hóa:** Three.js `0.187`, React Three Fiber `9.8`, `@react-three/drei` `10.7`
- **AI SDK:** `@google/genai` `3.9` (chỉ gọi ở server, hỗ trợ multi-model Gemini Flash)
- **Dữ liệu & Xác thực:** Supabase PostgreSQL (`public.erp_state`), `@supabase/supabase-js`, `@supabase/ssr`
- **Validation & Testing:** Zod `4.6`, Vitest `5.1`, Playwright `1.66`, ESLint `10`

---

## Cài đặt & chạy local

### Yêu cầu
- Node.js `20+` và `npm`
- *(Tùy chọn)* API key **Gemini Flash** (miễn phí trên Google AI Studio) nếu muốn bật phân tích live; không có key vẫn chạy đầy đủ ở chế độ **Demo**.

### Các bước chạy

```bash
# 1. Cài đặt dependencies
npm install

# 2. Tạo file biến môi trường (không commit .env.local)
cp .env.example .env.local

# 3. Khởi động dev server
npm run dev
```

Mở `http://localhost:3000`. Ở môi trường local/E2E (`NEXT_PUBLIC_DEMO_MODE=true`), vào `/login` và bấm **Vào MC Operations** để trải nghiệm ngay mà không cần tài khoản thật.

### Biến môi trường chính

| Biến môi trường | Bắt buộc | Mô tả |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Tùy chọn | API key Gemini phía server (không dùng `NEXT_PUBLIC_`). Để trống sẽ chạy chế độ Demo. |
| `GEMINI_MODEL` | Tùy chọn | Mặc định `gemini-3.5-flash-lite`; đặt `auto` để tự chọn từ danh sách dự phòng. Chỉ nhận model Flash. |
| `GEMINI_FALLBACK_MODELS` | Tùy chọn | Danh sách model Flash phân tách dấu phẩy. Mặc định tự dùng `gemini-3.5-flash-lite,gemini-3.1-flash-lite`. Để trống (`=`) để tắt fallback. |
| `GEMINI_TIMEOUT_MS` | Tùy chọn | Timeout cho mỗi lần gọi model Gemini (mặc định `10000` ms). |
| `AUTH_SESSION_SECRET` | Local demo | Chuỗi ký HMAC cho phiên đăng nhập demo ở local/E2E. |
| `NEXT_PUBLIC_SUPABASE_URL` | Production | Project URL của Supabase. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Production | Publishable key của Supabase. |
| `SUPABASE_SERVICE_ROLE_KEY` | Production | Service role key **chỉ dùng phía server** (tuyệt đối không lộ ra client/Git). |
| `AUTH_OPERATOR_EMAIL` | Production | Email duy nhất được phép đăng nhập điều phối qua Supabase Auth. |
| `ERP_STORAGE_MODE` | Production | Đặt `supabase` để lưu bền vững vào `public.erp_state`. Production bắt buộc `supabase`. |
| `TZ` | Khuyến nghị | `Asia/Ho_Chi_Minh`. |
| `NEXT_PUBLIC_DEMO_MODE` | Local | `true` cho development/E2E; không bật đăng nhập demo trên production. |

---

## Kiểm thử & chất lượng mã

```bash
# Kiểm tra kiểu TypeScript
npm run typecheck

# Kiểm tra lint (ESLint)
npm run lint

# Chạy bộ kiểm thử đơn vị (Vitest)
npm test

# Chạy kiểm thử trình duyệt E2E (Playwright — cài Chromium lần đầu)
npx playwright install chromium
npm run test:e2e

# Build bản production
npm run build
```

**Trạng thái xác minh gần nhất (commit `f0d5384`):**
- `npm run typecheck`: Pass
- `npm run lint`: Pass
- `npm test`: **15/15 test files, 78/78 tests passed**
- `npm run build`: Pass (**37/37 routes**)
- Playwright E2E (`e2e/workflow.pw.spec.ts`): 2/2 bài kiểm thử đã ghi nhận pass trong [`PROGRESS.md`](./PROGRESS.md)

---

## Triển khai Supabase & Vercel

1. **Tạo project Supabase** và chạy [`supabase/migrations/003_erp_state.sql`](./supabase/migrations/003_erp_state.sql) trong SQL Editor. *(Tùy chọn chạy thêm `001` và `002` nếu cần schema quan hệ tham chiếu.)*
   - Khi bảng `public.erp_state` rỗng, ứng dụng tự khởi tạo dữ liệu mẫu ở lần truy cập đầu tiên.
2. **Cấu hình Authentication:** trong **Authentication → Users**, tạo một tài khoản điều hành đã xác minh email, tắt đăng ký công khai và gán đúng email đó vào `AUTH_OPERATOR_EMAIL`.
3. **Cấu hình Environment Variables trên Vercel:** điền `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `AUTH_OPERATOR_EMAIL`, `ERP_STORAGE_MODE=supabase`, cùng tùy chọn `GEMINI_API_KEY`, `GEMINI_MODEL=auto`, `GEMINI_FALLBACK_MODELS=gemini-3.5-flash-lite,gemini-3.1-flash-lite`, `GEMINI_TIMEOUT_MS=10000`.
4. **Deploy / Redeploy** và kiểm tra lại: đăng nhập bằng email allowlist, chạy một yêu cầu thu mua, xác nhận AI Giám đốc tự phê duyệt đơn hợp lệ, tải lại trang để chắc chắn dữ liệu được lưu bền vững trên Supabase.

---

## Tài liệu tham khảo nội bộ

- [`docs/ERD.md`](./docs/ERD.md) — Sơ đồ thực thể liên kết và các quy tắc toàn vẹn dữ liệu.
- [`docs/CREDITS.md`](./docs/CREDITS.md) — Nguồn tài nguyên 3D và phông chữ.
- [`PROGRESS.md`](./PROGRESS.md) — Nhật ký triển khai theo từng giai đoạn.

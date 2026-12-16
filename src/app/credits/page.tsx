import Link from 'next/link';
import AppShell from '@/components/layout/AppShell';

export default function CreditsPage() {
  return (
    <AppShell>
      <div className="space-y-6">
        <div className="rounded-2xl border border-border-warm bg-cream-light p-6 shadow-sm">
          <Link href="/office" className="text-xs font-semibold text-forest hover:underline">
            ← Quay lại Văn phòng 3D
          </Link>
          <h1 className="mt-2 font-display text-2xl font-bold text-espresso">
            Nguồn tài nguyên & Ghi nhận (Credits)
          </h1>
          <p className="mt-1 text-sm text-espresso-soft">
            Toàn bộ tài nguyên giao diện, font chữ và mô hình 3D sử dụng trong MC Coffe
            đều miễn phí (0 đồng) và không dùng hình ảnh/nhãn hiệu thương mại có thật.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <section className="rounded-2xl border border-border-warm bg-cream-light p-5 shadow-sm">
            <h2 className="font-display text-lg font-bold text-espresso">
              Mô hình & Thư viện 3D
            </h2>
            <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
              <li>
                • <strong>Three.js, React Three Fiber, Drei:</strong> Giấy phép MIT.
              </li>
              <li>
                • <strong>Cảnh văn phòng & nhân vật Low-Poly:</strong> Hình khối procedural dựng
                nội bộ theo phong cách Quaternius / KayKit (CC0), tối ưu nhẹ dưới 1 MB.
              </li>
            </ul>
          </section>

          <section className="rounded-2xl border border-border-warm bg-cream-light p-5 shadow-sm">
            <h2 className="font-display text-lg font-bold text-espresso">
              Font chữ & Bảng màu
            </h2>
            <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
              <li>
                • <strong>Be Vietnam Pro:</strong> Google Fonts (SIL OFL 1.1),
                hỗ trợ đầy đủ dấu tiếng Việt và chữ số đều bề rộng.
              </li>
              <li>
                • <strong>Thương hiệu giả định:</strong> MC Coffe (#3B2A20, #F5EBDD,
                #B9783F, #2F5D50, #B44332).
              </li>
            </ul>
          </section>
        </div>
      </div>
    </AppShell>
  );
}

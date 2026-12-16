import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import AppShell from '@/components/layout/AppShell';
import { getCurrentUser } from '@/lib/auth/session';
import { computeKpiSummary } from '@/lib/procurement/kpi';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';
import { formatVND } from '@/lib/timezone';

async function DashboardContent() {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/dashboard');

  const kpi = await withServerErpStore(() =>
    computeKpiSummary(getServerErpStore().getSnapshot())
  );

  const kpiCards = [
    {
      label: '1. Mặt hàng dưới điểm đặt (ROP)',
      value: `${kpi.belowReorderPointCount} / 20`,
      tone: kpi.belowReorderPointCount > 0 ? 'text-caramel' : 'text-forest',
    },
    {
      label: '2. Tỷ lệ sử dụng ngân sách',
      value: `${kpi.budgetUtilizationPct}%`,
      tone: kpi.budgetUtilizationPct > 90 ? 'text-brick-red' : 'text-forest',
    },
    {
      label: '3. Thời gian đề xuất → duyệt',
      value: `${kpi.avgProposalToApprovalHours} giờ`,
      tone: 'text-espresso',
    },
    {
      label: '4. Tỷ lệ giao đúng hạn',
      value: `${kpi.onTimeDeliveryPct}%`,
      tone: 'text-forest',
    },
    {
      label: '5. Tỷ lệ đơn khớp 3 bên',
      value: `${kpi.threeWayMatchPassPct}%`,
      tone: kpi.threeWayMatchPassPct < 100 ? 'text-caramel' : 'text-forest',
    },
    {
      label: '6. Đề xuất AI duyệt không cần sửa',
      value: `${kpi.aiFirstPassApprovalPct}%`,
      tone: 'text-forest',
    },
    {
      label: '7. Tỷ lệ hao hụt & hết hạn',
      value: `${kpi.wasteAndExpiryPct}%`,
      tone: kpi.wasteAndExpiryPct > 3 ? 'text-brick-red' : 'text-forest',
    },
    {
      label: '8. Số ngày tồn kho TB',
      value: `${kpi.avgDaysOfInventory} ngày`,
      tone: 'text-espresso',
    },
    {
      label: '9. Số lần hết hàng (tồn = 0)',
      value: `${kpi.stockoutCount}`,
      tone: kpi.stockoutCount > 0 ? 'text-brick-red' : 'text-forest',
    },
    {
      label: '10. Giá vốn nguyên liệu TB/ly',
      value: formatVND(kpi.avgIngredientCostPerCupVnd),
      tone: 'text-espresso',
    },
  ];

  // Tính tọa độ SVG cho biểu đồ đường tiêu thụ 14 ngày
  const maxConsumption = Math.max(1, ...kpi.dailyConsumptionSeries.map((d) => d.totalQty));
  const svgPoints = kpi.dailyConsumptionSeries
    .map((pt, idx) => {
      const x = 20 + (idx / Math.max(1, kpi.dailyConsumptionSeries.length - 1)) * 460;
      const y = 130 - (pt.totalQty / maxConsumption) * 100;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border-warm bg-cream-light p-6 shadow-sm">
        <div>
          <h1 className="font-display text-2xl font-bold text-espresso">
            Tổng quan KPI & Cảnh báo Chuỗi cung ứng
          </h1>
          <p className="mt-1 text-sm text-espresso-soft">
            10 chỉ số vận hành cốt lõi của MC Coffe tính trực tiếp từ dữ liệu chung.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/office"
            className="rounded-xl border border-border-warm bg-white px-3.5 py-2 text-xs font-semibold text-espresso hover:bg-cream"
          >
            Mở Văn phòng 3D
          </Link>
          <Link
            href="/waste"
            className="rounded-xl bg-caramel px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90"
          >
            Cảnh báo HSD ({kpi.expiringSoonCount} lô)
          </Link>
        </div>
      </div>

      {/* 10 KPI */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {kpiCards.map((c) => (
          <div
            key={c.label}
            className="rounded-2xl border border-border-warm bg-cream-light p-4 shadow-sm"
          >
            <div className="text-xs font-medium text-espresso-soft">{c.label}</div>
            <div className={`mt-2 font-display text-2xl font-bold tabular-nums ${c.tone}`}>
              {c.value}
            </div>
          </div>
        ))}
      </section>

      {/* 2 Biểu đồ SVG gọn nhẹ */}
      <section className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-border-warm bg-cream-light p-5 shadow-sm">
          <h2 className="font-display text-lg font-bold text-espresso">
            Ngân sách tháng hiện tại theo Phòng ban
          </h2>
          <div className="mt-4 space-y-4">
            {kpi.departmentBudgets.map((b) => {
              const committed = b.reservedVnd + b.spentVnd;
              const pct =
                b.allocatedVnd > 0 ? Math.min(100, Math.round((committed / b.allocatedVnd) * 100)) : 0;
              return (
                <div key={b.departmentId} className="space-y-1.5 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-espresso">{b.departmentName}</span>
                    <span className="text-xs tabular-nums text-espresso-soft">
                      Khả dụng: <strong className="text-forest">{formatVND(b.availableVnd)}</strong> /{' '}
                      {formatVND(b.allocatedVnd)}
                    </span>
                  </div>
                  <svg viewBox="0 0 400 18" className="h-4 w-full overflow-hidden rounded-full bg-cream">
                    <rect
                      x="0"
                      y="0"
                      width={Math.round((pct / 100) * 400)}
                      height="18"
                      rx="9"
                      fill={pct >= 90 ? '#B44332' : '#2F5D50'}
                    />
                  </svg>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-border-warm bg-cream-light p-5 shadow-sm">
          <h2 className="font-display text-lg font-bold text-espresso">
            Xu hướng tiêu thụ 14 ngày gần nhất (toàn 6 cửa hàng)
          </h2>
          <div className="mt-3">
            <svg viewBox="0 0 500 150" className="w-full rounded-xl bg-white p-2">
              <polyline
                fill="none"
                stroke="#B9783F"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={svgPoints}
              />
              {kpi.dailyConsumptionSeries.map((pt, idx) => {
                const x = 20 + (idx / Math.max(1, kpi.dailyConsumptionSeries.length - 1)) * 460;
                const y = 130 - (pt.totalQty / maxConsumption) * 100;
                return <circle key={pt.date} cx={x} cy={y} r="3.5" fill="#2F5D50" />;
              })}
            </svg>
          </div>
        </div>
      </section>

      {/* Giá vốn nguyên liệu theo công thức & Cảnh báo đặt hàng */}
      <section className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-border-warm bg-cream-light p-5 shadow-sm">
          <h2 className="font-display text-lg font-bold text-espresso">
            Giá vốn nguyên liệu mỗi ly (từ công thức)
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border-warm text-xs text-espresso-soft">
                  <th className="py-2">Món</th>
                  <th className="py-2 text-right">Giá bán</th>
                  <th className="py-2 text-right">Giá vốn NL</th>
                  <th className="py-2 text-right">Biên LN</th>
                </tr>
              </thead>
              <tbody>
                {kpi.drinkCosts.map((d) => (
                  <tr key={d.drinkSku} className="border-b border-border-warm/50">
                    <td className="py-2 font-medium text-espresso">{d.drinkName}</td>
                    <td className="py-2 text-right tabular-nums">{formatVND(d.sellingPriceVnd)}</td>
                    <td className="py-2 text-right font-semibold tabular-nums text-caramel">
                      {formatVND(d.ingredientCostVnd)}
                    </td>
                    <td className="py-2 text-right font-semibold tabular-nums text-forest">
                      {d.grossMarginPct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-2xl border border-border-warm bg-cream-light p-5 shadow-sm">
          <h2 className="font-display text-lg font-bold text-espresso">
            Cảnh báo mặt hàng cần đặt ({kpi.belowReorderPointCount} SKU dưới ROP)
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {kpi.belowReorderSkus.map((sku) => (
              <span
                key={sku}
                className="rounded-lg border border-caramel/40 bg-white px-2.5 py-1 text-xs font-semibold text-espresso"
              >
                {sku}
              </span>
            ))}
          </div>
          <Link
            href="/agents"
            className="mt-4 inline-block rounded-xl bg-espresso px-4 py-2 text-xs font-semibold text-cream-light hover:bg-espresso-soft"
          >
            Chạy AI đề xuất nhập hàng cho các SKU này →
          </Link>
        </div>
      </section>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <AppShell activeHref="/dashboard">
      <Suspense fallback={<div className="text-sm text-espresso-soft">Đang tính toán 10 KPI...</div>}>
        <DashboardContent />
      </Suspense>
    </AppShell>
  );
}

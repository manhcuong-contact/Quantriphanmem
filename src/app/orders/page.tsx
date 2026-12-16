import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import AppShell from '@/components/layout/AppShell';
import { getCurrentUser } from '@/lib/auth/session';
import { PO_STATUS_LABELS } from '@/lib/procurement/budget-and-po';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';
import { formatDateVN, formatVND } from '@/lib/timezone';

async function OrdersContent() {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/orders');

  const { snap, orders } = await withServerErpStore(() => {
    const store = getServerErpStore();
    return { snap: store.getSnapshot(), orders: store.listOrders(user) };
  });
  const deptMap = new Map(snap.departments.map((d) => [d.id, d.name]));
  const supMap = new Map(snap.suppliers.map((s) => [s.id, s.name]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border-warm bg-cream-light p-6 shadow-sm">
        <div>
          <h1 className="font-display text-2xl font-bold text-espresso">
            Danh sách Đơn đặt hàng (PO)
          </h1>
          <p className="mt-1 text-sm text-espresso-soft">
            Dữ liệu dùng chung giữa Kho, Mua hàng (AI) và Kế toán.
          </p>
        </div>
        <Link
          href="/agents"
          className="rounded-xl bg-espresso px-4 py-2.5 text-sm font-semibold text-cream-light hover:bg-espresso-soft"
        >
          + Chạy AI đề xuất đơn mới
        </Link>
      </div>

      {orders.length === 0 ? (
        <div className="rounded-2xl border border-border-warm bg-cream-light p-8 text-center text-sm text-espresso-soft">
          Chưa có đơn đặt hàng nào.
        </div>
      ) : (
        <>
          {/* Thẻ gọn cho điện thoại (chữ tối thiểu 14px, không bị ép cột) */}
          <div className="space-y-3 md:hidden">
            {orders.map(({ po, items }) => (
              <Link
                key={po.id}
                href={`/orders/${po.id}`}
                className="block rounded-2xl border border-border-warm bg-cream-light p-4 shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-bold text-espresso">{po.poNumber}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      po.status === 'approved' || po.status === 'paid'
                        ? 'bg-forest text-white'
                        : po.status === 'needs_human' ||
                            po.status === 'rejected' ||
                            po.status === 'needs_revision'
                          ? 'bg-brick-red text-white'
                          : 'bg-caramel text-white'
                    }`}
                  >
                    {PO_STATUS_LABELS[po.status]}
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-espresso-soft">
                  {deptMap.get(po.departmentId)} • {supMap.get(po.supplierId)}
                </p>
                <div className="mt-2 flex items-center justify-between text-sm">
                  <span className="text-espresso-soft">
                    {items.length} dòng • {formatDateVN(po.createdAt)}
                  </span>
                  <span className="font-bold tabular-nums text-espresso">
                    {formatVND(po.totalAmountVnd)}
                  </span>
                </div>
              </Link>
            ))}
          </div>

          <div className="hidden overflow-x-auto rounded-2xl border border-border-warm bg-cream-light shadow-sm md:block">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border-warm bg-cream/60 text-xs text-espresso-soft">
                  <th className="px-4 py-3">Mã đơn</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3">Phòng ban</th>
                  <th className="px-4 py-3">Nhà cung cấp</th>
                  <th className="px-4 py-3 text-right">Tổng tiền</th>
                  <th className="px-4 py-3">Ngày tạo</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {orders.map(({ po, items }) => (
                  <tr key={po.id} className="border-b border-border-warm/60 hover:bg-white/60">
                    <td className="px-4 py-3 font-semibold text-espresso">
                      <div>{po.poNumber}</div>
                      <div className="text-xs font-normal text-espresso-soft">
                        {items.length} dòng hàng {po.isAiGenerated ? '• AI tạo' : '• Thủ công'}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          po.status === 'approved' || po.status === 'paid'
                            ? 'bg-forest text-white'
                            : po.status === 'needs_human' ||
                                po.status === 'rejected' ||
                                po.status === 'needs_revision'
                              ? 'bg-brick-red text-white'
                              : 'bg-caramel text-white'
                        }`}
                      >
                        {PO_STATUS_LABELS[po.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-espresso-soft">
                      {deptMap.get(po.departmentId) ?? po.departmentId}
                    </td>
                    <td className="px-4 py-3 text-espresso-soft">
                      {supMap.get(po.supplierId) ?? po.supplierId}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {formatVND(po.totalAmountVnd)}
                    </td>
                    <td className="px-4 py-3 text-xs text-espresso-soft tabular-nums">
                      {formatDateVN(po.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/orders/${po.id}`}
                        className="text-xs font-semibold text-forest underline underline-offset-4"
                      >
                        Chi tiết
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

export default function OrdersPage() {
  return (
    <AppShell activeHref="/orders">
      <Suspense fallback={<div className="text-sm text-espresso-soft">Đang tải danh sách đơn...</div>}>
        <OrdersContent />
      </Suspense>
    </AppShell>
  );
}

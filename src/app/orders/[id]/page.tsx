import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import AppShell from '@/components/layout/AppShell';
import OrderDetailActions from '@/components/orders/OrderDetailActions';
import { getCurrentUser } from '@/lib/auth/session';
import { PO_STATUS_LABELS } from '@/lib/procurement/budget-and-po';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';
import { formatDateVN, formatVND } from '@/lib/timezone';

async function OrderDetailContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/orders/${id}`);

  const { detail, snap } = await withServerErpStore(() => {
    const store = getServerErpStore();
    return { detail: store.getOrderDetail(user, id), snap: store.getSnapshot() };
  });
  if (!detail) notFound();

  const prodMap = new Map(snap.products.map((p) => [p.id, p]));
  const userMap = new Map(snap.users.map((u) => [u.id, u]));
  const dept = snap.departments.find((d) => d.id === detail.po.departmentId);
  const sup = snap.suppliers.find((s) => s.id === detail.po.supplierId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border-warm bg-cream-light p-6 shadow-sm">
        <div>
          <Link href="/orders" className="text-xs font-semibold text-forest hover:underline">
            ← Quay lại danh sách đơn hàng
          </Link>
          <h1 className="mt-2 font-display text-2xl font-bold text-espresso">
            {detail.po.poNumber}
          </h1>
          <p className="mt-1 text-sm text-espresso-soft">
            {dept?.name} • {sup?.name} • Kỳ ngân sách {detail.po.budgetMonth}
          </p>
        </div>
        <div className="text-right">
          <span className="inline-block rounded-full bg-espresso px-3 py-1 text-xs font-semibold text-cream-light">
            {PO_STATUS_LABELS[detail.po.status]}
          </span>
          <div className="mt-2 font-display text-2xl font-bold tabular-nums text-espresso">
            {formatVND(detail.po.totalAmountVnd)}
          </div>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <div className="space-y-6 md:col-span-2">
          <section className="rounded-2xl border border-border-warm bg-cream-light p-5">
            <h2 className="font-display text-lg font-bold text-espresso">Chi tiết mặt hàng</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border-warm text-xs text-espresso-soft">
                    <th className="py-2">Mặt hàng</th>
                    <th className="py-2 text-right">Số lượng</th>
                    <th className="py-2 text-right">Đơn giá</th>
                    <th className="py-2 text-right">Thành tiền</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.items.map((item) => {
                    const p = prodMap.get(item.productId);
                    return (
                      <tr key={item.id} className="border-b border-border-warm/50">
                        <td className="py-2">
                          <div className="font-medium">{p?.name ?? item.productId}</div>
                          <div className="text-xs text-espresso-soft">{p?.sku}</div>
                        </td>
                        <td className="py-2 text-right tabular-nums">
                          {item.qtyOrdered} {p?.packUnit}
                        </td>
                        <td className="py-2 text-right tabular-nums">
                          {formatVND(item.unitPriceVnd)}
                        </td>
                        <td className="py-2 text-right font-semibold tabular-nums">
                          {formatVND(item.lineTotalVnd)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {detail.po.notes && (
              <p className="mt-3 rounded-xl bg-white p-3 text-xs text-espresso-soft">
                <strong>Ghi chú:</strong> {detail.po.notes}
              </p>
            )}
          </section>

          <OrderDetailActions
            poId={detail.po.id}
            status={detail.po.status}
            createdBy={detail.po.createdBy}
            currentUserId={user.id}
            currentUserRole={user.role}
            items={detail.items}
            notes={detail.po.notes}
          />
        </div>

        <aside className="space-y-6">
          <section className="rounded-2xl border border-border-warm bg-cream-light p-5">
            <h2 className="font-display text-lg font-bold text-espresso">Dòng thời gian</h2>
            <ul className="mt-3 space-y-3 text-xs">
              <li className="border-l-2 border-forest pl-3">
                <div className="font-semibold">Tạo đơn</div>
                <div className="text-espresso-soft">
                  {userMap.get(detail.po.createdBy)?.fullName ?? detail.po.createdBy} •{' '}
                  {formatDateVN(detail.po.createdAt)}
                </div>
              </li>
              {detail.approvals.map((ap) => (
                <li key={ap.id} className="border-l-2 border-caramel pl-3">
                  <div className="font-semibold">
                    Phê duyệt: {ap.decision === 'approved' ? 'Đã duyệt' : ap.decision}
                  </div>
                  <div className="text-espresso-soft">
                    {userMap.get(ap.approverId)?.fullName} — {ap.comment}
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-2xl border border-border-warm bg-cream-light p-5">
            <h2 className="font-display text-lg font-bold text-espresso">
              Quy trình AI đã thực hiện ({detail.agentRuns.length} bước)
            </h2>
            {detail.agentRuns.length === 0 ? (
              <p className="mt-2 text-xs text-espresso-soft">
                Đơn mẫu hoặc tạo thủ công.
              </p>
            ) : (
              <ul className="mt-2 space-y-2 text-xs text-espresso-soft">
                {detail.agentRuns.map((run) => (
                  <li key={run.id} className="rounded-lg bg-white p-2">
                    <strong className="text-espresso">{run.agentName}:</strong> {run.reasoning}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

export default function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <AppShell activeHref="/orders">
      <Suspense fallback={<div className="text-sm text-espresso-soft">Đang tải chi tiết đơn...</div>}>
        <OrderDetailContent params={params} />
      </Suspense>
    </AppShell>
  );
}

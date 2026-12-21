'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { hasPermission } from '@/lib/auth/permissions';
import type { OrderWithDetails } from '@/lib/store/erp-store';
import type { Budget, UserRole } from '@/types/domain';

function vnd(n: number) {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(Math.round(n));
}

export default function ApprovalQueueClient({
  pendingOrders,
  budgets,
  departmentsMap,
  suppliersMap,
  currentUserId,
  currentUserRole,
}: {
  pendingOrders: OrderWithDetails[];
  budgets: Budget[];
  departmentsMap: Record<string, string>;
  suppliersMap: Record<string, string>;
  currentUserId: string;
  currentUserRole: UserRole;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const canActAsDirector = hasPermission(currentUserRole, 'approve_reject_po');

  async function handleAction(poId: string, decision: 'approved' | 'rejected' | 'needs_revision') {
    setBusyId(poId);
    setMessage(null);
    const res = await fetch(`/api/orders/${poId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decision,
        comment:
          decision === 'approved'
            ? 'Giám đốc duyệt và giữ ngân sách.'
            : decision === 'needs_revision'
              ? 'Đề nghị Mua hàng điều chỉnh lại số lượng/NCC.'
              : 'Từ chối đề xuất.',
      }),
    });
    const json = await res.json();
    setBusyId(null);
    if (!res.ok) {
      setMessage({ type: 'err', text: json.error || 'Không thể xử lý đơn hàng.' });
      return;
    }
    setMessage({
      type: 'ok',
      text:
        decision === 'approved'
          ? `Đã duyệt đơn ${json.po?.poNumber ?? ''} và giữ ngân sách thành công.`
          : `Đã cập nhật trạng thái đơn ${json.po?.poNumber ?? ''}.`,
    });
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {message && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            message.type === 'ok'
              ? 'border-forest/40 bg-forest/10 text-forest'
              : 'border-brick-red/40 bg-brick-red/10 text-brick-red'
          }`}
        >
          {message.text}
        </div>
      )}

      {!canActAsDirector && (
        <div className="rounded-xl border border-caramel/40 bg-caramel/10 px-4 py-3 text-sm text-espresso">
          Bạn đang đăng nhập với quyền không phải Giám đốc nên chỉ được xem hàng chờ duyệt (server
          sẽ chặn mọi thao tác duyệt).
        </div>
      )}

      {pendingOrders.length === 0 ? (
        <div className="rounded-2xl border border-border-warm bg-cream-light p-8 text-center text-sm text-espresso-soft">
          Không có đơn hàng nào đang chờ Giám đốc duyệt.
        </div>
      ) : (
        <div className="space-y-4">
          {pendingOrders.map(({ po }) => {
            const budget = budgets.find(
              (b) => b.departmentId === po.departmentId && b.fiscalMonth === po.budgetMonth
            );
            const available = budget
              ? budget.allocatedVnd - budget.reservedVnd - budget.spentVnd
              : 0;
            const afterApproval = available - po.totalAmountVnd;
            const isSelf = po.createdBy === currentUserId;

            return (
              <div
                key={po.id}
                className="rounded-2xl border border-border-warm bg-cream-light p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/orders/${po.id}`}
                        className="font-display text-lg font-bold text-espresso hover:underline"
                      >
                        {po.poNumber}
                      </Link>
                      <span className="rounded-full bg-caramel px-2.5 py-0.5 text-xs font-semibold text-white">
                        {po.status === 'needs_human' ? 'Cần người xử lý' : 'Chờ duyệt'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-espresso-soft">
                      {departmentsMap[po.departmentId]} • {suppliersMap[po.supplierId]}
                    </p>
                    {po.notes && <p className="mt-2 text-sm text-espresso-soft">{po.notes}</p>}
                  </div>

                  <div className="text-right">
                    <div className="font-display text-xl font-bold tabular-nums text-espresso">
                      {vnd(po.totalAmountVnd)}
                    </div>
                    <div className="mt-1 text-xs text-espresso-soft tabular-nums">
                      Ngân sách khả dụng: {vnd(available)} → Sau duyệt:{' '}
                      <span className={afterApproval < 0 ? 'font-bold text-brick-red' : 'font-semibold text-forest'}>
                        {vnd(afterApproval)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border-warm/60 pt-3">
                  {isSelf ? (
                    <span className="text-xs font-semibold text-brick-red">
                      Không thể tự duyệt đơn do chính bạn tạo.
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={!canActAsDirector || busyId === po.id}
                        onClick={() => handleAction(po.id, 'approved')}
                        className="rounded-xl bg-forest px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-40"
                      >
                        {busyId === po.id ? 'Đang xử lý...' : 'Duyệt đơn'}
                      </button>
                      <button
                        type="button"
                        disabled={!canActAsDirector || busyId === po.id}
                        onClick={() => handleAction(po.id, 'needs_revision')}
                        className="rounded-xl bg-caramel px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-40"
                      >
                        Yêu cầu sửa
                      </button>
                      <button
                        type="button"
                        disabled={!canActAsDirector || busyId === po.id}
                        onClick={() => handleAction(po.id, 'rejected')}
                        className="rounded-xl bg-brick-red px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-40"
                      >
                        Từ chối
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

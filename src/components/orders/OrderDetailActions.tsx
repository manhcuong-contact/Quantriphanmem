'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { hasPermission } from '@/lib/auth/permissions';
import type { POItem, POStatus, UserRole } from '@/types/domain';

export default function OrderDetailActions({
  poId,
  status,
  createdBy,
  currentUserId,
  currentUserRole,
  items,
  notes,
}: {
  poId: string;
  status: POStatus;
  createdBy: string;
  currentUserId: string;
  currentUserRole: UserRole;
  items: POItem[];
  notes: string;
}) {
  const router = useRouter();
  const [editQty, setEditQty] = useState<Record<string, number>>(
    Object.fromEntries(items.map((i) => [i.productId, i.qtyOrdered]))
  );
  const [editNote, setEditNote] = useState(notes);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const canEdit =
    hasPermission(currentUserRole, 'create_edit_po') &&
    ['draft', 'needs_revision', 'needs_human', 'pending_approval', 'approved'].includes(status);

  const canApprove =
    hasPermission(currentUserRole, 'approve_reject_po') &&
    ['pending_approval', 'needs_human'].includes(status);

  const isSelfCreator = createdBy === currentUserId;

  async function handleSaveAndSubmit() {
    setBusy(true);
    setFeedback(null);
    const res = await fetch(`/api/orders/${poId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        notes: editNote,
        items: items.map((i) => ({
          productId: i.productId,
          qtyOrdered: Math.max(1, Number(editQty[i.productId] ?? i.qtyOrdered)),
          unitPriceVnd: i.unitPriceVnd,
        })),
      }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', msg: json.error || 'Không thể cập nhật đơn hàng' });
      return;
    }
    setFeedback({ type: 'ok', msg: 'Đã cập nhật đơn và kiểm tra lại ngân sách!' });
    router.refresh();
  }

  async function handleApproval(decision: 'approved' | 'rejected' | 'needs_revision') {
    setBusy(true);
    setFeedback(null);
    const res = await fetch(`/api/orders/${poId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, comment }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', msg: json.error || 'Thao tác phê duyệt thất bại' });
      return;
    }
    setFeedback({
      type: 'ok',
      msg:
        decision === 'approved'
          ? 'Đã phê duyệt đơn và giữ ngân sách thành công!'
          : 'Đã cập nhật trạng thái đơn hàng.',
    });
    router.refresh();
  }

  async function handleCancel() {
    setBusy(true);
    setFeedback(null);
    const res = await fetch(`/api/orders/${poId}?reason=Hủy+từ+chi+tiết+đơn`, {
      method: 'DELETE',
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', msg: json.error || 'Không thể hủy đơn' });
      return;
    }
    setFeedback({ type: 'ok', msg: 'Đã hủy đơn và hoàn trả ngân sách đã giữ (nếu có).' });
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === 'ok'
              ? 'border-forest/40 bg-forest/10 text-forest'
              : 'border-brick-red/40 bg-brick-red/10 text-brick-red'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {canEdit && (
        <div className="rounded-2xl border border-border-warm bg-cream-light p-5">
          <h3 className="font-display text-base font-bold text-espresso">
            Chỉnh sửa số lượng & Gửi kiểm ngân sách lại
          </h3>
          <div className="mt-3 space-y-2">
            {items.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-4 text-sm">
                <span className="text-espresso-soft">Mã SP: {item.productId.slice(-4)}</span>
                <input
                  type="number"
                  min={1}
                  aria-label={`Số lượng cho ${item.productId}`}
                  value={editQty[item.productId] ?? item.qtyOrdered}
                  onChange={(e) =>
                    setEditQty((prev) => ({
                      ...prev,
                      [item.productId]: Number(e.target.value),
                    }))
                  }
                  className="w-28 rounded-lg border border-border-warm bg-white px-2.5 py-1 text-right tabular-nums"
                />
              </div>
            ))}
            <textarea
              value={editNote}
              onChange={(e) => setEditNote(e.target.value)}
              rows={2}
              className="mt-2 w-full rounded-xl border border-border-warm bg-white px-3 py-2 text-sm"
              placeholder="Ghi chú đơn hàng..."
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleSaveAndSubmit}
              disabled={busy}
              className="rounded-xl bg-espresso px-4 py-2 text-xs font-semibold text-cream-light hover:bg-espresso-soft disabled:opacity-50"
            >
              Lưu & Kiểm tra ngân sách / Gửi duyệt
            </button>
            <button
              type="button"
              onClick={handleCancel}
              disabled={busy}
              className="rounded-xl border border-brick-red/40 px-4 py-2 text-xs font-semibold text-brick-red hover:bg-brick-red/10 disabled:opacity-50"
            >
              Hủy đơn
            </button>
          </div>
        </div>
      )}

      {canApprove && (
        <div className="rounded-2xl border border-border-warm bg-cream-light p-5">
          <h3 className="font-display text-base font-bold text-espresso">
            Phê duyệt của Giám đốc
          </h3>
          {isSelfCreator ? (
            <p className="mt-2 text-sm font-medium text-brick-red">
              Quy tắc kiểm soát: Bạn là người tạo đơn này nên không được phép tự duyệt.
            </p>
          ) : (
            <>
              <input
                type="text"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Nhận xét phê duyệt (tùy chọn)..."
                className="mt-3 w-full rounded-xl border border-border-warm bg-white px-3 py-2 text-sm"
              />
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleApproval('approved')}
                  disabled={busy}
                  className="rounded-xl bg-forest px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                >
                  Duyệt đơn & Giữ ngân sách
                </button>
                <button
                  type="button"
                  onClick={() => handleApproval('needs_revision')}
                  disabled={busy}
                  className="rounded-xl bg-caramel px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                >
                  Yêu cầu sửa
                </button>
                <button
                  type="button"
                  onClick={() => handleApproval('rejected')}
                  disabled={busy}
                  className="rounded-xl bg-brick-red px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                >
                  Từ chối đơn
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

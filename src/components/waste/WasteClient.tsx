'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { hasPermission } from '@/lib/auth/permissions';
import type { BatchExpiryAlert } from '@/lib/procurement/fefo';
import type { Product, UserRole, WasteLog, WasteReason } from '@/types/domain';

function vnd(n: number) {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(Math.round(n));
}

export default function WasteClient({
  alerts,
  wasteLogs,
  products,
  userRole,
}: {
  alerts: BatchExpiryAlert[];
  wasteLogs: WasteLog[];
  products: Product[];
  userRole: UserRole;
}) {
  const router = useRouter();
  const canAdjust = hasPermission(userRole, 'adjust_inventory');
  const prodMap = new Map(products.map((p) => [p.id, p]));

  const [productId, setProductId] = useState(alerts[0]?.productId ?? products[3]?.id ?? '');
  const [batchId, setBatchId] = useState<string>(alerts[0]?.batchId ?? '');
  const [qtyWasted, setQtyWasted] = useState(1);
  const [reason, setReason] = useState<WasteReason>('expired');
  const [suggestion, setSuggestion] = useState('Giảm 20% lượng đặt sữa tươi kỳ sau.');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function handleLogWaste(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await fetch('/api/waste', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId,
        batchId: batchId || null,
        qtyWasted: Number(qtyWasted),
        reason,
        actionSuggestion: suggestion,
      }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setMsg(json.error || 'Không thể ghi nhận hao hụt');
      return;
    }
    setMsg('Đã ghi nhận hủy hàng qua stock_movements và lưu nhật ký waste_logs.');
    router.refresh();
  }

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-border-warm bg-cream-light p-5 shadow-sm">
        <h2 className="font-display text-lg font-bold text-espresso">
          Cảnh báo lô hàng sắp hết hạn trong 7 ngày ({alerts.length})
        </h2>
        {alerts.length === 0 ? (
          <p className="mt-2 text-sm text-forest">Không có lô hàng nào sắp hết hạn trong 7 ngày tới.</p>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {alerts.map((al) => {
              const p = prodMap.get(al.productId);
              return (
                <div
                  key={al.batchId}
                  className={`rounded-xl border p-4 ${
                    al.severity === 'expired'
                      ? 'border-brick-red/50 bg-brick-red/10'
                      : 'border-caramel/50 bg-caramel/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-espresso">
                      {p?.name} ({al.batchCode})
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold text-white ${
                        al.severity === 'expired' ? 'bg-brick-red' : 'bg-caramel'
                      }`}
                    >
                      {al.severity === 'expired'
                        ? `Quá hạn ${Math.abs(al.daysLeft)} ngày`
                        : `Còn ${al.daysLeft} ngày`}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-espresso-soft">{al.message}</p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {canAdjust && (
        <form
          onSubmit={handleLogWaste}
          className="rounded-2xl border border-border-warm bg-cream-light p-5 shadow-sm"
        >
          <h2 className="font-display text-lg font-bold text-espresso">
            Ghi nhận hủy hàng / hao hụt (Kho)
          </h2>
          <div className="mt-3 grid gap-3 md:grid-cols-4">
            <select
              aria-label="Chọn mặt hàng hao hụt"
              value={productId}
              onChange={(e) => {
                setProductId(e.target.value);
                setBatchId('');
              }}
              className="rounded-xl border border-border-warm bg-white px-3 py-2 text-sm"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              value={qtyWasted}
              onChange={(e) => setQtyWasted(Number(e.target.value))}
              aria-label="Số lượng hủy"
              className="rounded-xl border border-border-warm bg-white px-3 py-2 text-sm tabular-nums"
            />
            <select
              aria-label="Lý do hao hụt"
              value={reason}
              onChange={(e) => setReason(e.target.value as WasteReason)}
              className="rounded-xl border border-border-warm bg-white px-3 py-2 text-sm"
            >
              <option value="expired">Hết hạn sử dụng</option>
              <option value="spoilage">Hư hỏng bảo quản</option>
              <option value="damaged">Vỡ / rách bao bì</option>
              <option value="quality_reject">Không đạt chất lượng</option>
            </select>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-brick-red px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              Ghi nhận hủy hàng
            </button>
          </div>
          <input
            type="text"
            value={suggestion}
            onChange={(e) => setSuggestion(e.target.value)}
            placeholder="Đề xuất xử lý / phòng ngừa..."
            className="mt-3 w-full rounded-xl border border-border-warm bg-white px-3 py-2 text-xs"
          />
          {msg && <p className="mt-2 text-sm font-medium text-forest">{msg}</p>}
        </form>
      )}

      <section className="rounded-2xl border border-border-warm bg-cream-light p-5 shadow-sm">
        <h2 className="font-display text-lg font-bold text-espresso">
          Lịch sử Hao hụt & Đề xuất xử lý ({wasteLogs.length})
        </h2>
        <div className="mt-3 space-y-2 text-sm">
          {wasteLogs.map((w) => (
            <div key={w.id} className="rounded-xl border border-border-warm bg-white p-3.5">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-semibold text-espresso">
                  {prodMap.get(w.productId)?.name} — Hủy {w.qtyWasted}{' '}
                  {prodMap.get(w.productId)?.packUnit}
                </span>
                <span className="font-semibold text-brick-red tabular-nums">
                  Thiệt hại: {vnd(w.estimatedLossVnd)}
                </span>
              </div>
              <p className="mt-1 text-xs text-espresso-soft">
                Lý do: {w.reason} • Đề xuất: {w.actionSuggestion}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

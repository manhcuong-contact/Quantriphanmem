'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { hasPermission } from '@/lib/auth/permissions';
import type { ThreeWayMatchResult } from '@/lib/procurement/three-way-match';
import type {
  GoodsReceipt,
  Invoice,
  POItem,
  Payment,
  Product,
  PurchaseOrder,
  UserRole,
} from '@/types/domain';

function vnd(n: number) {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(Math.round(n));
}

export default function ReceivingClient({
  orders,
  poItems,
  receipts,
  invoices,
  payments,
  matchResults,
  products,
  userRole,
  referenceDate,
}: {
  orders: PurchaseOrder[];
  poItems: POItem[];
  receipts: GoodsReceipt[];
  invoices: Invoice[];
  payments: Payment[];
  matchResults: Record<string, ThreeWayMatchResult>;
  products: Product[];
  userRole: UserRole;
  referenceDate: string;
}) {
  const router = useRouter();
  const canReceive = hasPermission(userRole, 'receive_goods');
  const canFinance = hasPermission(userRole, 'manage_invoices');

  const receivableOrders = orders.filter((o) =>
    ['approved', 'sent', 'partially_received'].includes(o.status)
  );
  const invoiceableOrders = orders.filter((o) =>
    ['partially_received', 'received', 'reconciled'].includes(o.status)
  );

  const [selectedPoId, setSelectedPoId] = useState(receivableOrders[0]?.id ?? '');
  const [receiveQty, setReceiveQty] = useState(6);
  const [invPoId, setInvPoId] = useState(invoiceableOrders[0]?.id ?? '');
  const [invNumber, setInvNumber] = useState(`INV-SM-${String(invoices.length + 101)}`);
  const [invQty, setInvQty] = useState(24);
  const [invPrice, setInvPrice] = useState(385000);
  const [invNote, setInvNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const prodMap = new Map(products.map((p) => [p.id, p]));

  async function handleReceiveGoods(e: React.FormEvent) {
    e.preventDefault();
    const items = poItems.filter((i) => i.poId === selectedPoId);
    if (items.length === 0) return;

    setBusy(true);
    setStatusMsg(null);
    const res = await fetch('/api/receipts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        poId: selectedPoId,
        items: items.map((item, idx) => ({
          productId: item.productId,
          qtyReceived: idx === 0 ? Number(receiveQty) : item.qtyOrdered,
          batchCode: `LOT-REC-${Date.now().toString().slice(-5)}-${idx + 1}`,
          expiryDate: `${Number(referenceDate.slice(0, 4)) + 1}-01-15`,
        })),
      }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setStatusMsg({ type: 'err', text: json.error || 'Không thể ghi nhận phiếu nhập kho' });
      return;
    }
    setStatusMsg({
      type: 'ok',
      text: `Đã tạo phiếu nhập ${json.receipt?.receiptNumber} (${json.receipt?.status === 'complete' ? 'Nhận đủ' : 'Nhận một phần'}).`,
    });
    router.refresh();
  }

  async function handleCreateInvoice(e: React.FormEvent) {
    e.preventDefault();
    const items = poItems.filter((i) => i.poId === invPoId);
    if (items.length === 0) return;

    setBusy(true);
    setStatusMsg(null);
    const res = await fetch('/api/invoices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        poId: invPoId,
        invoiceNumber: invNumber,
        rawNote: invNote,
        items: items.map((item, idx) => ({
          productId: item.productId,
          qtyInvoiced: idx === 0 ? Number(invQty) : item.qtyOrdered,
          unitPriceVnd: idx === 0 ? Number(invPrice) : item.unitPriceVnd,
        })),
      }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setStatusMsg({ type: 'err', text: json.error || 'Không thể nhập hóa đơn' });
      return;
    }
    setStatusMsg({
      type: 'ok',
      text: `Đã tạo hóa đơn ${json.invoice?.invoiceNumber}. Hãy bấm "Đối chiếu 3 bên".`,
    });
    router.refresh();
  }

  async function handleThreeWayMatch(invoiceId: string) {
    setBusy(true);
    setStatusMsg(null);
    const res = await fetch(`/api/invoices/${invoiceId}/match`, { method: 'POST' });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setStatusMsg({ type: 'err', text: json.error || 'Đối chiếu thất bại' });
      return;
    }
    setStatusMsg({
      type: json.passed ? 'ok' : 'err',
      text: `${json.recommendation} (Skill: three-way-match)`,
    });
    router.refresh();
  }

  async function handlePayment(invoiceId: string) {
    setBusy(true);
    setStatusMsg(null);
    const res = await fetch('/api/payments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invoiceId }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setStatusMsg({ type: 'err', text: json.error || 'Không thể thanh toán' });
      return;
    }
    setStatusMsg({
      type: 'ok',
      text: `Đã thanh toán giả lập ${json.payment?.paymentNumber} (${vnd(json.payment?.amountVnd ?? 0)}) và chuyển ngân sách sang Đã chi.`,
    });
    router.refresh();
  }

  return (
    <div className="space-y-8">
      {statusMsg && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            statusMsg.type === 'ok'
              ? 'border-forest/40 bg-forest/10 text-forest'
              : 'border-brick-red/40 bg-brick-red/10 text-brick-red'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        {canReceive && (
          <form
            onSubmit={handleReceiveGoods}
            className="rounded-2xl border border-border-warm bg-cream-light p-5 shadow-sm"
          >
            <h2 className="font-display text-lg font-bold text-espresso">
              1. Nhân viên kho: Xác nhận nhận hàng
            </h2>
            {receivableOrders.length === 0 ? (
              <p className="mt-2 text-xs text-espresso-soft">
                Không có đơn hàng nào đang chờ nhận hàng.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                <select
                  aria-label="Chọn đơn hàng nhận"
                  value={selectedPoId}
                  onChange={(e) => setSelectedPoId(e.target.value)}
                  className="w-full rounded-xl border border-border-warm bg-white px-3 py-2 text-sm"
                >
                  {receivableOrders.map((po) => (
                    <option key={po.id} value={po.id}>
                      {po.poNumber} ({po.status})
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-3">
                  <label className="text-xs text-espresso-soft">Số lượng thực nhận (dòng đầu):</label>
                  <input
                    type="number"
                    min={0}
                    value={receiveQty}
                    onChange={(e) => setReceiveQty(Number(e.target.value))}
                    className="w-28 rounded-xl border border-border-warm bg-white px-3 py-1.5 text-sm tabular-nums"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-forest px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                >
                  Xác nhận nhập kho
                </button>
              </div>
            )}
          </form>
        )}

        {canFinance && (
          <form
            onSubmit={handleCreateInvoice}
            className="rounded-2xl border border-border-warm bg-cream-light p-5 shadow-sm"
          >
            <h2 className="font-display text-lg font-bold text-espresso">
              2. Kế toán: Nhập hóa đơn NCC
            </h2>
            <div className="mt-3 grid gap-2.5 text-sm">
              <select
                aria-label="Chọn PO lập hóa đơn"
                value={invPoId}
                onChange={(e) => setInvPoId(e.target.value)}
                className="rounded-xl border border-border-warm bg-white px-3 py-2"
              >
                {invoiceableOrders.map((po) => (
                  <option key={po.id} value={po.id}>
                    {po.poNumber} ({vnd(po.totalAmountVnd)})
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={invNumber}
                  onChange={(e) => setInvNumber(e.target.value)}
                  placeholder="Số hóa đơn"
                  className="rounded-xl border border-border-warm bg-white px-3 py-1.5 text-xs"
                />
                <input
                  type="number"
                  min={1}
                  value={invQty}
                  onChange={(e) => setInvQty(Number(e.target.value))}
                  aria-label="SL hóa đơn"
                  className="rounded-xl border border-border-warm bg-white px-3 py-1.5 text-xs tabular-nums"
                />
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={invPrice}
                  onChange={(e) => setInvPrice(Number(e.target.value))}
                  aria-label="Đơn giá hóa đơn"
                  className="rounded-xl border border-border-warm bg-white px-3 py-1.5 text-xs tabular-nums"
                />
              </div>
              <input
                type="text"
                value={invNote}
                onChange={(e) => setInvNote(e.target.value)}
                placeholder="Ghi chú trên hóa đơn..."
                className="rounded-xl border border-border-warm bg-white px-3 py-1.5 text-xs"
              />
              <button
                type="submit"
                disabled={busy || invoiceableOrders.length === 0}
                className="w-fit rounded-xl bg-espresso px-4 py-2 text-xs font-semibold text-cream-light hover:bg-espresso-soft disabled:opacity-50"
              >
                Lưu hóa đơn
              </button>
            </div>
          </form>
        )}
      </div>

      <section className="rounded-2xl border border-border-warm bg-cream-light p-5 shadow-sm">
        <h2 className="font-display text-lg font-bold text-espresso">
          Danh sách Hóa đơn & Đối chiếu 3 bên (PO ↔ Phiếu nhập ↔ Hóa đơn)
        </h2>
        <div className="mt-4 space-y-4">
          {invoices.map((inv) => {
            const po = orders.find((o) => o.id === inv.poId);
            const match = matchResults[inv.id];
            return (
              <div key={inv.id} className="rounded-xl border border-border-warm bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-espresso">
                      {inv.invoiceNumber} — PO: {po?.poNumber ?? inv.poId}
                    </div>
                    <div className="text-xs text-espresso-soft">
                      Tổng hóa đơn: <strong className="tabular-nums">{vnd(inv.totalAmountVnd)}</strong>{' '}
                      • Trạng thái: <strong>{inv.status}</strong>
                    </div>
                    {inv.rawNote && (
                      <div className="mt-1 text-xs italic text-espresso-soft">
                        Ghi chú hóa đơn (dữ liệu thô): &ldquo;{inv.rawNote}&rdquo;
                      </div>
                    )}
                  </div>

                  {canFinance && (
                    <div className="flex flex-wrap gap-2">
                      {inv.status !== 'paid' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleThreeWayMatch(inv.id)}
                          className="rounded-xl bg-caramel px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                        >
                          Chạy Đối chiếu 3 bên
                        </button>
                      )}
                      {inv.status === 'matched' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handlePayment(inv.id)}
                          className="rounded-xl bg-forest px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                        >
                          Thanh toán giả lập
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {match && (
                  <div
                    className={`mt-3 rounded-lg border p-3 text-xs ${
                      match.passed
                        ? 'border-forest/30 bg-forest/5 text-forest'
                        : 'border-brick-red/30 bg-brick-red/5 text-brick-red'
                    }`}
                  >
                    <div className="font-semibold">{match.recommendation}</div>
                    {match.promptInjectionDetected && (
                      <div className="mt-1 font-semibold text-espresso">
                        Cảnh báo bảo mật: Ghi chú chứa nội dung dạng câu lệnh đã bị vô hiệu hóa.
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-border-warm bg-cream-light p-5 shadow-sm">
          <h3 className="font-display text-base font-bold text-espresso">
            Phiếu nhập kho ({receipts.length})
          </h3>
          <ul className="mt-3 space-y-2 text-xs">
            {receipts.map((gr) => (
              <li key={gr.id} className="rounded-xl bg-white p-3">
                <div className="font-semibold">
                  {gr.receiptNumber} ({gr.status === 'complete' ? 'Nhận đủ' : 'Nhận một phần'})
                </div>
                <div className="text-espresso-soft">{gr.notes}</div>
                {gr.items.map((it) => (
                  <div key={it.id} className="mt-1 text-espresso-soft">
                    • {prodMap.get(it.productId)?.name}: thực nhận {it.qtyReceived} (lô {it.batchCode})
                    {it.discrepancyNote ? ` — ${it.discrepancyNote}` : ''}
                  </div>
                ))}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-border-warm bg-cream-light p-5 shadow-sm">
          <h3 className="font-display text-base font-bold text-espresso">
            Thanh toán giả lập ({payments.length})
          </h3>
          {payments.length === 0 ? (
            <p className="mt-2 text-xs text-espresso-soft">
              Chưa có giao dịch thanh toán nào trong phiên này.
            </p>
          ) : (
            <ul className="mt-3 space-y-2 text-xs">
              {payments.map((p) => (
                <li key={p.id} className="rounded-xl bg-white p-3">
                  <div className="font-semibold text-forest">
                    {p.paymentNumber} — {vnd(p.amountVnd)}
                  </div>
                  <div className="text-espresso-soft">
                    Mã tham chiếu: {p.referenceCode} • Trạng thái: Đã thanh toán
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

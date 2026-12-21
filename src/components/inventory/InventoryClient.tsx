'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { hasPermission } from '@/lib/auth/permissions';
import type {
  InventoryItem,
  Product,
  Store,
  Supplier,
  SupplierProduct,
  UserRole,
} from '@/types/domain';

function vnd(n: number) {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(Math.round(n));
}

export default function InventoryClient({
  products,
  inventory,
  stores,
  suppliers,
  supplierProducts,
  userRole,
}: {
  products: Product[];
  inventory: InventoryItem[];
  stores: Store[];
  suppliers: Supplier[];
  supplierProducts: SupplierProduct[];
  userRole: UserRole;
}) {
  const router = useRouter();
  const canIssue = hasPermission(userRole, 'adjust_inventory');
  const [selectedProductId, setSelectedProductId] = useState(products[3]?.id ?? products[0]?.id ?? '');
  const [selectedStoreId, setSelectedStoreId] = useState(stores[0]?.id ?? '');
  const [qtyToIssue, setQtyToIssue] = useState(2);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const invMap = new Map(inventory.map((i) => [i.productId, i]));

  async function handleIssueFefo(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    const res = await fetch('/api/inventory/issue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId: selectedProductId,
        storeId: selectedStoreId,
        qtyToIssue: Number(qtyToIssue),
      }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: json.error || 'Không thể xuất kho FEFO' });
      return;
    }
    const batchCodes = (json.allocation?.allocations ?? [])
      .map((a: { batchCode: string; qtyAllocated: number }) => `${a.batchCode} (${a.qtyAllocated})`)
      .join(', ');
    setFeedback({
      type: 'ok',
      text: `Đã xuất kho FEFO thành công qua stock_movements: ${batchCodes}.`,
    });
    router.refresh();
  }

  return (
    <div className="space-y-8">
      {canIssue && (
        <form
          onSubmit={handleIssueFefo}
          className="rounded-2xl border border-border-warm bg-cream-light p-5 shadow-sm"
        >
          <h2 className="font-display text-lg font-bold text-espresso">
            Xuất kho cấp cửa hàng theo nguyên tắc FEFO (Hết hạn trước xuất trước)
          </h2>
          <div className="mt-4 grid gap-3 md:grid-cols-4">
            <select
              aria-label="Chọn mặt hàng xuất kho"
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="rounded-xl border border-border-warm bg-white px-3 py-2 text-sm"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Chọn cửa hàng nhận"
              value={selectedStoreId}
              onChange={(e) => setSelectedStoreId(e.target.value)}
              className="rounded-xl border border-border-warm bg-white px-3 py-2 text-sm"
            >
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              step={1}
              aria-label="Số lượng xuất"
              value={qtyToIssue}
              onChange={(e) => setQtyToIssue(Number(e.target.value))}
              className="rounded-xl border border-border-warm bg-white px-3 py-2 text-sm tabular-nums"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-forest px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              {busy ? 'Đang xuất FEFO...' : 'Xuất kho FEFO'}
            </button>
          </div>
          {feedback && (
            <p
              role="status"
              className={`mt-3 text-sm font-medium ${
                feedback.type === 'ok' ? 'text-forest' : 'text-brick-red'
              }`}
            >
              {feedback.text}
            </p>
          )}
        </form>
      )}

      <section className="overflow-x-auto rounded-2xl border border-border-warm bg-cream-light shadow-sm">
        <div className="border-b border-border-warm px-5 py-4">
          <h2 className="font-display text-lg font-bold text-espresso">
            Tồn kho trung tâm ({products.length} mặt hàng)
          </h2>
        </div>
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-border-warm bg-cream/60 text-xs text-espresso-soft">
              <th className="px-4 py-3">SKU / Tên hàng</th>
              <th className="px-4 py-3">Nhóm</th>
              <th className="px-4 py-3">Bảo quản</th>
              <th className="px-4 py-3 text-right">Tồn kho</th>
              <th className="px-4 py-3 text-right">Đang về</th>
              <th className="px-4 py-3 text-right">HSD chuẩn</th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => {
              const inv = invMap.get(p.id);
              return (
                <tr key={p.id} className="border-b border-border-warm/50">
                  <td className="px-4 py-2.5">
                    <div className="font-semibold text-espresso">{p.name}</div>
                    <div className="text-xs text-espresso-soft">
                      {p.sku} • {p.packUnit}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-espresso-soft">{p.category}</td>
                  <td className="px-4 py-2.5 text-xs text-espresso-soft">{p.storageTemp}</td>
                  <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                    {inv?.qtyOnHand ?? 0} {p.packUnit}
                  </td>
                  <td className="px-4 py-2.5 text-right text-caramel tabular-nums">
                    {inv?.qtyOnOrder ?? 0}
                  </td>
                  <td className="px-4 py-2.5 text-right text-xs tabular-nums">
                    {p.shelfLifeDays} ngày
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="overflow-x-auto rounded-2xl border border-border-warm bg-cream-light shadow-sm">
        <div className="border-b border-border-warm px-5 py-4">
          <h2 className="font-display text-lg font-bold text-espresso">
            Danh sách Nhà cung cấp ({suppliers.length} đối tác)
          </h2>
        </div>
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-border-warm bg-cream/60 text-xs text-espresso-soft">
              <th className="px-4 py-3">Mã / Tên NCC</th>
              <th className="px-4 py-3">Chuyên môn</th>
              <th className="px-4 py-3 text-right">Giao hàng</th>
              <th className="px-4 py-3 text-right">Đúng hạn</th>
              <th className="px-4 py-3 text-right">Số mặt hàng</th>
              <th className="px-4 py-3 text-right">Giá từ</th>
            </tr>
          </thead>
          <tbody>
            {suppliers.map((s) => {
              const offers = supplierProducts.filter((sp) => sp.supplierId === s.id);
              const minPrice =
                offers.length > 0 ? Math.min(...offers.map((o) => o.unitPriceVnd)) : 0;
              return (
                <tr key={s.id} className="border-b border-border-warm/50">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-espresso">{s.name}</div>
                    <div className="text-xs text-espresso-soft">{s.code}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-espresso-soft">{s.specialty}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{s.leadTimeDays} ngày</td>
                  <td className="px-4 py-3 text-right font-medium text-forest tabular-nums">
                    {Math.round(s.onTimeRate * 100)}%
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{offers.length}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{vnd(minPrice)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}

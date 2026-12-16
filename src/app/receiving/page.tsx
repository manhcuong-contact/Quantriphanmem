import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import AppShell from '@/components/layout/AppShell';
import ReceivingClient from '@/components/receiving/ReceivingClient';
import { getCurrentUser } from '@/lib/auth/session';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

async function ReceivingContent() {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/receiving');

  const { snap, finance } = await withServerErpStore(() => {
    const store = getServerErpStore();
    return { snap: store.getSnapshot(), finance: store.listReceivingAndFinance(user) };
  });

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border-warm bg-cream-light p-6 shadow-sm">
        <h1 className="font-display text-2xl font-bold text-espresso">
          Nhận hàng, Hóa đơn, Đối chiếu 3 bên & Thanh toán giả lập
        </h1>
        <p className="mt-1 text-sm text-espresso-soft">
          Tích hợp Kho (Phiếu nhập) ↔ Mua hàng (PO) ↔ Kế toán (Hóa đơn & Thanh toán). Dung sai mặc
          định: ±2% số lượng, ±1% đơn giá.
        </p>
      </div>

      <ReceivingClient
        orders={finance.purchaseOrders}
        poItems={finance.poItems}
        receipts={finance.goodsReceipts}
        invoices={finance.invoices}
        payments={finance.payments}
        matchResults={finance.matchResults}
        products={snap.products}
        userRole={user.role}
        referenceDate={snap.referenceDate}
      />
    </div>
  );
}

export default function ReceivingPage() {
  return (
    <AppShell activeHref="/receiving">
      <Suspense fallback={<div className="text-sm text-espresso-soft">Đang tải dữ liệu nhận hàng...</div>}>
        <ReceivingContent />
      </Suspense>
    </AppShell>
  );
}

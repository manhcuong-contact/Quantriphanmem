import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import AppShell from '@/components/layout/AppShell';
import WasteClient from '@/components/waste/WasteClient';
import { getCurrentUser } from '@/lib/auth/session';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

async function WasteContent() {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/waste');

  const snap = await withServerErpStore(() =>
    getServerErpStore().listInventorySnapshot(user)
  );

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border-warm bg-cream-light p-6 shadow-sm">
        <h1 className="font-display text-2xl font-bold text-espresso">
          Hạn sử dụng (FEFO) & Hao hụt
        </h1>
        <p className="mt-1 text-sm text-espresso-soft">
          Theo dõi các lô sữa tươi, trân châu, bánh sắp hết hạn trong vòng 7 ngày và ghi nhận hàng
          hủy để điều chỉnh lượng nhập.
        </p>
      </div>

      <WasteClient
        alerts={snap.expiringAlerts}
        wasteLogs={snap.wasteLogs}
        products={snap.products}
        userRole={user.role}
      />
    </div>
  );
}

export default function WastePage() {
  return (
    <AppShell activeHref="/waste">
      <Suspense fallback={<div className="text-sm text-espresso-soft">Đang tải dữ liệu hạn sử dụng...</div>}>
        <WasteContent />
      </Suspense>
    </AppShell>
  );
}

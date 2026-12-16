import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import InventoryClient from '@/components/inventory/InventoryClient';
import AppShell from '@/components/layout/AppShell';
import { hasPermission } from '@/lib/auth/permissions';
import { getCurrentUser } from '@/lib/auth/session';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

async function InventoryContent() {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/inventory');

  if (!hasPermission(user.role, 'view_inventory') && user.role !== 'admin') {
    return (
      <div className="rounded-2xl border border-brick-red/30 bg-cream-light p-6 text-sm text-brick-red">
        Vai trò của bạn không có quyền xem chi tiết kho hàng.
      </div>
    );
  }

  const snap = await withServerErpStore(() =>
    getServerErpStore().listInventorySnapshot(user)
  );

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border-warm bg-cream-light p-6 shadow-sm">
        <h1 className="font-display text-2xl font-bold text-espresso">
          Tồn kho Trung tâm & Nhà cung cấp
        </h1>
        <p className="mt-1 text-sm text-espresso-soft">
          Mọi biến động tồn kho đi qua <code>stock_movements</code> và xuất cấp cho 6 cửa hàng
          theo nguyên tắc FEFO (lô hết hạn sớm xuất trước).
        </p>
      </div>

      <InventoryClient
        products={snap.products}
        inventory={snap.inventory}
        stores={snap.stores}
        suppliers={snap.suppliers}
        supplierProducts={snap.supplierProducts}
        userRole={user.role}
      />
    </div>
  );
}

export default function InventoryPage() {
  return (
    <AppShell activeHref="/inventory">
      <Suspense fallback={<div className="text-sm text-espresso-soft">Đang tải tồn kho...</div>}>
        <InventoryContent />
      </Suspense>
    </AppShell>
  );
}

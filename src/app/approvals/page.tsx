import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import ApprovalQueueClient from '@/components/approvals/ApprovalQueueClient';
import DirectorAssistantCard from '@/components/approvals/DirectorAssistantCard';
import AppShell from '@/components/layout/AppShell';
import { getCurrentUser } from '@/lib/auth/session';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

async function ApprovalsContent() {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/approvals');

  const { snap, pendingOrders } = await withServerErpStore(() => {
    const store = getServerErpStore();
    return {
      snap: store.getSnapshot(),
      pendingOrders: store
        .listOrders(user)
        .filter((o) => o.po.status === 'pending_approval' || o.po.status === 'needs_human'),
    };
  });

  const departmentsMap = Object.fromEntries(snap.departments.map((d) => [d.id, d.name]));
  const suppliersMap = Object.fromEntries(snap.suppliers.map((s) => [s.id, s.name]));

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border-warm bg-cream-light p-6 shadow-sm">
        <h1 className="font-display text-2xl font-bold text-espresso">
          Hộp duyệt của Giám đốc
        </h1>
        <p className="mt-1 text-sm text-espresso-soft">
          Mỗi lần duyệt thực hiện kiểm tra phân quyền, chống tự duyệt, kiểm và giữ ngân sách trong
          một transaction duy nhất.
        </p>
      </div>

      <DirectorAssistantCard
        orders={pendingOrders.map((o) => ({ id: o.po.id, poNumber: o.po.poNumber }))}
        userRole={user.role}
      />

      <ApprovalQueueClient
        pendingOrders={pendingOrders}
        budgets={snap.budgets}
        departmentsMap={departmentsMap}
        suppliersMap={suppliersMap}
        currentUserId={user.id}
        currentUserRole={user.role}
      />
    </div>
  );
}

export default function ApprovalsPage() {
  return (
    <AppShell activeHref="/approvals">
      <Suspense fallback={<div className="text-sm text-espresso-soft">Đang tải hộp duyệt...</div>}>
        <ApprovalsContent />
      </Suspense>
    </AppShell>
  );
}

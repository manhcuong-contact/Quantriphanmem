import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import BudgetsClient from '@/components/budgets/BudgetsClient';
import AppShell from '@/components/layout/AppShell';
import { hasPermission } from '@/lib/auth/permissions';
import { getCurrentUser } from '@/lib/auth/session';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

async function BudgetsContent() {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/budgets');

  if (!hasPermission(user.role, 'view_budgets')) {
    return (
      <div className="rounded-2xl border border-brick-red/30 bg-cream-light p-6 text-sm text-brick-red">
        Vai trò của bạn không có quyền xem quản lý ngân sách.
      </div>
    );
  }

  const { snap, budgets } = await withServerErpStore(() => {
    const store = getServerErpStore();
    return { snap: store.getSnapshot(), budgets: store.listBudgets(user) };
  });
  const departmentsMap = Object.fromEntries(snap.departments.map((d) => [d.id, d.name]));

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border-warm bg-cream-light p-6 shadow-sm">
        <h1 className="font-display text-2xl font-bold text-espresso">
          Ngân sách Phòng ban (Tháng hiện tại & Tháng sau)
        </h1>
        <p className="mt-1 text-sm text-espresso-soft">
          Ngân sách khả dụng = Phân bổ − Đã giữ − Đã chi. Chỉ Kế toán hoặc Quản trị mới có quyền
          cập nhật hạn mức phân bổ.
        </p>
      </div>

      <BudgetsClient budgets={budgets} departmentsMap={departmentsMap} userRole={user.role} />
    </div>
  );
}

export default function BudgetsPage() {
  return (
    <AppShell activeHref="/budgets">
      <Suspense fallback={<div className="text-sm text-espresso-soft">Đang tải ngân sách...</div>}>
        <BudgetsContent />
      </Suspense>
    </AppShell>
  );
}

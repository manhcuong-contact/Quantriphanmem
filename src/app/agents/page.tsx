import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import AgentWorkbench from '@/components/agents/AgentWorkbench';
import AppShell from '@/components/layout/AppShell';
import { hasPermission } from '@/lib/auth/permissions';
import { getCurrentUser } from '@/lib/auth/session';

async function AgentsContent() {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/agents');

  if (!hasPermission(user.role, 'run_agents')) {
    return (
      <div className="rounded-2xl border border-brick-red/30 bg-cream-light p-6 text-sm text-brick-red">
        Chỉ <strong>Nhân viên mua hàng</strong> hoặc <strong>Quản trị</strong> mới được phép
        chạy luồng AI Agent tạo đề xuất nhập hàng.
      </div>
    );
  }

  return <AgentWorkbench />;
}

export default function AgentsPage() {
  return (
    <AppShell activeHref="/agents">
      <Suspense fallback={<div className="text-sm text-espresso-soft">Đang tải bảng AI Agent...</div>}>
        <AgentsContent />
      </Suspense>
    </AppShell>
  );
}

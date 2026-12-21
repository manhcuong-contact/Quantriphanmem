import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import AppShell from '@/components/layout/AppShell';
import { ROLE_LABELS, hasPermission } from '@/lib/auth/permissions';
import { getCurrentUser } from '@/lib/auth/session';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

async function AuditContent() {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/audit');

  if (!hasPermission(user.role, 'view_audit')) {
    return (
      <div className="rounded-2xl border border-brick-red/30 bg-cream-light p-6 text-sm text-brick-red">
        Kế toán, Giám đốc, Quản trị và Điều phối vận hành mới có quyền xem nhật ký kiểm toán.
      </div>
    );
  }

  const { logs, userMap } = await withServerErpStore(() => {
    const store = getServerErpStore();
    return {
      logs: store.listAuditLogs(user),
      userMap: new Map(store.getSnapshot().users.map((u) => [u.id, u.fullName])),
    };
  });
  userMap.set(user.id, user.fullName);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border-warm bg-cream-light p-6 shadow-sm">
        <h1 className="font-display text-2xl font-bold text-espresso">
          Nhật ký Kiểm toán (Append-only Audit Logs)
        </h1>
        <p className="mt-1 text-sm text-espresso-soft">
          Mọi hành động tạo đơn, duyệt, hủy, điều chỉnh ngân sách và đặt lại demo đều được ghi
          nhận bất biến (không sửa, không xóa ở mức database).
        </p>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-border-warm bg-cream-light shadow-sm">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-border-warm bg-cream/60 text-xs text-espresso-soft">
              <th className="px-4 py-3">Thời gian</th>
              <th className="px-4 py-3">Người thực hiện</th>
              <th className="px-4 py-3">Hành động</th>
              <th className="px-4 py-3">Đối tượng</th>
              <th className="px-4 py-3">Dữ liệu mới</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr key={log.id} className="border-b border-border-warm/50">
                <td className="px-4 py-3 text-xs tabular-nums text-espresso-soft">
                  {log.createdAt.slice(0, 19).replace('T', ' ')}
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium text-espresso">
                    {userMap.get(log.actorId) ?? log.actorId}
                  </div>
                  <div className="text-xs text-espresso-soft">{ROLE_LABELS[log.actorRole]}</div>
                </td>
                <td className="px-4 py-3">
                  <span className="rounded bg-espresso/10 px-2 py-0.5 text-xs font-semibold text-espresso">
                    {log.action}
                  </span>
                </td>
                <td className="px-4 py-3 text-xs text-espresso-soft">
                  {log.entityType} ({log.entityId.slice(0, 8)})
                </td>
                <td className="px-4 py-3 font-mono text-xs text-espresso-soft">
                  {log.newData ? JSON.stringify(log.newData) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function AuditPage() {
  return (
    <AppShell activeHref="/audit">
      <Suspense fallback={<div className="text-sm text-espresso-soft">Đang tải nhật ký...</div>}>
        <AuditContent />
      </Suspense>
    </AppShell>
  );
}

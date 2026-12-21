'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { hasPermission } from '@/lib/auth/permissions';
import type { Budget, UserRole } from '@/types/domain';

function vnd(n: number) {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(Math.round(n));
}

export default function BudgetsClient({
  budgets,
  departmentsMap,
  userRole,
}: {
  budgets: Budget[];
  departmentsMap: Record<string, string>;
  userRole: UserRole;
}) {
  const router = useRouter();
  const canManage = hasPermission(userRole, 'manage_budgets');
  const [inputs, setInputs] = useState<Record<string, number>>(
    Object.fromEntries(budgets.map((b) => [b.id, b.allocatedVnd]))
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  async function handleSave(budgetId: string) {
    setBusyId(budgetId);
    setStatusMsg(null);
    const res = await fetch('/api/budgets', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ budgetId, allocatedVnd: Number(inputs[budgetId]) }),
    });
    const json = await res.json();
    setBusyId(null);
    if (!res.ok) {
      setStatusMsg({ type: 'err', text: json.error || 'Không thể cập nhật ngân sách' });
      return;
    }
    setStatusMsg({ type: 'ok', text: 'Đã cập nhật hạn mức ngân sách và ghi nhật ký kiểm toán.' });
    router.refresh();
  }

  return (
    <div className="space-y-4">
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

      <div className="grid gap-5 md:grid-cols-2">
        {budgets.map((b) => {
          const available = b.allocatedVnd - b.reservedVnd - b.spentVnd;
          const usedPct =
            b.allocatedVnd > 0
              ? Math.min(100, Math.round(((b.reservedVnd + b.spentVnd) / b.allocatedVnd) * 100))
              : 0;

          return (
            <div
              key={b.id}
              className="rounded-2xl border border-border-warm bg-cream-light p-5 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-espresso">
                  {departmentsMap[b.departmentId] ?? b.departmentId}
                </h2>
                <span className="rounded-full bg-espresso px-2.5 py-0.5 text-xs font-semibold text-cream-light">
                  Tháng {b.fiscalMonth}
                </span>
              </div>

              <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-cream">
                <div
                  className={`h-full ${usedPct >= 90 ? 'bg-brick-red' : 'bg-forest'}`}
                  style={{ width: `${usedPct}%` }}
                />
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-2 text-xs tabular-nums">
                <div className="rounded-lg bg-white p-2.5">
                  <dt className="text-espresso-soft">Phân bổ</dt>
                  <dd className="mt-0.5 text-sm font-bold">{vnd(b.allocatedVnd)}</dd>
                </div>
                <div className="rounded-lg bg-white p-2.5">
                  <dt className="text-espresso-soft">Khả dụng</dt>
                  <dd className="mt-0.5 text-sm font-bold text-forest">{vnd(available)}</dd>
                </div>
                <div className="rounded-lg bg-white p-2.5">
                  <dt className="text-espresso-soft">Đã giữ (chờ chi)</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-caramel">
                    {vnd(b.reservedVnd)}
                  </dd>
                </div>
                <div className="rounded-lg bg-white p-2.5">
                  <dt className="text-espresso-soft">Đã chi</dt>
                  <dd className="mt-0.5 text-sm font-semibold">{vnd(b.spentVnd)}</dd>
                </div>
              </dl>

              {canManage && (
                <div className="mt-4 flex items-center gap-2 border-t border-border-warm/60 pt-3">
                  <input
                    type="number"
                    step={1000000}
                    min={b.reservedVnd + b.spentVnd}
                    aria-label={`Điều chỉnh phân bổ ${b.fiscalMonth}`}
                    value={inputs[b.id] ?? b.allocatedVnd}
                    onChange={(e) =>
                      setInputs((prev) => ({ ...prev, [b.id]: Number(e.target.value) }))
                    }
                    className="w-full rounded-xl border border-border-warm bg-white px-3 py-1.5 text-sm tabular-nums"
                  />
                  <button
                    type="button"
                    disabled={busyId === b.id}
                    onClick={() => handleSave(b.id)}
                    className="shrink-0 rounded-xl bg-espresso px-3.5 py-1.5 text-xs font-semibold text-cream-light hover:bg-espresso-soft disabled:opacity-50"
                  >
                    Cập nhật
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

import Link from 'next/link';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { hasPermission } from '@/lib/auth/permissions';
import { getCurrentUser } from '@/lib/auth/session';
import { ResetDemoButton } from './SessionControls';

const NAV_ITEMS = [
  { href: '/office', label: 'Văn phòng 3D' },
  { href: '/dashboard', label: 'Tổng quan KPI' },
  { href: '/inventory', label: 'Tồn kho & NCC' },
  { href: '/orders', label: 'Đơn hàng' },
  { href: '/receiving', label: 'Nhận & Hóa đơn' },
  { href: '/waste', label: 'Hạn sử dụng' },
  { href: '/budgets', label: 'Ngân sách' },
  { href: '/audit', label: 'Kiểm toán' },
];

async function HeaderSessionInfo() {
  await connection();
  const user = await getCurrentUser();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="rounded-lg bg-espresso-soft px-2.5 py-1 text-xs font-medium text-cream-light">
        Chế độ Tự động hóa toàn trình
      </span>
      {user && hasPermission(user.role, 'reset_demo_data') && <ResetDemoButton />}
    </div>
  );
}

export default function AppShell({
  activeHref,
  children,
}: {
  activeHref?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-cream">
      <header className="border-b border-border-warm bg-espresso text-cream-light">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5">
          <div className="flex flex-wrap items-center gap-6">
            <Link href="/office" className="font-display text-xl font-bold tracking-tight">
              MC Operations
            </Link>
            <nav aria-label="Điều hướng chính" className="flex flex-wrap gap-3 text-sm">
              {NAV_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-lg px-2.5 py-1 transition ${
                    activeHref === item.href
                      ? 'bg-espresso-soft font-semibold text-white'
                      : 'text-cream/85 hover:bg-espresso-soft/60 hover:text-white'
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>

          <Suspense fallback={<span className="text-xs opacity-70">Đang kiểm tra phiên...</span>}>
            <HeaderSessionInfo />
          </Suspense>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}

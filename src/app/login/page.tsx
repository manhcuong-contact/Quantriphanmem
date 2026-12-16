import Link from 'next/link';
import { Suspense } from 'react';
import LoginSelector from '@/components/auth/LoginSelector';
import { isDemoLoginEnabled } from '@/lib/auth/mode';

export default function LoginPage() {
  return (
    <div className="min-h-screen bg-cream">
      <header className="border-b border-border-warm bg-espresso text-cream-light">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <Link href="/" className="font-display text-xl font-bold">
            MC Coffe
          </Link>
          <Link href="/" className="text-sm opacity-85 hover:opacity-100">
            Về trang giới thiệu
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-10">
        <div className="rounded-2xl border border-border-warm bg-cream-light p-6 shadow-sm">
          <h1 className="font-display text-2xl font-bold text-espresso">
            Vào văn phòng điều hành MC Coffe
          </h1>
          <p className="mt-1 text-sm text-espresso-soft">
            Gửi yêu cầu cho các AI Agent, theo dõi quá trình làm việc và duyệt các bước quan trọng.
          </p>
        </div>

        <Suspense fallback={<div className="text-sm text-espresso-soft">Đang tải biểu mẫu đăng nhập...</div>}>
          <LoginSelector demoLoginEnabled={isDemoLoginEnabled()} />
        </Suspense>
      </main>
    </div>
  );
}

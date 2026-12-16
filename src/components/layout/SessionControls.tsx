'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function LogoutButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogout() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) {
        const result = await response.json();
        setError(result.error || 'Không thể đăng xuất.');
        return;
      }
      router.push('/login');
      router.refresh();
    } catch {
      setError('Không thể kết nối máy chủ để đăng xuất.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      {error && <span role="alert" className="text-xs text-red-200">{error}</span>}
      <button
        type="button"
        onClick={handleLogout}
        disabled={loading}
        className="rounded-lg border border-cream/30 px-2.5 py-1 text-xs font-medium text-cream-light transition hover:bg-espresso-soft disabled:opacity-50"
      >
        {loading ? 'Đang thoát...' : 'Đăng xuất'}
      </button>
    </div>
  );
}

export function ResetDemoButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleReset() {
    setLoading(true);
    const res = await fetch('/api/admin/reset', { method: 'POST' });
    setLoading(false);
    if (res.ok) {
      router.refresh();
    }
  }

  return (
    <button
      type="button"
      onClick={handleReset}
      disabled={loading}
      className="rounded-lg bg-caramel px-2.5 py-1 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
    >
      {loading ? 'Đang đặt lại...' : 'Đặt lại dữ liệu demo'}
    </button>
  );
}

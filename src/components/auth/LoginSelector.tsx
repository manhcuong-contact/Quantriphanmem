'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';

function getSafeNextPath(value: string | null): string {
  if (!value) return '/office';

  try {
    const target = new URL(value, 'http://localhost');
    if (target.origin !== 'http://localhost' || target.pathname === '/login') {
      return '/office';
    }
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return '/office';
  }
}

export default function LoginSelector({
  demoLoginEnabled,
}: {
  demoLoginEnabled: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = getSafeNextPath(searchParams.get('next'));
  const needsOperatorSession = searchParams.get('reason') === 'operator';
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  async function login(credentials: { email?: string; password?: string }) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(credentials),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Không thể vào văn phòng điều hành.');
        return;
      }
      router.push(nextPath);
      router.refresh();
    } catch {
      setError('Không thể kết nối máy chủ đăng nhập.');
    } finally {
      setLoading(false);
    }
  }

  async function submitCredentials(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await login({ email, password });
  }

  return (
    <div className="space-y-5">
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-brick-red/40 bg-brick-red/10 px-4 py-3 text-sm text-brick-red"
        >
          {error}
        </div>
      )}
      <div className="rounded-2xl border border-border-warm bg-white p-5">
        {needsOperatorSession && (
          <p role="status" className="mb-4 rounded-xl border border-caramel/40 bg-caramel/10 px-4 py-3 text-sm text-espresso">
            Phiên hiện tại đã hết hạn hoặc không đủ quyền. Đăng nhập lại bằng tài khoản điều hành; đề xuất đang chờ duyệt sẽ được giữ lại.
          </p>
        )}
        <p className="text-sm leading-6 text-espresso-soft">
          Một tài khoản điều hành duy nhất để gửi yêu cầu, theo dõi các Agent và duyệt PO. Các Agent
          kho, mua hàng và kế toán tự phối hợp; bạn không cần đổi qua lại giữa năm tài khoản.
        </p>
        {demoLoginEnabled ? (
          <button
            type="button"
            onClick={() => login({})}
            disabled={loading}
            className="mt-5 w-full rounded-xl bg-espresso px-4 py-3 text-sm font-semibold text-cream-light transition hover:bg-espresso-soft disabled:opacity-50 sm:w-auto"
          >
            {loading ? 'Đang mở văn phòng...' : 'Vào văn phòng MC Coffe'}
          </button>
        ) : (
          <form onSubmit={submitCredentials} className="mt-5 grid max-w-md gap-4">
            <label className="grid gap-1.5 text-sm font-medium text-espresso">
              Email điều hành
              <input
                type="email"
                name="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="rounded-xl border border-border-warm bg-white px-3 py-2.5 font-normal"
              />
            </label>
            <label className="grid gap-1.5 text-sm font-medium text-espresso">
              Mật khẩu
              <input
                type="password"
                name="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="rounded-xl border border-border-warm bg-white px-3 py-2.5 font-normal"
              />
            </label>
            <button
              type="submit"
              disabled={loading}
              className="rounded-xl bg-espresso px-4 py-3 text-sm font-semibold text-cream-light transition hover:bg-espresso-soft disabled:opacity-50 sm:w-fit"
            >
              {loading ? 'Đang xác thực...' : 'Đăng nhập'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

'use client';

import { useState } from 'react';
import type { DirectorBriefingResult } from '@/lib/agents/director-assistant';
import { hasPermission } from '@/lib/auth/permissions';
import type { UserRole } from '@/types/domain';

export default function DirectorAssistantCard({
  orders,
  userRole,
}: {
  orders: { id: string; poNumber: string }[];
  userRole: UserRole;
}) {
  const canUse = hasPermission(userRole, 'use_director_assistant');
  const [poId, setPoId] = useState(orders[0]?.id ?? '');
  const [question, setQuestion] = useState('Tóm tắt rủi ro, ngân sách và phương án thay thế của đơn này.');
  const [mode, setMode] = useState<'demo' | 'gemini'>('demo');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [brief, setBrief] = useState<DirectorBriefingResult | null>(null);

  if (!canUse || orders.length === 0) return null;

  async function handleAsk(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const res = await fetch('/api/assistant/brief', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ poId, question, mode }),
    });
    const json = await res.json();
    setLoading(false);
    if (!res.ok) {
      setError(json.error || 'Không thể gọi Trợ lý Giám đốc');
      return;
    }
    setBrief(json as DirectorBriefingResult);
  }

  return (
    <section className="rounded-2xl border border-forest/30 bg-cream-light p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-bold text-espresso">
          Trợ lý Giám đốc (Chỉ đọc dữ liệu — Nạp skill director-briefing)
        </h2>
        <span className="rounded-full bg-forest/15 px-2.5 py-0.5 text-xs font-semibold text-forest">
          Không có quyền duyệt/thanh toán
        </span>
      </div>

      <form onSubmit={handleAsk} className="mt-4 grid gap-3 md:grid-cols-4">
        <select
          aria-label="Chọn đơn hàng cần tóm tắt"
          value={poId}
          onChange={(e) => setPoId(e.target.value)}
          className="rounded-xl border border-border-warm bg-white px-3 py-2 text-sm"
        >
          {orders.map((o) => (
            <option key={o.id} value={o.id}>
              {o.poNumber}
            </option>
          ))}
        </select>
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Đặt câu hỏi dựa trên dữ liệu đơn..."
          className="rounded-xl border border-border-warm bg-white px-3 py-2 text-sm md:col-span-2"
        />
        <div className="flex gap-2">
          <select
            aria-label="Chế độ Trợ lý"
            value={mode}
            onChange={(e) => setMode(e.target.value as 'demo' | 'gemini')}
            className="rounded-xl border border-border-warm bg-white px-2.5 py-2 text-xs"
          >
            <option value="demo">Demo 0đ</option>
            <option value="gemini">Gemini</option>
          </select>
          <button
            type="submit"
            disabled={loading}
            className="flex-1 rounded-xl bg-espresso px-4 py-2 text-xs font-semibold text-cream-light hover:bg-espresso-soft disabled:opacity-50"
          >
            {loading ? 'Đang tóm tắt...' : 'Hỏi Trợ lý'}
          </button>
        </div>
      </form>

      {error && <p className="mt-2 text-xs font-medium text-brick-red">{error}</p>}

      {brief && (
        <div className="mt-4 space-y-2 rounded-xl border border-border-warm bg-white p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-espresso">
              Tóm tắt {brief.poNumber} ({brief.modeUsed === 'demo' ? 'Dữ liệu mẫu' : 'Gemini'})
            </span>
            {brief.skillsUsed.map((s) => (
              <span
                key={s.skillName}
                className="rounded bg-forest/10 px-2 py-0.5 text-xs font-semibold text-forest"
              >
                Skill: {s.skillName} v{s.version}
              </span>
            ))}
          </div>
          <p className="text-espresso-soft">{brief.directAnswer}</p>
          <div className="grid gap-3 pt-2 md:grid-cols-2">
            <div className="rounded-lg bg-cream/60 p-3 text-xs">
              <strong>Rủi ro:</strong>
              <ul className="mt-1 list-disc pl-4">
                {brief.risks.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-lg bg-cream/60 p-3 text-xs">
              <strong>Phương án thay thế:</strong>
              <ul className="mt-1 list-disc pl-4">
                {brief.alternatives.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { generateDirectorBriefing } from '@/lib/agents/director-assistant';
import { requireUserWithPermission } from '@/lib/auth/session';
import { handleApiError } from '@/lib/http/api-error';
import { checkAgentRateLimit } from '@/lib/rate-limit';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

const BriefRequestSchema = z.object({
  poId: z.string().min(1),
  question: z.string().max(500).optional(),
  mode: z.enum(['demo', 'gemini']).default('demo'),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireUserWithPermission('use_director_assistant');
    const rate = checkAgentRateLimit(`brief-${user.id}`, 20, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Thử lại sau ${rate.retryAfterSeconds} giây.` },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = BriefRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Dữ liệu yêu cầu tóm tắt không hợp lệ' },
        { status: 400 }
      );
    }

    const { order, seed } = await withServerErpStore(() => {
      const store = getServerErpStore();
      return {
        order: store.getOrderDetail(user, parsed.data.poId),
        seed: store.getSnapshot(),
      };
    });
    if (!order) {
      return NextResponse.json({ error: 'Không tìm thấy đơn hàng.' }, { status: 404 });
    }

    const briefing = await generateDirectorBriefing({
      order,
      seed,
      question: parsed.data.question,
      mode: parsed.data.mode,
    });
    return NextResponse.json(briefing);
  } catch (err) {
    return handleApiError(err);
  }
}

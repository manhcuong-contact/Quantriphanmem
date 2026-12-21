import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { hasPermission } from '@/lib/auth/permissions';
import type { OfficeCharacterState } from '@/app/api/office/state/route';
import AppShell from '@/components/layout/AppShell';
import OfficeWorkspace from '@/components/office/OfficeWorkspace';
import { getCurrentUser } from '@/lib/auth/session';
import { getExpiringBatchesAlert } from '@/lib/procurement/fefo';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

async function OfficeContent() {
  await connection();
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/office');
  if (!hasPermission(user.role, 'run_agents')) {
    redirect('/login?next=/office&reason=operator');
  }

  const { snap, orders } = await withServerErpStore(() => {
    const store = getServerErpStore();
    return { snap: store.getSnapshot(), orders: store.listOrders(user) };
  });
  const alerts = getExpiringBatchesAlert(snap.productBatches, snap.referenceDate, 7);

  const allRuns = orders.flatMap((o) => o.agentRuns);
  const latestByAgent = new Map<string, (typeof allRuns)[number]>();
  for (const run of allRuns) {
    const prev = latestByAgent.get(run.agentName);
    if (!prev || run.createdAt >= prev.createdAt) {
      latestByAgent.set(run.agentName, run);
    }
  }

  const pendingApprovals = orders.filter((o) => o.po.status === 'pending_approval');
  const directorId = snap.users.find((candidate) => candidate.role === 'director')?.id;
  const approvedOrders = orders.filter(
    (o) =>
      o.po.approvedBy === directorId &&
      ['approved', 'sent', 'partially_received', 'received', 'reconciled', 'paid'].includes(
        o.po.status
      )
  );

  const buildChar = (
    id: OfficeCharacterState['id'],
    name: string,
    roleTitle: string,
    deskTitle: string,
    fallbackReason: string
  ): OfficeCharacterState => {
    if (id === 'director') {
      return {
        id,
        name,
        roleTitle,
        deskTitle,
        status:
          pendingApprovals.length > 0
            ? 'waiting_approval'
            : approvedOrders.length > 0
              ? 'completed'
              : 'waiting',
        activeSkill: pendingApprovals.length > 0 ? 'director-briefing' : null,
        inputSummary:
          pendingApprovals.length > 0
            ? `${pendingApprovals.length} đơn đang chờ AI Giám đốc duyệt`
            : 'Không có đơn chờ duyệt',
        outputSummary: approvedOrders[0]?.po.poNumber ?? 'Sẵn sàng phê duyệt',
        reasoning: pendingApprovals.length > 0
          ? 'Đề xuất đang chờ AI Giám đốc kiểm tra điều kiện ngân sách.'
          : approvedOrders.length > 0
            ? `AI Giám đốc đã duyệt ${approvedOrders[0].po.poNumber}.`
            : fallbackReason,
        confidence: 1,
        durationMs: 0,
        skillsUsed: [],
      };
    }

    const run =
      latestByAgent.get(id === 'auditor' ? 'three_way_match' : id) ?? latestByAgent.get(id);
    if (!run) {
      return {
        id,
        name,
        roleTitle,
        deskTitle,
        status: 'waiting',
        activeSkill: null,
        inputSummary: 'Đang trực tại bàn làm việc',
        outputSummary: 'Chờ kích hoạt luồng thu mua AI',
        reasoning: fallbackReason,
        confidence: null,
        durationMs: 0,
        skillsUsed: [],
      };
    }

    return {
      id,
      name,
      roleTitle,
      deskTitle,
      status: run.status,
      activeSkill: run.skillsUsed[0]?.skillName ?? null,
      inputSummary: run.inputSummary,
      outputSummary: JSON.stringify(run.outputJson),
      reasoning: run.reasoning,
      confidence: run.confidence,
      durationMs: run.durationMs,
      skillsUsed: run.skillsUsed,
    };
  };

  const initialCharacters: OfficeCharacterState[] = [
    buildChar(
      'forecast',
      'Minh',
      'Quản lý kho & Dự báo',
      'Bàn Dự báo (cạnh kệ kho)',
      'Theo dõi tồn kho trung tâm, điểm đặt hàng ROP và hạn sử dụng FEFO.'
    ),
    buildChar(
      'sourcing',
      'Lan',
      'Tìm nguồn cung',
      'Bàn Sourcing (bản đồ cà phê)',
      'Chấm điểm 6 nhà cung cấp theo giá, thời gian giao và độ tin cậy.'
    ),
    buildChar(
      'po_negotiation',
      'Hải',
      'Đặt hàng & PO',
      'Bàn Đặt hàng & RFQ',
      'Soạn email hỏi giá nháp tiếng Việt và lập đơn đặt hàng nháp.'
    ),
    buildChar(
      'auditor',
      'Hoa',
      'Kiểm soát ngân sách',
      'Bàn Kế toán & Kiểm soát',
      'Đối chiếu tổng đơn với ngân sách khả dụng và chứng từ 3 bên.'
    ),
    buildChar(
      'director',
      'Lan Anh',
      'AI Giám đốc',
      'Phòng Giám đốc AI (cửa sổ quầy pha chế)',
      'Tự động phê duyệt PO đạt ngân sách và quy tắc kiểm soát.'
    ),
  ];

  const expiredCount = alerts.filter((a) => a.severity === 'expired').length;
  const soonCount = alerts.filter((a) => a.severity === 'expiring_soon').length;
  const initialAiMode = process.env.GEMINI_API_KEY?.trim() ? 'gemini' : 'demo';

  return (
    <OfficeWorkspace
      initialAiMode={initialAiMode}
      initialCharacters={initialCharacters}
      initialShelfAlert={{
        expiredCount,
        soonCount,
        level: expiredCount > 0 ? 'red' : soonCount > 0 ? 'yellow' : 'green',
      }}
      initialApprovedCount={approvedOrders.length}
      initialPendingCount={pendingApprovals.length}
    />
  );
}

export default function OfficePage() {
  return (
    <AppShell activeHref="/office">
      <Suspense fallback={<div className="text-sm text-espresso-soft">Đang khởi tạo văn phòng 3D...</div>}>
        <OfficeContent />
      </Suspense>
    </AppShell>
  );
}

import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/session';
import { handleApiError } from '@/lib/http/api-error';
import { UnauthorizedError } from '@/lib/auth/permissions';
import { getExpiringBatchesAlert } from '@/lib/procurement/fefo';
import { getServerErpStore, withServerErpStore } from '@/lib/store/server-erp-store';

export type OfficeStationId = 'forecast' | 'sourcing' | 'po_negotiation' | 'auditor' | 'director';

export interface OfficeCharacterState {
  id: OfficeStationId;
  name: string;
  roleTitle: string;
  deskTitle: string;
  status: 'waiting' | 'running' | 'transferring' | 'completed' | 'error' | 'waiting_approval';
  activeSkill: string | null;
  inputSummary: string;
  outputSummary: string;
  reasoning: string;
  confidence: number | null;
  durationMs: number;
  skillsUsed: { skillName: string; version: string; loadedAt: string }[];
}

export async function GET() {
  await cookies();
  try {
    const user = await getCurrentUser();
    if (!user) throw new UnauthorizedError();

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

    const pendingApprovalOrders = orders.filter((o) => o.po.status === 'pending_approval');
    const directorId = snap.users.find((candidate) => candidate.role === 'director')?.id;
    const recentlyApprovedOrders = orders.filter(
      (o) =>
        o.po.approvedBy === directorId &&
        ['approved', 'sent', 'partially_received', 'received', 'reconciled', 'paid'].includes(
          o.po.status
        )
    );

    const mapStation = (
      id: OfficeStationId,
      name: string,
      roleTitle: string,
      deskTitle: string,
      defaultReasoning: string
    ): OfficeCharacterState => {
      if (id === 'director') {
        const hasPending = pendingApprovalOrders.length > 0;
        const latestPending = pendingApprovalOrders[0]?.po;
        const latestApproved = recentlyApprovedOrders[0]?.po;
        return {
          id,
          name,
          roleTitle,
          deskTitle,
          status: hasPending ? 'waiting_approval' : latestApproved ? 'completed' : 'waiting',
          activeSkill: hasPending ? 'director-briefing' : null,
          inputSummary: hasPending
            ? `${pendingApprovalOrders.length} đơn đang chờ AI Giám đốc duyệt`
            : 'Chưa có đơn chờ duyệt mới',
          outputSummary: latestPending
            ? `${latestPending.poNumber}: ${latestPending.totalAmountVnd.toLocaleString('vi-VN')} đ`
            : latestApproved
              ? `AI Giám đốc đã duyệt ${latestApproved.poNumber}`
              : 'Sẵn sàng phê duyệt',
          reasoning: hasPending
            ? `Đơn ${latestPending?.poNumber} đang chờ AI Giám đốc xem xét chính sách ngân sách.`
            : latestApproved
              ? `AI Giám đốc đã duyệt đơn ${latestApproved.poNumber} và giữ ngân sách.`
              : defaultReasoning,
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
          reasoning: defaultReasoning,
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

    const characters: OfficeCharacterState[] = [
      mapStation(
        'forecast',
        'Minh',
        'Quản lý kho & Dự báo',
        'Bàn Dự báo (cạnh kệ kho)',
        'Theo dõi tồn kho trung tâm, điểm đặt hàng ROP và hạn sử dụng FEFO.'
      ),
      mapStation(
        'sourcing',
        'Lan',
        'Tìm nguồn cung',
        'Bàn Sourcing (bản đồ cà phê)',
        'Chấm điểm 6 nhà cung cấp theo giá, thời gian giao và độ tin cậy.'
      ),
      mapStation(
        'po_negotiation',
        'Hải',
        'Đặt hàng & PO',
        'Bàn Đặt hàng & RFQ',
        'Soạn email hỏi giá nháp tiếng Việt và lập đơn đặt hàng nháp.'
      ),
      mapStation(
        'auditor',
        'Hoa',
        'Kiểm soát ngân sách',
        'Bàn Kế toán & Kiểm soát',
        'Đối chiếu tổng đơn với ngân sách khả dụng và chứng từ 3 bên.'
      ),
      mapStation(
        'director',
        'Lan Anh',
        'AI Giám đốc',
        'Phòng Giám đốc AI (cửa sổ quầy pha chế)',
        'Tự động phê duyệt PO đạt ngân sách và quy tắc kiểm soát.'
      ),
    ];

    const expiredCount = alerts.filter((a) => a.severity === 'expired').length;
    const soonCount = alerts.filter((a) => a.severity === 'expiring_soon').length;

    return NextResponse.json({
      referenceDate: snap.referenceDate,
      characters,
      shelfAlert: {
        expiredCount,
        soonCount,
        level: expiredCount > 0 ? 'red' : soonCount > 0 ? 'yellow' : 'green',
        alerts: alerts.slice(0, 5),
      },
      pendingApprovalsCount: pendingApprovalOrders.length,
      approvedCount: recentlyApprovedOrders.length,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { OfficeCharacterState, OfficeStationId } from '@/app/api/office/state/route';
import type { AutoPilotStep } from '@/app/api/workflow/autopilot/route';
import {
  buildOfficeRoute,
  OFFICE_ZONES,
  type CameraPreset,
  type LightingTimeOfDay,
  type ShelfAlertSummary,
} from './OfficeScene3D';

const LazyOfficeScene3D = dynamic(() => import('./OfficeScene3D'), {
  ssr: false,
  loading: () => null,
});

function hasWebGLSupport(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl'))
    );
  } catch {
    return false;
  }
}

const STATUS_BADGE: Record<OfficeCharacterState['status'], { text: string; cls: string }> = {
  waiting: { text: '✦ Sẵn sàng', cls: 'bg-forest text-white' },
  running: { text: '⚙ Đang xử lý', cls: 'bg-caramel text-white' },
  transferring: { text: '✉ Đang di chuyển', cls: 'bg-forest text-white' },
  completed: { text: '✓ Hoàn tất', cls: 'bg-forest text-white' },
  error: { text: '⚠ Cần xử lý', cls: 'bg-brick-red text-white' },
  waiting_approval: { text: '✍ Chờ duyệt', cls: 'bg-caramel text-white' },
};

const HOME_STATIONS: OfficeStationId[] = [
  'forecast',
  'sourcing',
  'po_negotiation',
  'auditor',
  'director',
];

const INITIAL_AGENT_LOCATIONS: Record<OfficeStationId, OfficeStationId> = {
  forecast: 'forecast',
  sourcing: 'sourcing',
  po_negotiation: 'po_negotiation',
  auditor: 'auditor',
  director: 'director',
};

const REQUEST_EXAMPLES = [
  {
    label: 'Kiểm tra tồn kho',
    request: 'Kiểm tra tồn kho và đề xuất nhập hàng định kỳ.',
  },
  {
    label: 'Đường trắng + ly giấy',
    request: 'Đề xuất nhập thêm đường cát trắng và ly giấy cho tháng này.',
  },
  {
    label: 'Tìm nguồn Matcha',
    request: 'Kiểm tra nguồn cung và đề xuất nhập thêm Matcha.',
  },
];

export default function OfficeWorkspace({
  initialAiMode,
  initialCharacters,
  initialShelfAlert,
  initialApprovedCount,
  initialPendingCount,
}: {
  initialAiMode: 'demo' | 'gemini';
  initialCharacters: OfficeCharacterState[];
  initialShelfAlert: ShelfAlertSummary;
  initialApprovedCount: number;
  initialPendingCount: number;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialZoneSlug = searchParams.get('zone');
  const matchedInitialZone = OFFICE_ZONES.find((z) => z.slug === initialZoneSlug);

  const [characters, setCharacters] = useState<OfficeCharacterState[]>(initialCharacters);
  const [characterPaths, setCharacterPaths] = useState<
    Partial<Record<OfficeStationId, [number, number, number][]>>
  >({});
  const agentLocationsRef = useRef<Record<OfficeStationId, OfficeStationId>>({
    ...INITIAL_AGENT_LOCATIONS,
  });
  const [shelfAlert, setShelfAlert] = useState<ShelfAlertSummary>(initialShelfAlert);
  const [approvedCount, setApprovedCount] = useState(initialApprovedCount);
  const [pendingCount, setPendingCount] = useState(initialPendingCount);

  const [selectedId, setSelectedId] = useState<OfficeStationId | null>(
    matchedInitialZone?.id ?? null
  );
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('overview');
  const [resetSignal, setResetSignal] = useState(0);
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [webglReady, setWebglReady] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [sceneProgress, setSceneProgress] = useState(15);
  const [lightingMode, setLightingMode] = useState<LightingTimeOfDay>('noon');
  const [fps, setFps] = useState<number | null>(null);

  const [showZonesPanel, setShowZonesPanel] = useState(true);
  const [showAgentsPanel, setShowAgentsPanel] = useState(true);
  const [showBottomBar, setShowBottomBar] = useState(true);

  const [requestText, setRequestText] = useState('');
  const [runningPipeline, setRunningPipeline] = useState(false);
  const [autopilotSteps, setAutopilotSteps] = useState<AutoPilotStep[]>([]);
  const [activeStepIndex, setActiveStepIndex] = useState<number>(-1);
  const [workflowPOId, setWorkflowPOId] = useState<string | null>(null);
  const [workflowApproved, setWorkflowApproved] = useState(false);
  const [transferPair, setTransferPair] = useState<{
    from: OfficeStationId;
    to: OfficeStationId;
  } | null>(null);
  const [activityLog, setActivityLog] = useState<string>(
    'Văn phòng MC Coffe sẵn sàng. Nhập yêu cầu thu mua để các Agent bắt đầu phối hợp.'
  );
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      const supported = hasWebGLSupport();
      setWebglReady(supported);
      if (!supported) setViewMode('2d');
      setReducedMotion(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      setIsMobile(window.innerWidth < 768);
    });

    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    const timer = window.setTimeout(() => setSceneProgress(100), 300);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      window.clearTimeout(timer);
      timersRef.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const selectZone = useCallback((id: OfficeStationId | null) => {
    setSelectedId(id);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (id) {
        const z = OFFICE_ZONES.find((item) => item.id === id);
        if (z) url.searchParams.set('zone', z.slug);
      } else {
        url.searchParams.delete('zone');
      }
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  const refreshOfficeState = useCallback(async () => {
    try {
      const res = await fetch('/api/office/state', { cache: 'no-store' });
      if (!res.ok) throw new Error('Không thể tải trạng thái văn phòng.');
      const json = await res.json();
      if (json.characters) setCharacters(json.characters);
      if (json.shelfAlert) setShelfAlert(json.shelfAlert);
      if (typeof json.approvedCount === 'number') setApprovedCount(json.approvedCount);
      if (typeof json.pendingApprovalsCount === 'number') setPendingCount(json.pendingApprovalsCount);
    } catch {
      setActivityLog('Không thể cập nhật trạng thái văn phòng. Hãy tải lại trang.');
    }
  }, []);

  async function animateSteps(
    movingSteps: AutoPilotStep[],
    displayedSteps: AutoPilotStep[],
    startIndex: number,
    returnHome: boolean
  ) {
    setAutopilotSteps(displayedSteps);
    setRunningPipeline(true);
    const locations = { ...agentLocationsRef.current };
    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        timersRef.current.push(window.setTimeout(resolve, ms));
      });

    for (const [index, step] of movingSteps.entries()) {
      const stepIndex = startIndex + index;
      const from = locations[step.actorId];
      setActiveStepIndex(stepIndex);
      setActivityLog(`Bước ${step.stepNumber}: ${step.actorLabel} — ${step.title}`);
      setCharacterPaths((prev) => ({
        ...prev,
        [step.actorId]: buildOfficeRoute(from, step.targetZoneId),
      }));
      setTransferPair(
        from !== step.targetZoneId ? { from, to: step.targetZoneId } : null
      );
      locations[step.actorId] = step.targetZoneId;
      setCharacters((prev) =>
        prev.map((character) =>
          character.id === step.actorId
            ? {
                ...character,
                status: step.status === 'blocked' ? 'error' : 'transferring',
                reasoning: step.detail,
              }
            : character
        )
      );

      await wait(2100);
      setCharacters((prev) =>
        prev.map((character) =>
          character.id === step.actorId
            ? {
                ...character,
                status: step.status === 'blocked' ? 'error' : 'completed',
              }
            : character
        )
      );
    }

    if (returnHome) {
      const homePaths: Partial<Record<OfficeStationId, [number, number, number][]>> = {};
      for (const station of HOME_STATIONS) {
        if (locations[station] !== station) {
          homePaths[station] = buildOfficeRoute(locations[station], station);
          locations[station] = station;
        }
      }
      setTransferPair(null);
      setCharacterPaths(homePaths);
      await wait(2300);
      setCharacterPaths({});
    }

    agentLocationsRef.current = locations;
    setTransferPair(null);
    setRunningPipeline(false);
    setActiveStepIndex(-1);
  }

  async function handleRunAutopilot() {
    if (requestText.trim().length < 5) {
      setActivityLog('Hãy nhập yêu cầu thu mua cụ thể (ít nhất 5 ký tự).');
      return;
    }

    timersRef.current.forEach((timer) => window.clearTimeout(timer));
    timersRef.current = [];
    setRunningPipeline(true);
    setAutopilotSteps([]);
    setWorkflowPOId(null);
    setWorkflowApproved(false);
    setActiveStepIndex(0);
    agentLocationsRef.current = { ...INITIAL_AGENT_LOCATIONS };
    setCharacterPaths({});
    selectZone(null);
    setActivityLog('Các Agent đang phân tích yêu cầu và kiểm tra dữ liệu tồn kho...');

    try {
      const res = await fetch('/api/workflow/autopilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'start',
          request: requestText.trim(),
          requestId: crypto.randomUUID(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          router.push('/login?next=/office&reason=operator');
          return;
        }
        throw new Error(json.error || 'Không thể chạy quy trình tự động.');
      }

      const steps: AutoPilotStep[] = json.steps ?? [];
      const waiting = steps.some((step) => step.status === 'waiting_approval');
      setWorkflowPOId(json.poId ?? null);
      await animateSteps(
        steps.filter((step) => step.status !== 'waiting_approval'),
        steps,
        0,
        false
      );
      if (waiting) {
        setCharacters((prev) =>
          prev.map((character) =>
            character.id === 'director'
              ? { ...character, status: 'waiting_approval' }
              : character
          )
        );
        setActivityLog(
          `Đề xuất ${json.poNumber} đã sẵn sàng. Bạn duyệt bước cuối để Agent tiếp tục.`
        );
      } else {
        setActivityLog(
          steps[steps.length - 1]?.detail ??
            `Agent đã xử lý yêu cầu. Trạng thái: ${json.finalStatus}.`
        );
      }
      if (json.demoBanner) {
        setActivityLog((current) => `${current} · ${json.demoBanner}`);
      }
      await refreshOfficeState();
    } catch (error) {
      setRunningPipeline(false);
      setActivityLog(
        error instanceof Error ? error.message : 'Không thể chạy quy trình tự động.'
      );
    }
  }

  async function handleApproval(decision: 'approved' | 'needs_revision' | 'rejected') {
    if (!workflowPOId) return;
    setRunningPipeline(true);

    try {
      if (!workflowApproved) {
        const approvalRes = await fetch(`/api/orders/${workflowPOId}/approve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            decision,
            comment:
              decision === 'approved'
                ? 'Chủ doanh nghiệp duyệt đề xuất; Agent tiếp tục xử lý.'
                : decision === 'needs_revision'
                  ? 'Yêu cầu Agent điều chỉnh đề xuất.'
                  : 'Chủ doanh nghiệp từ chối đề xuất.',
          }),
        });
        const approval = await approvalRes.json();
        if (!approvalRes.ok) {
          if (approvalRes.status === 401 || approvalRes.status === 403) {
            router.push('/login?next=/office&reason=operator');
            return;
          }
          throw new Error(approval.error || 'Không thể cập nhật quyết định phê duyệt.');
        }

        if (decision !== 'approved') {
          setAutopilotSteps((steps) =>
            steps.map((step) =>
              step.status === 'waiting_approval'
                ? {
                    ...step,
                    status: decision === 'rejected' ? 'blocked' : 'warning',
                    title:
                      decision === 'rejected'
                        ? 'Đề xuất bị từ chối'
                        : 'Cần điều chỉnh đề xuất',
                    detail:
                      decision === 'rejected'
                        ? 'Quy trình dừng theo quyết định của bạn.'
                        : 'Đề xuất đã được trả lại để điều chỉnh.',
                  }
                : step
            )
          );
          setWorkflowPOId(null);
          setActivityLog(
            decision === 'rejected'
              ? 'Bạn đã từ chối đề xuất. Agent không thực hiện các bước tiếp theo.'
              : 'Đã yêu cầu điều chỉnh. Hãy nhập yêu cầu mới để chạy lại Agent.'
          );
          setRunningPipeline(false);
          await refreshOfficeState();
          return;
        }

        setWorkflowApproved(true);
      }

      const continueRes = await fetch('/api/workflow/autopilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'continue', poId: workflowPOId }),
      });
      const continuation = await continueRes.json();
      if (!continueRes.ok) {
        throw new Error(continuation.error || 'Không thể tiếp tục quy trình.');
      }

      const nextSteps: AutoPilotStep[] = continuation.steps ?? [];
      const priorSteps = autopilotSteps.filter((step) => step.stepNumber < 5);
      await animateSteps(nextSteps, [...priorSteps, ...nextSteps], 4, true);
      setWorkflowPOId(null);
      setWorkflowApproved(false);
      setActivityLog(
        continuation.finalStatus === 'paid'
          ? `Hoàn tất ${continuation.poNumber}: các Agent đã nhận hàng, đối chiếu và ghi nhận thanh toán.`
          : `Quy trình tạm dừng: ${nextSteps[nextSteps.length - 1]?.detail ?? continuation.finalStatus}.`
      );
      await refreshOfficeState();
    } catch (error) {
      setRunningPipeline(false);
      setActivityLog(
        error instanceof Error ? error.message : 'Không thể xử lý bước phê duyệt.'
      );
    }
  }

  const selectedChar = selectedId
    ? characters.find((c) => c.id === selectedId) ?? null
    : null;

  return (
    <div className="space-y-3">
      <header className="flex flex-wrap items-end justify-between gap-3 px-1">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-forest">
            MC Coffe · Trung tâm điều phối
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-espresso">
            Văn phòng vận hành
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-espresso-soft">
            Gửi yêu cầu thu mua, theo dõi các Agent và duyệt bước quan trọng ngay tại văn phòng.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-2 rounded-full border border-forest/20 bg-cream-light px-3 py-1.5 text-xs font-semibold text-forest">
            <span className={`h-2 w-2 rounded-full ${runningPipeline ? 'animate-pulse bg-caramel' : 'bg-forest'}`} />
            {runningPipeline ? 'Quy trình đang chạy' : 'Hệ thống sẵn sàng'}
          </span>
          <span
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
              initialAiMode === 'gemini'
                ? 'border-forest/20 bg-forest/10 text-forest'
                : 'border-border-warm bg-white text-espresso-soft'
            }`}
          >
            {initialAiMode === 'gemini'
              ? 'Gemini API · đã cấu hình'
              : 'Demo 0đ · chưa cấu hình GEMINI_API_KEY'}
          </span>
        </div>
      </header>

      {/* Thanh chỉ số & điều khiển góc nhìn */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-warm bg-cream-light px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-lg bg-white px-2.5 py-1 font-medium text-espresso">
            🏪 6 cửa hàng TP.HCM
          </span>
          <span className="rounded-lg bg-white px-2.5 py-1 font-medium text-espresso">
            📦 20 mặt hàng
          </span>
          <span className="rounded-lg bg-white px-2.5 py-1 font-medium text-forest">
            🤖 Tự động hóa: {runningPipeline ? 'Đang chạy' : 'Sẵn sàng'}
          </span>
          <span className="rounded-lg bg-white px-2.5 py-1 font-medium text-caramel">
            ✍ Chờ duyệt: {pendingCount}
          </span>
          <span
            className={`rounded-lg px-2.5 py-1 font-semibold ${
              shelfAlert.level === 'red'
                ? 'bg-brick-red/15 text-brick-red'
                : shelfAlert.level === 'yellow'
                  ? 'bg-caramel/15 text-espresso'
                  : 'bg-forest/15 text-forest'
            }`}
          >
            🥛 Kệ sữa: {shelfAlert.soonCount} lô ≤ 7 ngày
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {fps !== null && viewMode === '3d' && (
            <span className="rounded-lg border border-border-warm bg-white px-2 py-1 font-semibold tabular-nums text-forest">
              {fps} FPS
            </span>
          )}
          <select
            aria-label="Chế độ ánh sáng"
            value={lightingMode}
            onChange={(e) => setLightingMode(e.target.value as LightingTimeOfDay)}
            className="rounded-lg border border-border-warm bg-white px-2 py-1 font-medium text-espresso"
          >
            <option value="noon">☀ Ban ngày</option>
            <option value="morning">🌤 Sáng sớm</option>
            <option value="evening">🌅 Chiều ấm</option>
          </select>

          {(['overview', 'top', 'front'] as const).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                selectZone(null);
                setCameraPreset(preset);
                setResetSignal((n) => n + 1);
              }}
              className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                !selectedId && cameraPreset === preset
                  ? 'bg-espresso text-cream-light'
                  : 'border border-border-warm bg-white text-espresso hover:bg-cream'
              }`}
            >
              {preset === 'overview' ? 'Toàn cảnh' : preset === 'top' ? 'Trên xuống' : 'Chính diện'}
            </button>
          ))}

          <button
            type="button"
            onClick={() => setViewMode((v) => (v === '3d' ? '2d' : '3d'))}
            disabled={!webglReady && viewMode === '2d'}
            className="rounded-lg border border-forest/40 bg-forest/10 px-2.5 py-1 font-semibold text-forest hover:bg-forest/20"
          >
            {viewMode === '3d' ? 'Chế độ 2D' : 'Chế độ 3D'}
          </button>
        </div>
      </div>

      {/* Khung Diorama toàn màn hình */}
      <div className="relative overflow-hidden rounded-3xl border border-border-warm bg-[#E4ECE4] shadow-md">
        {viewMode === '3d' && sceneProgress < 100 && (
          <div className="border-b border-border-warm bg-cream-light px-4 py-2 text-xs text-espresso-soft">
            Đang tải trụ sở 3D MC Coffe ({sceneProgress}%)...
          </div>
        )}

        {viewMode === '3d' && webglReady ? (
          <div className="h-[500px] w-full md:h-[680px]">
            <LazyOfficeScene3D
              characters={characters}
              characterPaths={characterPaths}
              shelfAlert={shelfAlert}
              approvedCount={approvedCount}
              selectedId={selectedId}
              onSelectCharacter={selectZone}
              lightingMode={lightingMode}
              cameraPreset={cameraPreset}
              resetCameraSignal={resetSignal}
              transferFrom={transferPair?.from ?? null}
              transferTo={transferPair?.to ?? null}
              reducedMotion={reducedMotion}
              isMobile={isMobile}
              onFpsChange={setFps}
            />
          </div>
        ) : (
          <div className="grid gap-4 bg-cream-light p-6 md:grid-cols-3">
            {characters.map((ch) => {
              const badge = STATUS_BADGE[ch.status];
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => selectZone(ch.id)}
                  className={`rounded-2xl border p-4 text-left transition ${
                    selectedId === ch.id
                      ? 'border-forest bg-white ring-2 ring-forest'
                      : 'border-border-warm bg-white hover:bg-cream'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-base font-bold text-espresso">
                      {ch.name}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${badge.cls}`}>
                      {badge.text}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-espresso-soft">{ch.deskTitle}</div>
                  <p className="mt-2 text-sm text-espresso-soft">{ch.reasoning}</p>
                </button>
              );
            })}
          </div>
        )}

        {/* BẢNG NỔI BÊN TRÁI: 5 KHU VỰC (?zone=...) */}
        <aside className="relative z-20 border-t border-border-warm bg-cream-light/92 p-3 backdrop-blur-md lg:absolute lg:top-3 lg:left-3 lg:w-60 lg:rounded-2xl lg:border lg:shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-wide text-espresso">5 KHU VỰC</span>
            <button
              type="button"
              onClick={() => setShowZonesPanel((v) => !v)}
              className="text-xs font-semibold text-forest"
            >
              {showZonesPanel ? 'Thu gọn' : 'Mở'}
            </button>
          </div>
          {showZonesPanel && (
            <div className="mt-2 space-y-1.5">
              {OFFICE_ZONES.map((z) => {
                const isActive = selectedId === z.id;
                return (
                  <button
                    key={z.id}
                    type="button"
                    onClick={() => selectZone(isActive ? null : z.id)}
                    className={`w-full rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                      isActive
                        ? 'border-forest bg-forest/10 font-semibold text-espresso'
                        : 'border-border-warm/60 bg-white/85 text-espresso-soft hover:bg-white'
                    }`}
                  >
                    <div className="font-semibold text-espresso">
                      {z.code} · {z.title}
                    </div>
                    <div className="mt-0.5 text-[11px] opacity-80">
                      {z.staffCount} nhân sự • Hoạt động
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* BẢNG NỔI BÊN PHẢI: AI AGENT & QUY TRÌNH */}
        <aside className="relative z-20 border-t border-border-warm bg-cream-light/92 p-3 backdrop-blur-md lg:absolute lg:top-3 lg:right-3 lg:w-68 lg:rounded-2xl lg:border lg:shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-wide text-espresso">
              ĐỘI NGŨ AI & GIÁM ĐỐC
            </span>
            <button
              type="button"
              onClick={() => setShowAgentsPanel((v) => !v)}
              className="text-xs font-semibold text-forest"
            >
              {showAgentsPanel ? 'Thu gọn' : 'Mở'}
            </button>
          </div>
          {showAgentsPanel && (
            <div className="mt-2 space-y-1.5">
              {characters.map((ch) => {
                const badge = STATUS_BADGE[ch.status];
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => selectZone(ch.id)}
                    className={`flex w-full items-center justify-between rounded-xl border px-2.5 py-1.5 text-left text-xs transition ${
                      selectedId === ch.id
                        ? 'border-caramel bg-white font-semibold'
                        : 'border-border-warm/60 bg-white/85 hover:bg-white'
                    }`}
                  >
                    <div>
                      <div className="font-semibold text-espresso">{ch.name}</div>
                      <div className="text-[10px] text-espresso-soft">{ch.roleTitle}</div>
                    </div>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                      {badge.text}
                    </span>
                  </button>
                );
              })}

              {selectedChar && (
                <div className="mt-2 rounded-xl border border-border-warm bg-white p-2.5 text-xs">
                  <div className="font-bold text-espresso">
                    {selectedChar.name} — {selectedChar.roleTitle}
                  </div>
                  <p className="mt-1 text-espresso-soft">{selectedChar.reasoning}</p>
                </div>
              )}
            </div>
          )}
        </aside>

        {/* BẢNG NỔI PHÍA DƯỚI: ĐIỀU PHỐI TỰ ĐỘNG TOÀN TRÌNH */}
        <section className="relative z-20 border-t border-border-warm bg-cream-light/94 p-3 backdrop-blur-md lg:absolute lg:bottom-3 lg:left-1/2 lg:w-[min(660px,calc(100%-34rem))] lg:-translate-x-1/2 lg:rounded-2xl lg:border lg:shadow-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold tracking-wide text-espresso">
              QUY TRÌNH TỰ ĐỘNG HÓA LIÊN PHÒNG BAN
            </span>
            <button
              type="button"
              onClick={() => setShowBottomBar((v) => !v)}
              className="text-xs font-semibold text-forest"
            >
              {showBottomBar ? 'Thu gọn ▾' : 'Mở rộng ▴'}
            </button>
          </div>
          {showBottomBar && (
            <div className="mt-2 space-y-2">
              <div className="rounded-xl border border-border-warm/60 bg-white/95 px-3 py-1.5 text-xs font-medium text-espresso">
                {activityLog}
              </div>

              {autopilotSteps.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {autopilotSteps.map((s, idx) => {
                    const isDone = !runningPipeline || idx < activeStepIndex;
                    const isCurrent = runningPipeline && idx === activeStepIndex;
                    return (
                      <span
                        key={s.stepNumber}
                        className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${
                          s.status === 'blocked'
                            ? 'bg-brick-red text-white'
                            : s.status === 'waiting_approval'
                              ? 'bg-caramel text-white'
                            : isCurrent
                              ? 'bg-caramel text-white'
                              : isDone
                                ? 'bg-forest text-white'
                                : 'bg-white text-espresso-soft'
                        }`}
                      >
                        {s.stepNumber}. {s.actorLabel.split(' ')[0]}
                      </span>
                    );
                  })}
                </div>
              )}

              <div className="block space-y-1">
                <label htmlFor="agent-work-request" className="block text-[11px] font-semibold text-espresso">
                  Yêu cầu công việc
                </label>
                <span className="block text-[10px] font-medium text-espresso-soft">
                  Chọn yêu cầu mẫu hoặc nhập yêu cầu riêng
                </span>
                <div className="flex flex-wrap gap-1.5" aria-label="Yêu cầu mẫu">
                  {REQUEST_EXAMPLES.map((example) => (
                    <button
                      key={example.label}
                      type="button"
                      onClick={() => setRequestText(example.request)}
                      disabled={runningPipeline || workflowPOId !== null}
                      className="rounded-full border border-border-warm bg-white px-2.5 py-1 text-[10px] font-semibold text-espresso hover:border-forest hover:text-forest disabled:opacity-50"
                    >
                      {example.label}
                    </button>
                  ))}
                </div>
                <textarea
                  id="agent-work-request"
                  aria-label="Yêu cầu công việc cho các AI Agent"
                  value={requestText}
                  onChange={(event) => setRequestText(event.target.value)}
                  disabled={runningPipeline}
                  rows={2}
                  maxLength={1000}
                  placeholder="Ví dụ: Kiểm tra tồn kho, đề xuất nhập thêm đường trắng và ly giấy cho tháng này."
                  className="w-full resize-y rounded-xl border border-border-warm bg-white px-3 py-2 text-xs leading-5 text-espresso placeholder:text-espresso-soft/70 focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/20 disabled:bg-cream"
                />
                <span className="block text-[10px] leading-4 text-espresso-soft">
                  Gemini hỗ trợ diễn giải; tính toán tồn kho, nhà cung cấp và ngân sách theo quy tắc
                  hệ thống. Đơn chỉ được gửi sau khi bạn duyệt.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleRunAutopilot}
                  disabled={
                    runningPipeline ||
                    workflowPOId !== null ||
                    requestText.trim().length < 5
                  }
                  className="rounded-xl bg-espresso px-4 py-2 text-xs font-semibold text-cream-light hover:bg-espresso-soft disabled:opacity-50"
                >
                  {runningPipeline ? 'Các Agent đang làm việc...' : '▶ Chạy yêu cầu'}
                </button>
                <Link
                  href="/orders"
                  className="rounded-xl border border-border-warm bg-white px-3 py-2 text-xs font-semibold text-espresso hover:bg-cream"
                >
                  Xem đơn hàng
                </Link>
              </div>

              {workflowPOId &&
                autopilotSteps.some((step) => step.status === 'waiting_approval') && (
                  <div className="rounded-xl border border-caramel/40 bg-caramel/10 p-2.5">
                    <p className="text-xs font-semibold text-espresso">
                      Agent đã dừng tại bước cần bạn phê duyệt. Chưa gửi đơn cho nhà cung cấp.
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleApproval('approved')}
                        disabled={runningPipeline}
                        className="rounded-lg bg-forest px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        {runningPipeline
                          ? 'Đang xử lý...'
                          : workflowApproved
                            ? 'Tiếp tục quy trình'
                            : 'Duyệt & cho Agent tiếp tục'}
                      </button>
                      {!workflowApproved && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleApproval('needs_revision')}
                            disabled={runningPipeline}
                            className="rounded-lg border border-caramel bg-white px-3 py-1.5 text-xs font-semibold text-espresso disabled:opacity-50"
                          >
                            Yêu cầu chỉnh sửa
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApproval('rejected')}
                            disabled={runningPipeline}
                            className="rounded-lg border border-brick-red/40 bg-white px-3 py-1.5 text-xs font-semibold text-brick-red disabled:opacity-50"
                          >
                            Từ chối
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
            </div>
          )}
        </section>
      </div>

      {/* Chi tiết các bước quy trình tự động sau khi chạy */}
      {autopilotSteps.length > 0 && (
        <section className="rounded-2xl border border-border-warm bg-cream-light p-5 shadow-sm">
          <h2 className="font-display text-lg font-bold text-espresso">
            Diễn biến quy trình MC Coffe ({autopilotSteps.length} bước)
          </h2>
          <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            {autopilotSteps.map((step, idx) => {
              const active = runningPipeline && idx === activeStepIndex;
              return (
                <div
                  key={step.stepNumber}
                  className={`rounded-xl border p-3 text-xs transition ${
                    step.status === 'blocked'
                      ? 'border-brick-red/50 bg-brick-red/10'
                      : step.status === 'waiting_approval' || step.status === 'warning'
                        ? 'border-caramel/50 bg-caramel/10'
                      : active
                        ? 'border-caramel bg-white ring-2 ring-caramel'
                        : 'border-border-warm bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between font-bold text-espresso">
                    <span>Bước {step.stepNumber}</span>
                    <span
                      className={
                        step.status === 'blocked'
                          ? 'text-brick-red'
                          : step.status === 'waiting_approval' || step.status === 'warning'
                            ? 'text-caramel'
                            : 'text-forest'
                      }
                    >
                      {step.status === 'blocked'
                        ? '⚠ Đã dừng'
                        : step.status === 'waiting_approval'
                          ? '✍ Chờ bạn duyệt'
                          : step.status === 'warning'
                            ? '⚠ Cần xử lý'
                            : '✓ Hoàn tất'}
                    </span>
                  </div>
                  <div className="mt-1 font-semibold text-espresso">{step.actorLabel}</div>
                  <div className="mt-0.5 text-espresso-soft">{step.title}</div>
                  <p className="mt-1.5 text-[11px] text-espresso-soft">{step.detail}</p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <footer className="flex flex-wrap items-center justify-between gap-2 text-xs text-espresso-soft">
        <span>MC Coffe HQ • Hệ thống thu mua tự động hóa AI.</span>
        <Link href="/credits" className="font-semibold text-forest underline underline-offset-4">
          Nguồn tài nguyên 3D & Font chữ (Credits)
        </Link>
      </footer>
    </div>
  );
}

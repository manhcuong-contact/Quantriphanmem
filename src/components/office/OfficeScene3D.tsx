'use client';

import { Billboard, ContactShadows, Html, OrbitControls, PerformanceMonitor } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { OfficeCharacterState, OfficeStationId } from '@/app/api/office/state/route';
import {
  createFloorSignTexture,
  createPixelCharacterTexture,
  createScreenTexture,
  createTileFloorTexture,
  type PixelRole,
} from './pixel-sprites';

export type LightingTimeOfDay = 'morning' | 'noon' | 'evening';
export type CameraPreset = 'overview' | 'top' | 'front';

export interface ShelfAlertSummary {
  expiredCount: number;
  soonCount: number;
  level: 'green' | 'yellow' | 'red';
}

export interface ZoneDefinition {
  id: OfficeStationId;
  slug: string;
  code: string;
  title: string;
  shortLabel: string;
  center: [number, number, number];
  size: [number, number];
  accent: string;
  staffCount: number;
}

export const OFFICE_ZONES: ZoneDefinition[] = [
  {
    id: 'forecast',
    slug: 'kv1-warehouse',
    code: 'KV 1',
    title: 'Kho & Dự báo nhu cầu',
    shortLabel: 'KHO · DỰ BÁO',
    center: [-4.8, 0, -5.6],
    size: [4.8, 5.6],
    accent: '#2F5D50',
    staffCount: 2,
  },
  {
    id: 'sourcing',
    slug: 'kv2-sourcing',
    code: 'KV 2',
    title: 'Nguồn cung & Nhà cung cấp',
    shortLabel: 'NGUỒN CUNG',
    center: [0.0, 0, -5.6],
    size: [4.8, 5.6],
    accent: '#B9783F',
    staffCount: 1,
  },
  {
    id: 'po_negotiation',
    slug: 'kv3-procurement',
    code: 'KV 3',
    title: 'Thu mua & Đàm phán',
    shortLabel: 'THU MUA · PO',
    center: [4.8, 0, -5.6],
    size: [4.8, 5.6],
    accent: '#8C5835',
    staffCount: 1,
  },
  {
    id: 'auditor',
    slug: 'kv4-finance',
    code: 'KV 4',
    title: 'Tài chính & Tuân thủ',
    shortLabel: 'TÀI CHÍNH · TUÂN THỦ',
    center: [-3.1, 0, 5.0],
    size: [6.2, 4.6],
    accent: '#2E7D6B',
    staffCount: 1,
  },
  {
    id: 'director',
    slug: 'kv5-director',
    code: 'KV 5',
    title: 'Ban điều hành & Phê duyệt',
    shortLabel: 'BAN ĐIỀU HÀNH',
    center: [9.0, 0, 5.0],
    size: [6.0, 4.6],
    accent: '#B9783F',
    staffCount: 2,
  },
];

export const CHARACTER_POSITIONS: Record<OfficeStationId, [number, number, number]> = {
  forecast: [-4.8, 0, -4.75],
  sourcing: [0.0, 0, -4.75],
  po_negotiation: [4.8, 0, -4.75],
  auditor: [-3.1, 0, 6.15],
  director: [9.0, 0, 6.15],
};

export function buildOfficeRoute(
  from: OfficeStationId,
  to: OfficeStationId
): [number, number, number][] {
  const start = CHARACTER_POSITIONS[from];
  const end = CHARACTER_POSITIONS[to];
  if (from === to) return [start];

  const topEntries: Record<OfficeStationId, number> = {
    forecast: -4.8,
    sourcing: 0,
    po_negotiation: 4.8,
    auditor: -3.1,
    director: 9,
  };
  const corridorZ = -2.05;
  const points: [number, number, number][] = [start];

  if (from === 'forecast' || from === 'sourcing' || from === 'po_negotiation') {
    points.push([topEntries[from], 0, -2.8], [topEntries[from], 0, corridorZ], [0, 0, corridorZ]);
  } else {
    points.push([0, 0, 2.8], [0, 0, 2.05], [0, 0, corridorZ]);
  }

  if (to === 'forecast' || to === 'sourcing' || to === 'po_negotiation') {
    points.push([0, 0, corridorZ], [topEntries[to], 0, corridorZ], [topEntries[to], 0, -2.8], end);
  } else {
    points.push([0, 0, corridorZ], [0, 0, 2.05], [topEntries[to], 0, 2.05], [topEntries[to], 0, 2.8], end);
  }

  return points.filter(
    (point, index) =>
      index === 0 ||
      Math.hypot(
        point[0] - points[index - 1][0],
        point[2] - points[index - 1][2]
      ) > 0.01
  );
}

const STATUS_META: Record<
  OfficeCharacterState['status'],
  { label: string; icon: string; badgeBg: string }
> = {
  waiting: { label: 'Sẵn sàng', icon: '✦', badgeBg: '#2F5D50' },
  running: { label: 'Đang xử lý', icon: '⚙', badgeBg: '#B9783F' },
  transferring: { label: 'Chuyển hồ sơ', icon: '✉', badgeBg: '#2E7D6B' },
  completed: { label: 'Hoàn tất', icon: '✓', badgeBg: '#2F5D50' },
  error: { label: 'Cần xử lý', icon: '⚠', badgeBg: '#B44332' },
  waiting_approval: { label: 'Chờ duyệt', icon: '✍', badgeBg: '#B9783F' },
};

const STEAM_SEEDS = Array.from({ length: 6 }, (_, i) => ({
  dx: ((i % 3) - 1) * 0.04,
  phase: i * 0.65,
}));
const INDOOR_WALKING_PATH: [number, number, number][] = [
  [-10.7, 0, -2.1],
  [10.7, 0, -2.1],
  [10.7, 0, 2.1],
  [-10.7, 0, 2.1],
];

function WalkingStaff({
  path,
  shirtColor,
  trousersColor,
  phase,
  speed,
  reducedMotion,
}: {
  path: [number, number, number][];
  shirtColor: string;
  trousersColor: string;
  phase: number;
  speed: number;
  reducedMotion: boolean;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const limbRefs = useRef<(THREE.Group | null)[]>([]);
  const route = useMemo(() => {
    const points = path.map((point) => new THREE.Vector3(...point));
    const lengths = points.map((point, index) =>
      point.distanceTo(points[(index + 1) % points.length])
    );
    return { points, lengths, totalLength: lengths.reduce((sum, length) => sum + length, 0) };
  }, [path]);

  useFrame((state) => {
    if (!rootRef.current || route.totalLength === 0) return;
    const distance = reducedMotion
      ? (phase % 1) * route.totalLength
      : (state.clock.elapsedTime * speed + phase * route.totalLength) % route.totalLength;
    let remaining = distance;
    let segmentIndex = 0;
    while (
      segmentIndex < route.lengths.length - 1 &&
      remaining > route.lengths[segmentIndex]
    ) {
      remaining -= route.lengths[segmentIndex];
      segmentIndex += 1;
    }

    const segmentLength = route.lengths[segmentIndex];
    const progress = segmentLength > 0 ? remaining / segmentLength : 0;
    const start = route.points[segmentIndex];
    const end = route.points[(segmentIndex + 1) % route.points.length];
    rootRef.current.position.lerpVectors(start, end, progress);
    rootRef.current.rotation.y = Math.atan2(end.x - start.x, end.z - start.z);

    const stride = reducedMotion ? 0 : Math.sin(state.clock.elapsedTime * speed * 7 + phase * 9) * 0.62;
    if (limbRefs.current[0]) limbRefs.current[0].rotation.x = stride;
    if (limbRefs.current[1]) limbRefs.current[1].rotation.x = -stride;
    if (limbRefs.current[2]) limbRefs.current[2].rotation.x = -stride;
    if (limbRefs.current[3]) limbRefs.current[3].rotation.x = stride;
  });

  return (
    <group ref={rootRef}>
      <mesh position={[0, 0.025, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.22, 12]} />
        <meshBasicMaterial color="#3B2A20" transparent opacity={0.16} />
      </mesh>
      <mesh position={[0, 1.02, 0]}>
        <boxGeometry args={[0.42, 0.62, 0.28]} />
        <meshStandardMaterial color={shirtColor} flatShading />
      </mesh>
      <mesh position={[0, 1.48, 0]}>
        <sphereGeometry args={[0.25, 8, 6]} />
        <meshStandardMaterial color="#EFC4A1" flatShading />
      </mesh>
      <mesh position={[0, 1.62, -0.015]}>
        <sphereGeometry args={[0.255, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#3B2318" flatShading />
      </mesh>
      {[0, 1].map((index) => (
        <group
          key={`arm-${index}`}
          ref={(element) => {
            limbRefs.current[index] = element;
          }}
          position={[index === 0 ? -0.27 : 0.27, 1.25, 0]}
        >
          <mesh position={[0, -0.2, 0]}>
            <capsuleGeometry args={[0.09, 0.28, 3, 5]} />
            <meshStandardMaterial color={shirtColor} flatShading />
          </mesh>
        </group>
      ))}
      {[0, 1].map((index) => (
        <group
          key={`leg-${index}`}
          ref={(element) => {
            limbRefs.current[index + 2] = element;
          }}
          position={[index === 0 ? -0.12 : 0.12, 0.72, 0]}
        >
          <mesh position={[0, -0.31, 0]}>
            <capsuleGeometry args={[0.095, 0.42, 3, 5]} />
            <meshStandardMaterial color={trousersColor} flatShading />
          </mesh>
          <mesh position={[0, -0.61, 0.07]}>
            <boxGeometry args={[0.2, 0.12, 0.34]} />
            <meshStandardMaterial color="#30231C" />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function SteamPuff({ position, reducedMotion }: { position: [number, number, number]; reducedMotion: boolean }) {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  useFrame((state) => {
    if (reducedMotion) return;
    const t = state.clock.elapsedTime;
    refs.current.forEach((m, i) => {
      if (!m) return;
      const cycle = (t * 0.6 + STEAM_SEEDS[i].phase) % 1;
      m.position.y = cycle * 0.48;
      m.position.x = STEAM_SEEDS[i].dx + Math.sin(t * 2 + i) * 0.025;
      m.scale.setScalar(0.6 + cycle * 0.8);
    });
  });

  return (
    <group position={position}>
      {STEAM_SEEDS.map((s, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            refs.current[idx] = el;
          }}
          position={[s.dx, 0, 0]}
        >
          <sphereGeometry args={[0.035, 6, 6]} />
          <meshStandardMaterial color="#FCF8F2" transparent opacity={0.45} />
        </mesh>
      ))}
    </group>
  );
}

function PixelCharacter({
  role,
  position,
  movementPath,
  label,
  status,
  selected,
  reducedMotion,
  isPrimaryAgent,
  isMobile,
  onSelect,
}: {
  role: PixelRole;
  position: [number, number, number];
  movementPath?: [number, number, number][];
  label?: string;
  status?: OfficeCharacterState['status'];
  selected?: boolean;
  reducedMotion: boolean;
  isPrimaryAgent?: boolean;
  isMobile: boolean;
  onSelect?: () => void;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const spriteRef = useRef<THREE.Group>(null);
  const pathRef = useRef<THREE.Vector3[]>([]);
  const pathIndexRef = useRef(0);
  const holdAtPathEndRef = useRef(false);
  const targetVec = useMemo(() => new THREE.Vector3(...position), [position]);
  const texture = useMemo(() => createPixelCharacterTexture(role), [role]);

  useEffect(() => {
    return () => texture.dispose();
  }, [texture]);

  useEffect(() => {
    if (!movementPath?.length || !rootRef.current) {
      pathRef.current = [];
      pathIndexRef.current = 0;
      holdAtPathEndRef.current = false;
      return;
    }

    const current = rootRef.current.position;
    const waypoints = movementPath
      .map((point) => new THREE.Vector3(...point))
      .filter((point, index) => index > 0 || point.distanceTo(current) > 0.04);
    pathRef.current = waypoints;
    pathIndexRef.current = 0;
    holdAtPathEndRef.current = true;
  }, [movementPath]);

  useFrame((state, delta) => {
    if (!rootRef.current) return;
    const t = state.clock.elapsedTime;
    let isWalking = false;
    const activePath = pathRef.current;

    if (reducedMotion) {
      if (activePath.length > 0) {
        rootRef.current.position.copy(activePath[activePath.length - 1]);
        pathRef.current = [];
      } else if (!holdAtPathEndRef.current) {
        rootRef.current.position.copy(targetVec);
      }
    } else if (pathIndexRef.current < activePath.length) {
      const target = activePath[pathIndexRef.current];
      isWalking = true;
      const distance = rootRef.current.position.distanceTo(target);
      rootRef.current.position.lerp(
        target,
        Math.min(1, (delta * 4.8) / Math.max(distance, 0.001))
      );
      if (distance < 0.06) {
        rootRef.current.position.copy(target);
        pathIndexRef.current += 1;
        if (pathIndexRef.current >= activePath.length) pathRef.current = [];
      }
    } else if (!holdAtPathEndRef.current) {
      const dist = rootRef.current.position.distanceTo(targetVec);
      if (dist > 0.03) rootRef.current.position.lerp(targetVec, 0.065);
    }

    if (!reducedMotion && spriteRef.current) {
      const amp = isWalking ? 0.1 : status === 'running' ? 0.07 : 0.02;
      const spd = isWalking ? 10 : status === 'running' ? 4.5 : 1.8;
      spriteRef.current.position.y = Math.abs(Math.sin(t * spd + position[0])) * amp;
      spriteRef.current.rotation.z = isWalking
        ? Math.sin(t * 7.5) * 0.055
        : status === 'running'
          ? Math.sin(t * 2.8) * 0.025
          : 0;
      spriteRef.current.position.x = isWalking ? Math.sin(t * 7.5) * 0.035 : 0;
    }
  });

  const meta = status ? STATUS_META[status] : null;

  return (
    <group ref={rootRef} position={position}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.018, 0]}>
        <circleGeometry args={[0.34, 20]} />
        <meshBasicMaterial color="#3B2A20" transparent opacity={0.14} />
      </mesh>

      {isPrimaryAgent && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]}>
          <ringGeometry args={[0.38, selected ? 0.53 : 0.47, 24]} />
          <meshBasicMaterial color={selected ? '#B9783F' : '#75A58E'} />
        </mesh>
      )}

      <group
        ref={spriteRef}
        onClick={(e) => {
          if (!onSelect) return;
          e.stopPropagation();
          onSelect();
        }}
        onPointerOver={() => {
          if (onSelect) document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'default';
        }}
      >
        <Billboard follow lockX={false} lockY={false} lockZ={false}>
          <mesh position={[0, 0.78, 0]}>
            <planeGeometry args={[1.12, 1.52]} />
            <meshBasicMaterial map={texture} transparent alphaTest={0.2} side={THREE.DoubleSide} />
          </mesh>
        </Billboard>
      </group>

      {isPrimaryAgent && label && meta && (
        <Html position={[0, 1.9, 0]} center zIndexRange={[10, 0]}>
          <button
            type="button"
            onClick={onSelect}
            className={`whitespace-nowrap rounded-xl border px-2.5 py-1 text-left shadow-md transition ${
              isMobile && !selected ? 'pointer-events-none opacity-0' : 'opacity-100'
            } ${
              selected
                ? 'border-[#B9783F] bg-white ring-2 ring-[#B9783F]/30'
                : 'border-[#D8C8B5] bg-[#FCF8F2] hover:bg-white'
            }`}
          >
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full bg-[#2F5D50]" />
              <span className="text-xs font-bold text-[#3B2A20]">{label}</span>
              <span
                style={{ backgroundColor: meta.badgeBg }}
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-white ${
                  isMobile ? 'hidden' : ''
                }`}
              >
                {meta.icon} {meta.label}
              </span>
            </div>
          </button>
        </Html>
      )}
    </group>
  );
}

function ZoneFloorOutline({
  zone,
  active,
  onSelect,
}: {
  zone: ZoneDefinition;
  active: boolean;
  onSelect: () => void;
}) {
  const signTexture = useMemo(
    () => createFloorSignTexture(zone.shortLabel, zone.accent),
    [zone.shortLabel, zone.accent]
  );

  useEffect(() => () => signTexture.dispose(), [signTexture]);

  const [w, d] = zone.size;
  const borderColor = active ? '#B9783F' : '#B9C9BE';
  const t = 0.07;

  return (
    <group position={zone.center}>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.012, 0]}
        onClick={onSelect}
      >
        <planeGeometry args={[w - 0.12, d - 0.12]} />
        <meshBasicMaterial
          color={active ? zone.accent : '#DCE7DE'}
          transparent
          opacity={active ? 0.12 : 0.2}
          depthWrite={false}
        />
      </mesh>

      <mesh position={[0, 0.015, -d / 2]} onClick={onSelect}>
        <boxGeometry args={[w, 0.02, t]} />
        <meshBasicMaterial color={borderColor} />
      </mesh>
      <mesh position={[0, 0.015, d / 2]} onClick={onSelect}>
        <boxGeometry args={[w, 0.02, t]} />
        <meshBasicMaterial color={borderColor} />
      </mesh>
      <mesh position={[-w / 2, 0.015, 0]} onClick={onSelect}>
        <boxGeometry args={[t, 0.02, d]} />
        <meshBasicMaterial color={borderColor} />
      </mesh>
      <mesh position={[w / 2, 0.015, 0]} onClick={onSelect}>
        <boxGeometry args={[t, 0.02, d]} />
        <meshBasicMaterial color={borderColor} />
      </mesh>

      {/* Bảng tên khu vực gắn sát sàn */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[-w / 2 + 1.25, 0.02, d / 2 - 0.34]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
      >
        <planeGeometry args={[2.15, 0.4]} />
        <meshBasicMaterial map={signTexture} />
      </mesh>
    </group>
  );
}

function DeskStation({
  position,
  screenTitle,
  screenSub,
  accent,
  bars,
  reducedMotion,
}: {
  position: [number, number, number];
  screenTitle: string;
  screenSub: string;
  accent: string;
  bars: number[];
  reducedMotion: boolean;
}) {
  const screenTex = useMemo(
    () => createScreenTexture(screenTitle, screenSub, accent, bars),
    [screenTitle, screenSub, accent, bars]
  );

  useEffect(() => () => screenTex.dispose(), [screenTex]);

  return (
    <group position={position}>
      {/* Bàn chữ nhật gỗ sáng kiểu diorama */}
      <mesh position={[0, 0.62, 0]}>
        <boxGeometry args={[2.2, 0.1, 0.95]} />
        <meshStandardMaterial color="#D8B388" />
      </mesh>
      <mesh position={[0, 0.31, 0.38]}>
        <boxGeometry args={[2.08, 0.56, 0.82]} />
        <meshStandardMaterial color="#FCF8F2" />
      </mesh>
      {/* Dải chỉ LED cyan chân bàn */}
      <mesh position={[0, 0.54, 0.8]}>
        <boxGeometry args={[2.06, 0.04, 0.03]} />
        <meshBasicMaterial color="#6CE0C8" />
      </mesh>

      {/* 2 màn hình máy trạm trên bàn */}
      {[-0.45, 0.45].map((mx, i) => (
        <mesh key={i} position={[mx, 0.85, -0.15]}>
          <boxGeometry args={[0.56, 0.36, 0.05]} />
          <meshStandardMaterial color="#252B33" />
        </mesh>
      ))}

      {/* Ly cà phê bốc hơi */}
      <mesh position={[0.88, 0.74, 0.15]}>
        <cylinderGeometry args={[0.065, 0.055, 0.13, 10]} />
        <meshStandardMaterial color="#FCF8F2" />
      </mesh>
      <SteamPuff position={[0.88, 0.84, 0.15]} reducedMotion={reducedMotion} />

      {/* Vách lam gỗ phía sau bàn + màn hình hiển thị CanvasTexture */}
      <group position={[0, 0, -1.3]}>
        <mesh position={[0, 1.3, 0]}>
          <boxGeometry args={[2.6, 2.2, 0.12]} />
          <meshStandardMaterial color="#FCF8F2" />
        </mesh>
        {[-1.12, -0.96, 0.96, 1.12].map((lx, i) => (
          <mesh key={i} position={[lx, 1.3, 0.08]}>
            <boxGeometry args={[0.08, 2.1, 0.05]} />
            <meshStandardMaterial color="#C89B6E" />
          </mesh>
        ))}
        <mesh position={[0, 1.42, 0.08]}>
          <planeGeometry args={[1.65, 0.92]} />
          <meshBasicMaterial map={screenTex} />
        </mesh>
      </group>
    </group>
  );
}

function FlyingDocument({
  from,
  to,
  active,
  reducedMotion,
}: {
  from: [number, number, number];
  to: [number, number, number];
  active: boolean;
  reducedMotion: boolean;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  const curve = useMemo(() => {
    const start = new THREE.Vector3(from[0], 1.25, from[2]);
    const end = new THREE.Vector3(to[0], 1.25, to[2]);
    const mid = start.clone().lerp(end, 0.5);
    mid.y += 1.9;
    return new THREE.QuadraticBezierCurve3(start, mid, end);
  }, [from, to]);

  useFrame((state) => {
    if (!active || !meshRef.current) return;
    const t = reducedMotion ? 0.5 : (state.clock.elapsedTime * 0.6) % 1;
    meshRef.current.position.copy(curve.getPoint(t));
    meshRef.current.rotation.y = state.clock.elapsedTime * 1.5;
  });

  if (!active) return null;
  return (
    <mesh ref={meshRef}>
      <boxGeometry args={[0.42, 0.07, 0.54]} />
      <meshStandardMaterial color="#6CE0C8" />
    </mesh>
  );
}

function PartitionWall({
  position,
  length,
  axis = 'x',
  openings = [],
}: {
  position: [number, number, number];
  length: number;
  axis?: 'x' | 'z';
  openings?: number[];
}) {
  const doorWidth = 1.15;
  const sortedOpenings = openings
    .filter((center) => center - doorWidth / 2 > -length / 2 && center + doorWidth / 2 < length / 2)
    .sort((a, b) => a - b);
  const segments: [number, number][] = [];
  let cursor = -length / 2;
  sortedOpenings.forEach((center) => {
    const start = center - doorWidth / 2;
    if (start > cursor) segments.push([cursor, start]);
    cursor = center + doorWidth / 2;
  });
  if (cursor < length / 2) segments.push([cursor, length / 2]);

  return (
    <group
      position={position}
      rotation={axis === 'z' ? [0, Math.PI / 2, 0] : [0, 0, 0]}
    >
      {segments.map(([start, end], index) => {
        const segmentLength = end - start;
        const center = (start + end) / 2;
        return (
          <group key={`segment-${index}`} position={[center, 0, 0]}>
            <mesh position={[0, 0.08, 0]}>
              <boxGeometry args={[segmentLength, 0.16, 0.16]} />
              <meshStandardMaterial color="#C9B9A7" />
            </mesh>
            <mesh position={[0, 1.18, 0]}>
              <boxGeometry args={[segmentLength, 2.04, 0.075]} />
              <meshStandardMaterial color="#BCE3DC" transparent opacity={0.28} />
            </mesh>
            <mesh position={[0, 2.25, 0]}>
              <boxGeometry args={[segmentLength, 0.12, 0.16]} />
              <meshStandardMaterial color="#303B3B" />
            </mesh>
            {[-segmentLength / 2, segmentLength / 2].map((x) => (
              <mesh key={x} position={[x, 1.18, 0]}>
                <boxGeometry args={[0.07, 2.2, 0.17]} />
                <meshStandardMaterial color="#303B3B" />
              </mesh>
            ))}
          </group>
        );
      })}
      {sortedOpenings.map((center) => (
        <group key={`door-${center}`} position={[center, 0, 0]}>
          {[-doorWidth / 2, doorWidth / 2].map((x) => (
            <mesh key={x} position={[x, 1.08, 0]}>
              <boxGeometry args={[0.08, 2.16, 0.18]} />
              <meshStandardMaterial color="#303B3B" />
            </mesh>
          ))}
          <mesh position={[0, 2.16, 0]}>
            <boxGeometry args={[doorWidth, 0.08, 0.18]} />
            <meshStandardMaterial color="#303B3B" />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function OpenOfficePod({
  position,
  accent,
}: {
  position: [number, number, number];
  accent: string;
}) {
  return (
    <group position={position}>
      <mesh position={[0, 0.72, 0]}>
        <boxGeometry args={[2.3, 0.12, 1.25]} />
        <meshStandardMaterial color="#D8C6AF" />
      </mesh>
      {[-1.02, 1.02].map((x) =>
        [-0.48, 0.48].map((z) => (
          <mesh key={`${x}-${z}`} position={[x, 0.36, z]}>
            <boxGeometry args={[0.1, 0.72, 0.1]} />
            <meshStandardMaterial color="#6D6256" />
          </mesh>
        ))
      )}
      {[-0.5, 0.5].map((x) => (
        <group key={x}>
          <mesh position={[x, 1.0, 0]}>
            <boxGeometry args={[0.72, 0.42, 0.07]} />
            <meshStandardMaterial color="#30383D" />
          </mesh>
          <mesh position={[x, 0.78, 0.035]}>
            <boxGeometry args={[0.78, 0.045, 0.08]} />
            <meshStandardMaterial color={accent} />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh key={side} position={[x, 0.38, side * 0.9]}>
              <boxGeometry args={[0.42, 0.55, 0.42]} />
              <meshStandardMaterial color="#71817C" />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

function ConferenceTable({
  position,
  size,
}: {
  position: [number, number, number];
  size: [number, number];
}) {
  return (
    <group position={position}>
      <mesh position={[0, 0.72, 0]}>
        <boxGeometry args={[size[0], 0.12, size[1]]} />
        <meshStandardMaterial color="#8A674A" />
      </mesh>
      {[-size[0] / 2 + 0.15, size[0] / 2 - 0.15].map((x) =>
        [-size[1] / 2 + 0.15, size[1] / 2 - 0.15].map((z) => (
          <mesh key={`${x}-${z}`} position={[x, 0.36, z]}>
            <boxGeometry args={[0.1, 0.72, 0.1]} />
            <meshStandardMaterial color="#5F5145" />
          </mesh>
        ))
      )}
      {[-1, 1].map((side) =>
        [-0.65, 0, 0.65].map((offset) => (
          <mesh
            key={`${side}-${offset}`}
            position={[offset, 0.34, side * (size[1] / 2 + 0.42)]}
          >
            <boxGeometry args={[0.42, 0.62, 0.4]} />
            <meshStandardMaterial color="#687B76" />
          </mesh>
        ))
      )}
    </group>
  );
}

function DioramaArchitecture({
  shelfAlert,
  approvedCount,
  reducedMotion,
}: {
  shelfAlert: ShelfAlertSummary;
  approvedCount: number;
  reducedMotion: boolean;
}) {
  const floorTex = useMemo(() => createTileFloorTexture('#EFE9E1', '#DCD2C5'), []);
  const hqScreenTex = useMemo(
    () =>
      createScreenTexture(
        'MC OPERATIONS',
        'ĐIỀU PHỐI CHUỖI CUNG ỨNG',
        '#6CE0C8',
        [52, 84, 68, 95, 76]
      ),
    []
  );

  useEffect(() => {
    return () => {
      floorTex.dispose();
      hqScreenTex.dispose();
    };
  }, [floorTex, hqScreenTex]);

  const badgeColor =
    shelfAlert.level === 'red'
      ? '#B44332'
      : shelfAlert.level === 'yellow'
        ? '#D99B26'
        : '#2F5D50';

  return (
    <>
      {/* Sàn cắt lớp giúp thấy rõ toàn bộ mặt bằng văn phòng */}
      {/* Keep the slab below the tile plane to prevent z-fighting while orbiting. */}
      <mesh position={[0, -0.11, 0]}>
        <boxGeometry args={[24.5, 0.18, 17.4]} />
        <meshStandardMaterial color="#3B2A20" />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
        <planeGeometry args={[24.1, 17.0]} />
        <meshStandardMaterial map={floorTex} />
      </mesh>

      {/* Hai trục hành lang nối các phòng ban và để nhân sự di chuyển */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
        <planeGeometry args={[24.0, 0.62]} />
        <meshStandardMaterial color="#252A30" />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.014, -2.05]}>
        <planeGeometry args={[24.0, 0.58]} />
        <meshStandardMaterial color="#252A30" />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.014, 2.05]}>
        <planeGeometry args={[24.0, 0.58]} />
        <meshStandardMaterial color="#252A30" />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.016, 0]}>
        <planeGeometry args={[0.62, 4.1]} />
        <meshStandardMaterial color="#252A30" />
      </mesh>

      {/* Vách ngoài và hệ phòng bằng kính, có cửa mở thông vào hành lang */}
      <mesh position={[0, 1.15, -8.55]}>
        <boxGeometry args={[24.4, 2.3, 0.18]} />
        <meshStandardMaterial color="#DFD6CA" />
      </mesh>
      <mesh position={[0, 1.85, -8.43]}>
        <boxGeometry args={[21.8, 0.8, 0.05]} />
        <meshStandardMaterial color="#BCE3DC" transparent opacity={0.32} />
      </mesh>
      <mesh position={[-12.15, 1.15, 0]}>
        <boxGeometry args={[0.18, 2.3, 17.2]} />
        <meshStandardMaterial color="#DFD6CA" />
      </mesh>
      <mesh position={[12.15, 1.15, 0]}>
        <boxGeometry args={[0.18, 2.3, 17.2]} />
        <meshStandardMaterial color="#DFD6CA" />
      </mesh>
      {[-7.225, 7.225].map((x) => (
        <mesh key={x} position={[x, 1.15, 8.55]}>
          <boxGeometry args={[9.65, 2.3, 0.18]} />
          <meshStandardMaterial color="#DFD6CA" />
        </mesh>
      ))}
      <mesh position={[-2.35, 1.08, 8.55]}>
        <boxGeometry args={[0.12, 2.16, 0.22]} />
        <meshStandardMaterial color="#303B3B" />
      </mesh>
      <mesh position={[2.35, 1.08, 8.55]}>
        <boxGeometry args={[0.12, 2.16, 0.22]} />
        <meshStandardMaterial color="#303B3B" />
      </mesh>
      <PartitionWall position={[0, 0, -2.8]} length={24} openings={[-9.6, -4.8, 0, 4.8, 9.6]} />
      {[-7.2, -2.4, 2.4, 7.2].map((x) => (
        <PartitionWall key={`north-${x}`} position={[x, 0, -5.65]} length={5.7} axis="z" />
      ))}
      <PartitionWall position={[0, 0, 2.8]} length={24} openings={[-9, -3, 3, 9]} />
      {[-6, 0, 6].map((x) => (
        <PartitionWall key={`south-${x}`} position={[x, 0, 5.05]} length={3.5} axis="z" />
      ))}
      <PartitionWall position={[0, 0, 7.35]} length={24} openings={[-9, -3, 0, 3, 9]} />

      {/* Cột khung ở bốn góc mặt bằng */}
      {[
        [-12.05, -8.45],
        [12.05, -8.45],
        [-12.05, 8.45],
        [12.05, 8.45],
      ].map(([cx, cz], i) => (
        <mesh key={i} position={[cx, 1.55, cz]}>
          <boxGeometry args={[0.28, 2.6, 0.28]} />
          <meshStandardMaterial color="#232930" />
        </mesh>
      ))}

      {/* Kho tiếp nhận và kệ FEFO */}
      <group position={[-9.5, 0, 5.0]}>
        {[-0.8, 0.8].map((x) => (
          <group key={x} position={[x, 0, -0.8]}>
            <mesh position={[0, 1.0, 0]}>
              <boxGeometry args={[0.22, 2.0, 2.2]} />
              <meshStandardMaterial color="#5A4336" />
            </mesh>
            {[-0.65, 0, 0.65].map((y) => (
              <mesh key={y} position={[0, y + 0.35, 0]}>
                <boxGeometry args={[1.8, 0.08, 2.0]} />
                <meshStandardMaterial color="#A8896D" />
              </mesh>
            ))}
          </group>
        ))}
        <group position={[0, 0, 1.0]}>
          <mesh position={[0, 0.75, 0]}>
            <boxGeometry args={[1.0, 1.5, 0.65]} />
            <meshStandardMaterial color="#FCF8F2" />
          </mesh>
          <mesh position={[0.52, 1.1, 0]}>
            <boxGeometry args={[0.06, 0.34, 0.55]} />
            <meshStandardMaterial color={badgeColor} />
          </mesh>
          <Html position={[0, 1.72, 0]} center zIndexRange={[8, 0]}>
            <div
              style={{ borderColor: badgeColor }}
              className="whitespace-nowrap rounded-lg border-2 bg-[#FCF8F2] px-2 py-1 text-[11px] font-bold text-[#3B2A20] shadow-md"
            >
              <span style={{ color: badgeColor }}>●</span> FEFO:{' '}
              {shelfAlert.expiredCount > 0
                ? `${shelfAlert.expiredCount} lô quá hạn`
                : shelfAlert.soonCount > 0
                  ? `${shelfAlert.soonCount} lô ≤ 7 ngày`
                  : 'An toàn'}
            </div>
          </Html>
        </group>
      </group>
      <ConferenceTable position={[-9.6, 0, -5.7]} size={[2.9, 1.45]} />
      <OpenOfficePod position={[-6.0, 0, 0.2]} accent="#2F5D50" />
      <OpenOfficePod position={[6.0, 0, 0.2]} accent="#B9783F" />

      {/* Pantry nội bộ, tách khỏi khu làm việc chung */}
      <group position={[9.6, 0, -5.8]}>
        <mesh position={[0, 0.55, 0]}>
          <boxGeometry args={[2.8, 1.1, 0.75]} />
          <meshStandardMaterial color="#71817C" />
        </mesh>
        <mesh position={[0, 1.13, 0]}>
          <boxGeometry args={[2.85, 0.08, 0.8]} />
          <meshStandardMaterial color="#D8C6AF" />
        </mesh>
        <mesh position={[-0.75, 1.35, 0]}>
          <boxGeometry args={[0.45, 0.36, 0.4]} />
          <meshStandardMaterial color="#F1E9DD" />
        </mesh>
        <mesh position={[0.78, 0.95, -0.1]}>
          <boxGeometry args={[0.72, 0.72, 0.55]} />
          <meshStandardMaterial color="#DDE4E0" />
        </mesh>
      </group>

      {/* Phòng tài chính, phòng dự án và ban điều hành */}
      <DeskStation
        position={[-3.1, 0, 5.0]}
        screenTitle="NGÂN SÁCH & 3-WAY"
        screenSub="TUÂN THỦ · ĐỐI CHIẾU"
        accent="#6CE0C8"
        bars={[90, 75, 42, 88, 66]}
        reducedMotion={reducedMotion}
      />
      <ConferenceTable position={[3.0, 0, 5.0]} size={[3.4, 1.4]} />
      <DeskStation
        position={[9.0, 0, 5.0]}
        screenTitle="MC OPERATIONS"
        screenSub="ĐIỀU HÀNH · PHÊ DUYỆT"
        accent="#B9783F"
        bars={[52, 84, 68, 95, 76]}
        reducedMotion={reducedMotion}
      />
      {approvedCount > 0 && (
        <Html position={[9, 2.0, 5]} center zIndexRange={[8, 0]}>
          <div className="whitespace-nowrap rounded border-2 border-[#2F5D50] bg-[#FCF8F2] px-2 py-0.5 text-[10px] font-extrabold text-[#2F5D50]">
            ĐÃ DUYỆT ({approvedCount})
          </div>
        </Html>
      )}
      <group position={[0, 0, 7.85]}>
        <mesh position={[0, 0.68, 0]}>
          <boxGeometry args={[3.2, 0.16, 0.68]} />
          <meshStandardMaterial color="#6A452C" />
        </mesh>
        <mesh position={[0, 0.32, 0.22]}>
          <boxGeometry args={[3.0, 0.58, 0.12]} />
          <meshStandardMaterial color="#3B2A20" />
        </mesh>
        <Html position={[0, 1.25, 0]} center zIndexRange={[8, 0]}>
          <div className="whitespace-nowrap rounded-lg bg-[#FCF8F2] px-3 py-1 text-xs font-bold tracking-widest text-[#3B2A20] shadow">
            LỄ TÂN · MC COFFE
          </div>
        </Html>
      </group>
      <mesh position={[0, 1.65, 8.42]}>
        <planeGeometry args={[2.8, 1.35]} />
        <meshBasicMaterial map={hqScreenTex} />
      </mesh>

      {/* Workstation theo đúng phòng chức năng ở dãy trên */}
      <DeskStation
        position={[-4.8, 0, -5.75]}
        screenTitle="DỰ BÁO & FEFO"
        screenSub="TỒN KHO · NHU CẦU"
        accent="#2F5D50"
        bars={[45, 78, 62, 92, 55]}
        reducedMotion={reducedMotion}
      />
      <DeskStation
        position={[0, 0, -5.75]}
        screenTitle="NGUỒN CUNG"
        screenSub="NHÀ CUNG CẤP · RỦI RO"
        accent="#B9783F"
        bars={[88, 64, 72, 95, 81]}
        reducedMotion={reducedMotion}
      />
      <DeskStation
        position={[4.8, 0, -5.75]}
        screenTitle="THU MUA & RFQ"
        screenSub="ĐÀM PHÁN · ĐƠN HÀNG"
        accent="#E09F5A"
        bars={[60, 74, 85, 50, 90]}
        reducedMotion={reducedMotion}
      />
    </>
  );
}

function CameraController({
  selectedZone,
  cameraPreset,
  resetSignal,
  isMobile,
}: {
  selectedZone: ZoneDefinition | null;
  cameraPreset: CameraPreset;
  resetSignal: number;
  isMobile: boolean;
}) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const { camera } = useThree();
  const targetPos = useRef(new THREE.Vector3(0, isMobile ? 25 : 15, isMobile ? 32 : 20));
  const targetLook = useRef(new THREE.Vector3(0, 0.4, 0));
  const isAnimating = useRef(false);

  useEffect(() => {
    if (selectedZone) {
      const [zx, , zz] = selectedZone.center;
      targetLook.current.set(zx, 0.8, zz);
      targetPos.current.set(zx + 2.8, 6.2, zz + 7.2);
      isAnimating.current = true;
      return;
    }

    if (cameraPreset === 'top') {
      targetLook.current.set(0, 0, 0);
      targetPos.current.set(0, isMobile ? 26 : 21, 0.1);
    } else if (cameraPreset === 'front') {
      targetLook.current.set(0, 0.8, 0);
      targetPos.current.set(0, 5.5, isMobile ? 24 : 18.5);
    } else {
      targetLook.current.set(0, 0.4, 0);
      targetPos.current.set(0, isMobile ? 25 : 15, isMobile ? 32 : 20);
    }
    isAnimating.current = true;
  }, [selectedZone, cameraPreset, resetSignal, isMobile]);

  useFrame(() => {
    if (!isAnimating.current || !controlsRef.current) return;
    camera.position.lerp(targetPos.current, 0.09);
    controlsRef.current.target.lerp(targetLook.current, 0.09);
    controlsRef.current.update();
    if (camera.position.distanceTo(targetPos.current) < 0.08) {
      isAnimating.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enableDamping
      dampingFactor={0.08}
      enablePan={!isMobile}
      minDistance={6}
      maxDistance={48}
      maxPolarAngle={Math.PI / 2.15}
      onStart={() => {
        isAnimating.current = false;
      }}
    />
  );
}

function FpsReporter({ onFps }: { onFps: (fps: number) => void }) {
  const frames = useRef(0);
  const lastTime = useRef(0);
  useFrame(() => {
    frames.current += 1;
    const now = performance.now();
    if (lastTime.current === 0) lastTime.current = now;
    const diff = now - lastTime.current;
    if (diff >= 1000) {
      onFps(Math.round((frames.current * 1000) / diff));
      frames.current = 0;
      lastTime.current = now;
    }
  });
  return null;
}

export default function OfficeScene3D({
  characters,
  characterPaths,
  shelfAlert,
  approvedCount,
  selectedId,
  onSelectCharacter,
  lightingMode,
  cameraPreset,
  resetCameraSignal,
  transferFrom,
  transferTo,
  reducedMotion,
  isMobile,
  onFpsChange,
}: {
  characters: OfficeCharacterState[];
  characterPaths?: Partial<Record<OfficeStationId, [number, number, number][]>>;
  shelfAlert: ShelfAlertSummary;
  approvedCount: number;
  selectedId: OfficeStationId | null;
  onSelectCharacter: (id: OfficeStationId) => void;
  lightingMode: LightingTimeOfDay;
  cameraPreset: CameraPreset;
  resetCameraSignal: number;
  transferFrom: OfficeStationId | null;
  transferTo: OfficeStationId | null;
  reducedMotion: boolean;
  isMobile: boolean;
  onFpsChange: (fps: number) => void;
}) {
  const [dpr, setDpr] = useState(isMobile ? 1 : 1.5);

  const lightPalette =
    lightingMode === 'morning'
      ? { bg: '#D7E7DF', ambient: 0.92, sunColor: '#FFF5E0', sunInt: 1.25 }
      : lightingMode === 'noon'
        ? { bg: '#E5EFEA', ambient: 1.05, sunColor: '#FFFFFF', sunInt: 1.35 }
        : { bg: '#D9C9BA', ambient: 0.72, sunColor: '#FFC285', sunInt: 1.0 };

  const selectedZone = selectedId
    ? OFFICE_ZONES.find((z) => z.id === selectedId) ?? null
    : null;

  return (
    <Canvas
      dpr={dpr}
      camera={{ position: isMobile ? [0, 25, 32] : [0, 15, 20], fov: isMobile ? 58 : 48 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
    >
      <color attach="background" args={[lightPalette.bg]} />
      <PerformanceMonitor
        onDecline={() => setDpr(0.85)}
        onIncline={() => setDpr(isMobile ? 1 : 1.5)}
      />
      <FpsReporter onFps={onFpsChange} />

      <ambientLight intensity={lightPalette.ambient} color="#FFFBF5" />
      <directionalLight
        position={[10, 16, 10]}
        intensity={lightPalette.sunInt}
        color={lightPalette.sunColor}
      />
      <pointLight position={[0, 2.8, 7.7]} intensity={0.65} color="#FFD7A3" />

      <ContactShadows
        position={[0, 0.01, 0]}
        opacity={0.22}
        scale={26}
        blur={2}
        far={5}
        resolution={256}
        frames={1}
      />

      <DioramaArchitecture
        shelfAlert={shelfAlert}
        approvedCount={approvedCount}
        reducedMotion={reducedMotion}
      />

      {OFFICE_ZONES.map((zone) => (
        <ZoneFloorOutline
          key={zone.id}
          zone={zone}
          active={selectedId === zone.id}
          onSelect={() => onSelectCharacter(zone.id)}
        />
      ))}

      {/* 5 Nhân vật chính (AI Agents + Giám đốc) — có thể di chuyển mượt giữa các khu vực */}
      {characters.map((ch) => (
        <PixelCharacter
          key={ch.id}
          role={ch.id}
          position={CHARACTER_POSITIONS[ch.id]}
          movementPath={characterPaths?.[ch.id]}
          label={ch.name}
          status={ch.status}
          selected={selectedId === ch.id}
          reducedMotion={reducedMotion}
          isPrimaryAgent={true}
          isMobile={isMobile}
          onSelect={() => onSelectCharacter(ch.id)}
        />
      ))}

      <WalkingStaff
        path={INDOOR_WALKING_PATH}
        shirtColor="#4D7B68"
        trousersColor="#334640"
        phase={0.08}
        speed={0.72}
        reducedMotion={reducedMotion}
      />
      <WalkingStaff
        path={INDOOR_WALKING_PATH}
        shirtColor="#C27A4A"
        trousersColor="#4E3A31"
        phase={0.42}
        speed={0.68}
        reducedMotion={reducedMotion}
      />
      <WalkingStaff
        path={INDOOR_WALKING_PATH}
        shirtColor="#5E7184"
        trousersColor="#34404D"
        phase={0.74}
        speed={0.76}
        reducedMotion={reducedMotion}
      />

      {transferFrom && transferTo && (
        <FlyingDocument
          from={CHARACTER_POSITIONS[transferFrom]}
          to={CHARACTER_POSITIONS[transferTo]}
          active={true}
          reducedMotion={reducedMotion}
        />
      )}

      <CameraController
        selectedZone={selectedZone}
        cameraPreset={cameraPreset}
        resetSignal={resetCameraSignal}
        isMobile={isMobile}
      />
    </Canvas>
  );
}

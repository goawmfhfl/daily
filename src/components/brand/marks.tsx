import type * as React from "react";
import { cn } from "@/lib/utils";

/** 시안 B 글자 로고 · 숫자 글꼴 (/design/brand/dot 이 불러온다) */
export const OUTFIT = "var(--font-outfit), var(--font-sans)";

/**
 * 이전 시안 B "매일의 점" 로고 (/design/brand/dot 비교용. 앱 로고는 logo.tsx 의 "관찰 노트")
 * 모두 48×48 격자 위에 그린다. 바탕(타일)은 BrandTile 이 깐다.
 * small: 16~24px 에서 쓰는 굵은 판 (선·점을 키운다)
 */

export type MarkId = "orbit" | "constellation" | "calendar";

export const MARKS: { id: MarkId; name: string; desc: string; recommended?: boolean }[] = [
  {
    id: "orbit",
    name: "궤도",
    desc: "지나온 날들이 그리는 원, 그 끝에 막 도착한 오늘의 점. 지금 로고의 원과 점을 이어받아요.",
    recommended: true,
  },
  {
    id: "constellation",
    name: "이어진 점",
    desc: "하루하루의 점이 이어져 위로 오르는 선. 이야기는 가장 분명하지만 작은 크기에서 약해요.",
  },
  {
    id: "calendar",
    name: "점 달력",
    desc: "아홉 칸 달력의 점. 빠진 날은 흐리게, 오늘은 노을색으로. 습관 기록 느낌이 강해요.",
  },
];

interface MarkProps {
  id: MarkId;
  /** 지나간 날 · 선 색 */
  ink: string;
  /** 오늘의 점 색 */
  dot: string;
  small?: boolean;
  className?: string;
}

export function BrandMark({ id, ink, dot, small, className }: MarkProps) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden>
      {id === "orbit" && <Orbit ink={ink} dot={dot} small={small} />}
      {id === "constellation" && <Constellation ink={ink} dot={dot} small={small} />}
      {id === "calendar" && <Calendar ink={ink} dot={dot} small={small} />}
    </svg>
  );
}

type Part = Omit<MarkProps, "id" | "className">;

/** 280° 원호(55° → 335°, 시계 방향) + 비어 있는 80° 자리 한가운데(15°)의 점 */
function Orbit({ ink, dot, small }: Part) {
  return (
    <>
      <path
        d="M34.65 16.54 A13 13 0 1 1 18.51 12.22"
        stroke={ink}
        strokeWidth={small ? 5.5 : 4.5}
        strokeLinecap="round"
      />
      <circle cx="27.37" cy="11.44" r={small ? 4.6 : 4} fill={dot} />
    </>
  );
}

function Constellation({ ink, dot, small }: Part) {
  const pts: [number, number][] = small
    ? [[10, 37], [21, 28], [29, 31]]
    : [[9, 37], [17, 29], [25, 32], [32, 22]];
  const end: [number, number] = [39, 12];
  const line = [...pts, end].map(([x, y]) => `${x},${y}`).join(" ");
  return (
    <>
      <polyline
        points={line}
        stroke={ink}
        strokeOpacity={small ? 0.6 : 0.45}
        strokeWidth={small ? 2.6 : 1.6}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {pts.map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={small ? 3.8 : 2.8} fill={ink} />
      ))}
      <circle cx={end[0]} cy={end[1]} r={small ? 6 : 5.2} fill={dot} />
    </>
  );
}

/** 3×3 달력. 1이 기록한 날, 0이 빠진 날, 마지막 칸이 오늘 */
const DAYS = [1, 1, 0, 1, 1, 1, 1, 0];
function Calendar({ ink, dot, small }: Part) {
  const pos = [14, 24, 34];
  const r = small ? 4 : 3.4;
  return (
    <>
      {DAYS.map((on, i) => (
        <circle
          key={i}
          cx={pos[i % 3]}
          cy={pos[Math.floor(i / 3)]}
          r={r}
          fill={ink}
          fillOpacity={on ? 1 : 0.28}
        />
      ))}
      <circle cx={34} cy={34} r={small ? 5.4 : 4.8} fill={dot} />
    </>
  );
}

/** 앱 아이콘 · 파비콘처럼 둥근 네모 바탕 위에 올린 로고 */
export function BrandTile({
  id,
  tone = "night",
  size,
  className,
}: {
  id: MarkId;
  tone?: "night" | "paper";
  /** px. 24 이하이면 굵은 판을 쓴다 */
  size: number;
  className?: string;
}) {
  const night = tone === "night";
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center", className)}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.26,
        background: night ? "#161A2E" : "#F6F2EA",
        boxShadow: night ? undefined : "inset 0 0 0 1px rgb(22 26 46 / 0.08)",
      }}
      aria-hidden
    >
      <BrandMark
        id={id}
        ink={night ? "#F2ECE0" : "#161A2E"}
        dot="#FF8A3D"
        small={size <= 24}
        className="size-[78%]"
      />
    </span>
  );
}

/**
 * 글자 로고: daily 의 i 위 점이 오늘의 노을 점
 * 점 없는 ı(U+0131) 위에 점을 따로 얹는다. 글꼴은 Outfit, 줄 높이 1 기준으로 맞춘 위치
 */
export function Wordmark({
  className,
  dot = "var(--brand, #FF8A3D)",
  style,
}: {
  className?: string;
  dot?: string;
  style?: React.CSSProperties;
}) {
  return (
    <span
      role="img"
      aria-label="daily"
      className={cn("inline-flex items-baseline font-semibold tracking-[-0.035em]", className)}
      // 줄 높이는 style 로: text-[..] 와 leading-* 가 cn 에서 서로 지워진다
      style={{ fontFamily: OUTFIT, lineHeight: 1, ...style }}
    >
      <span aria-hidden>da</span>
      <span aria-hidden className="relative inline-block">
        ı
        <span
          // Outfit 기준: 줄 위끝에서 기준선까지 0.87em, 원래 i 점 중심은 기준선 위 0.64em 근처
          className="absolute left-1/2 top-[0.13em] size-[0.2em] -translate-x-1/2 rounded-full"
          style={{ background: dot }}
        />
      </span>
      <span aria-hidden>ly</span>
    </span>
  );
}

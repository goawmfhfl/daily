import type * as React from "react";
import { cn } from "@/lib/utils";

/**
 * 브랜드 "관찰 노트" (앱에 적용. 이전 시안 B "매일의 점"은 /design/brand/dot 에서 비교)
 * 나는 연구자이자 연구 대상. 모눈 위에 찍힌 점, 형광펜으로 그은 한 줄.
 * 형광펜(#F2C94C)은 종이 위에서 1.4:1 이라 그 자체로는 안 보인다 →
 * 종이 바탕에서는 늘 잉크 글자 · 잉크 테두리와 함께 쓴다 (실제 형광펜처럼).
 */

export type NbMarkId = "plot" | "highlight" | "frame";

export const NB_MARKS: { id: NbMarkId; name: string; desc: string; recommended?: boolean }[] = [
  {
    id: "plot",
    name: "모눈 위의 점",
    desc: "모눈종이에 그린 기록의 선, 그 끝에 형광펜으로 찍은 오늘. 데이터로 나를 본다는 뜻이 가장 잘 보여요.",
    recommended: true,
  },
  {
    id: "highlight",
    name: "형광펜 한 줄",
    desc: "노트의 세 줄 중 한 줄에만 형광펜. 쌓인 기록에서 중요한 한 줄을 찾아 준다는 뜻이에요. 작은 크기에서도 또렷해요.",
  },
  {
    id: "frame",
    name: "관찰 프레임",
    desc: "뷰파인더의 네 모서리 안에 잡힌 점 하나. '지켜본다'는 느낌이 가장 강하고 단순해요.",
  },
];

export const NB_COLORS = [
  { name: "종이", hex: "#F4F1E8", use: "라이트 배경 · 다크 글자" },
  { name: "잉크", hex: "#1F2A44", use: "글자 · 주요 버튼 · 로고 바탕" },
  { name: "연필", hex: "#8B8E97", use: "모눈 · 흐린 글자 · 보조선" },
  { name: "형광펜", hex: "#F2C94C", use: "오늘의 점 · 강조 배경 (글자 아래에만)" },
] as const;

export type NbTokens = Record<`--${string}`, string>;

/** 앱 전체 값은 globals.css 에 있다. 여기 값은 /design/brand 의 라이트 · 다크 고정 미리보기와 토큰 표에 쓰므로 같게 유지한다 */
export const NB_LIGHT: NbTokens = {
  "--bg": "#F4F1E8",
  "--surface": "#FFFEFA",
  "--surface-2": "#ECE8DC",
  "--surface-3": "#E2DDCE",
  "--border": "#DED8C8",
  "--border-strong": "#C6BFAC",
  "--fg": "#1F2A44",
  "--fg-muted": "#5C6273",
  "--fg-subtle": "#8B8E97",
  "--primary": "#1F2A44",
  "--primary-fg": "#F4F1E8",
  "--accent": "#2C4FA8",
  "--accent-soft": "#E6ECF8",
  "--accent-fg": "#FFFFFF",
  "--brand": "#F2C94C",
  "--hi-soft": "#FBEFB8",
  "--grid": "rgb(31 42 68 / 0.07)",
  "--mark-ring": "transparent",
};

export const NB_DARK: NbTokens = {
  "--bg": "#14181F",
  "--surface": "#1B202A",
  "--surface-2": "#232936",
  "--surface-3": "#2C3342",
  "--border": "#2A303C",
  "--border-strong": "#3A4252",
  "--fg": "#ECE7DA",
  "--fg-muted": "#A3A39C",
  "--fg-subtle": "#70737C",
  "--primary": "#ECE7DA",
  "--primary-fg": "#1F2A44",
  "--accent": "#8FB0FF",
  "--accent-soft": "#25325A",
  "--accent-fg": "#14181F",
  "--brand": "#F2C94C",
  "--hi-soft": "#3A3418",
  "--grid": "rgb(236 231 218 / 0.05)",
  "--mark-ring": "#1F2A44",
};

export const NB_TOKEN_LABELS: [keyof NbTokens, string][] = [
  ["--bg", "배경"],
  ["--surface", "표면"],
  ["--border", "경계"],
  ["--fg", "글자"],
  ["--fg-muted", "보조 글자"],
  ["--fg-subtle", "흐린 글자"],
  ["--accent", "만년필 파랑"],
  ["--accent-soft", "강조 배경"],
  ["--hi-soft", "형광 배경"],
  ["--brand", "형광펜"],
];

/** 검산한 대비 (WCAG) */
export const NB_CONTRAST = [
  { label: "잉크 / 종이", ratio: "12.6 : 1" },
  { label: "만년필 파랑 / 종이", ratio: "6.7 : 1" },
  { label: "만년필 파랑 / 강조 배경", ratio: "6.4 : 1" },
  { label: "잉크 / 형광 배경", ratio: "12.3 : 1" },
  { label: "형광펜 / 잉크 바탕", ratio: "9.0 : 1" },
  { label: "다크 글자 / 밤 연구실", ratio: "14.4 : 1" },
  { label: "형광펜 / 종이 (글자 아래에만)", ratio: "1.4 : 1" },
];

interface MarkProps {
  id: NbMarkId;
  ink: string;
  hi: string;
  /** 종이처럼 밝은 바탕: 형광펜 점에 잉크 테두리를 두른다 */
  onLight?: boolean;
  /** 형광펜 점 테두리 색을 직접 (테마에 따라 바뀌는 CSS 변수 등). onLight 보다 우선 */
  ring?: string;
  small?: boolean;
  className?: string;
}

export function NbMark({ id, ink, hi, onLight, ring, small, className }: MarkProps) {
  const r = ring ?? (onLight ? ink : undefined);
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden>
      {id === "plot" && <Plot ink={ink} hi={hi} ring={r} small={small} />}
      {id === "highlight" && <Highlight ink={ink} hi={hi} small={small} />}
      {id === "frame" && <Frame ink={ink} hi={hi} ring={r} small={small} />}
    </svg>
  );
}

type Part = Omit<MarkProps, "id" | "className" | "onLight">;

function Plot({ ink, hi, ring, small }: Part) {
  const grid = [14, 24, 34];
  return (
    <>
      {!small &&
        grid.map((g) => (
          <g key={g} stroke={ink} strokeOpacity={0.22} strokeWidth={1}>
            <line x1={g} y1={8} x2={g} y2={40} />
            <line x1={8} y1={g} x2={40} y2={g} />
          </g>
        ))}
      <polyline
        points="9,38 19,29 27,32 36,15"
        stroke={ink}
        strokeWidth={small ? 4.2 : 3}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx={36}
        cy={15}
        r={small ? 6.5 : 5.5}
        fill={hi}
        stroke={ring}
        strokeWidth={ring ? (small ? 2.5 : 2) : undefined}
      />
    </>
  );
}

function Highlight({ ink, hi, small }: Part) {
  if (small) {
    return (
      <>
        <rect x={7} y={20} width={34} height={12} rx={2.5} fill={hi} transform="rotate(-4 24 26)" />
        <line x1={11} y1={14} x2={33} y2={14} stroke={ink} strokeWidth={4.5} strokeLinecap="round" />
        <line x1={11} y1={26} x2={37} y2={26} stroke={ink} strokeWidth={4.5} strokeLinecap="round" />
        <line x1={11} y1={37} x2={27} y2={37} stroke={ink} strokeWidth={4.5} strokeLinecap="round" />
      </>
    );
  }
  return (
    <>
      <rect x={8} y={19.5} width={32} height={10} rx={2} fill={hi} transform="rotate(-4 24 24.5)" />
      <line x1={12} y1={14} x2={34} y2={14} stroke={ink} strokeWidth={3} strokeLinecap="round" />
      <line x1={12} y1={24.5} x2={37} y2={24.5} stroke={ink} strokeWidth={3} strokeLinecap="round" />
      <line x1={12} y1={35} x2={28} y2={35} stroke={ink} strokeWidth={3} strokeLinecap="round" />
    </>
  );
}

function Frame({ ink, hi, ring, small }: Part) {
  const w = small ? 4.6 : 3.5;
  return (
    <>
      <g stroke={ink} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 19 V10 H19" />
        <path d="M29 10 H38 V19" />
        <path d="M38 29 V38 H29" />
        <path d="M19 38 H10 V29" />
      </g>
      <circle
        cx={24}
        cy={24}
        r={small ? 7 : 6}
        fill={hi}
        stroke={ring}
        strokeWidth={ring ? (small ? 2.5 : 2) : undefined}
      />
    </>
  );
}

/** 잉크 · 종이 타일 위의 로고 (앱 아이콘 · 파비콘) */
export function NbTile({
  id,
  tone = "ink",
  size,
  className,
}: {
  id: NbMarkId;
  tone?: "ink" | "paper";
  size: number;
  className?: string;
}) {
  const dark = tone === "ink";
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center", className)}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.24,
        background: dark ? "#1F2A44" : "#F4F1E8",
        boxShadow: dark ? undefined : "inset 0 0 0 1px rgb(31 42 68 / 0.1)",
      }}
      aria-hidden
    >
      <NbMark
        id={id}
        ink={dark ? "#F4F1E8" : "#1F2A44"}
        hi="#F2C94C"
        onLight={!dark}
        small={size <= 24}
        className="size-[80%]"
      />
    </span>
  );
}

/**
 * 글자 로고: 명조(함렛, 루트 레이아웃의 --font-hahmlet)로 쓴 daily 의 기준선에 형광펜을 한 번 긋는다
 * 줄 높이 1 기준 함렛은 줄 아래끝에서 기준선까지 0.065em. 형광펜은 기준선 ±0.12em 만 덮어
 * 다크 바탕에서도 밝은 글자가 노랑에 묻히지 않게 했다. 살짝 기울여 손으로 그은 느낌
 */
export function NbWordmark({
  className,
  hi = "var(--brand, #F2C94C)",
  style,
}: {
  className?: string;
  hi?: string;
  style?: React.CSSProperties;
}) {
  return (
    <span
      role="img"
      aria-label="daily"
      className={cn("relative inline-block font-semibold tracking-[-0.02em]", className)}
      // 줄 높이는 style 로: text-[..] 와 leading-* 가 cn 에서 서로 지워진다
      style={{ fontFamily: 'var(--font-hahmlet), "Hahmlet", serif', lineHeight: 1, ...style }}
    >
      <span
        aria-hidden
        className="absolute -inset-x-[0.12em] -bottom-[0.055em] h-[0.24em] -rotate-1 rounded-[0.06em]"
        style={{ background: hi }}
      />
      <span aria-hidden className="relative">
        daily
      </span>
    </span>
  );
}

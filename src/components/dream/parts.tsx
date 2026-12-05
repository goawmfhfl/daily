"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, Check, ChevronLeft, ChevronRight, Pause, Unlink } from "lucide-react";
import { cn, relativeDayLabel } from "@/lib/utils";
import type { CellProgress, CategoryStats } from "@/lib/dream-progress";
import type { DreamCellRow } from "@/lib/types";

/** 두 겹 고리: 바깥 = 꾸준함(반복 칸), 안 = 도달(한 번·숫자 칸). 해당 칸이 없으면 그 고리는 그리지 않는다 */
export function Rings({
  consistency,
  reach,
  color,
  size = 40,
  className,
}: {
  consistency: number | null;
  reach: number | null;
  color: string;
  size?: number;
  className?: string;
}) {
  const stroke = size >= 56 ? 6 : size >= 36 ? 4.5 : 3.5;
  const gap = stroke * 0.6;
  const outer = size / 2 - stroke / 2;
  const inner = outer - stroke - gap;
  const ring = (r: number, v: number | null, faint: number) => {
    const c = 2 * Math.PI * r;
    return (
      <>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeOpacity={faint} strokeWidth={stroke} />
        {v !== null && v > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${c * Math.min(1, v)} ${c}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            className="transition-[stroke-dasharray] duration-500"
          />
        )}
      </>
    );
  };
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={cn("shrink-0", className)} aria-hidden>
      {consistency !== null && ring(outer, consistency, 0.16)}
      {reach !== null && ring(consistency !== null ? inner : outer, reach, 0.16)}
      {consistency === null && reach === null && (
        <circle cx={size / 2} cy={size / 2} r={outer} fill="none" stroke="var(--border-strong)" strokeDasharray="2 3" strokeWidth={1.5} />
      )}
    </svg>
  );
}

/** 얇은 진척 막대 */
export function Bar({ value, color, className }: { value: number | null; color: string; className?: string }) {
  return (
    <div className={cn("h-1.5 overflow-hidden rounded-full", className)} style={{ background: `color-mix(in oklab, ${color} 16%, transparent)` }}>
      {value !== null && value > 0 && (
        <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.min(100, value * 100)}%`, background: color }} />
      )}
    </div>
  );
}

export function Trend({ dir }: { dir: "up" | "down" | null }) {
  if (!dir) return null;
  return dir === "up" ? (
    <ArrowUp className="size-3 text-success" aria-label="지난 기간보다 늘어남" />
  ) : (
    <ArrowDown className="size-3 text-subtle" aria-label="지난 기간보다 줄어듦" />
  );
}

/** "오늘 움직임" · "3일 전" · "14일째 멈춤" */
export function MovedLabel({ stats, today, className }: { stats: CategoryStats; today: string; className?: string }) {
  if (stats.stalledDays !== null) {
    return <span className={cn("text-subtle", className)}>{stats.stalledDays}일째 멈춤</span>;
  }
  if (!stats.lastMoved) return <span className={cn("text-subtle", className)}>{stats.countable ? "아직 움직임 없음" : ""}</span>;
  const label = relativeDayLabel(stats.lastMoved, today);
  return <span className={cn("text-muted", className)}>마지막 움직임 {label}</span>;
}

/** 칸 진척 표시 (칸 아래 작은 줄) */
export function CellIndicator({
  cell,
  p,
  color,
  checkedToday,
  dense,
}: {
  cell: DreamCellRow;
  p: CellProgress | undefined;
  color: string;
  checkedToday?: boolean;
  dense?: boolean;
}) {
  if (!p || cell.kind === "note") return null;
  if (p.status === "paused") {
    return (
      <span className="inline-flex items-center gap-0.5 text-micro text-subtle">
        <Pause className="size-2.5" /> 쉼
      </span>
    );
  }
  if (p.status === "unlinked") {
    return (
      <span className="inline-flex items-center gap-0.5 text-micro text-warning">
        <Unlink className="size-2.5" /> {dense ? "" : "활동 없음"}
      </span>
    );
  }
  if (cell.kind === "task") {
    return p.done ? (
      <span className="inline-flex items-center gap-0.5 text-micro font-semibold" style={{ color }}>
        <Check className="size-3" strokeWidth={3} /> {dense ? "" : "끝냄"}
      </span>
    ) : p.sub ? (
      <span className={cn("text-micro", p.overdue ? "text-warning" : "text-subtle")}>{dense ? "" : p.sub}</span>
    ) : null;
  }
  return (
    <div className="flex w-full items-center gap-1">
      <Bar value={p.value} color={color} className={cn("min-w-0 flex-1", dense ? "h-1" : "h-1.5")} />
      {!dense && (
        <span className="shrink-0 text-micro tabular text-muted">
          {checkedToday ? <Check className="inline size-3" strokeWidth={3} style={{ color }} /> : null}
          {p.label}
        </span>
      )}
    </div>
  );
}

/** 카테고리 색 점 */
export function CatDot({ color, className }: { color: string; className?: string }) {
  return <span className={cn("inline-block size-2 shrink-0 rounded-full", className)} style={{ background: color }} aria-hidden />;
}

/** ‹ 이번 달 › 기간 넘기기 (앞으로는 지금 기간까지만) */
export function PeriodStepper({
  label,
  sub,
  onPrev,
  onNext,
  canNext,
  canPrev = true,
}: {
  label: React.ReactNode;
  sub?: React.ReactNode;
  onPrev: () => void;
  onNext: () => void;
  canNext: boolean;
  canPrev?: boolean;
}) {
  const btn =
    "inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-foreground disabled:pointer-events-none disabled:opacity-30";
  return (
    <div className="inline-flex items-center gap-1">
      <button type="button" onClick={onPrev} disabled={!canPrev} className={btn} aria-label="이전 기간">
        <ChevronLeft className="size-4" />
      </button>
      <div className="min-w-28 text-center">
        <p className="text-body font-semibold">{label}</p>
        {sub && <p className="text-micro text-subtle">{sub}</p>}
      </div>
      <button type="button" onClick={onNext} disabled={!canNext} className={btn} aria-label="다음 기간">
        <ChevronRight className="size-4" />
      </button>
    </div>
  );
}

/** 최근 12주 움직인 날 (한 칸 = 한 주, 짙을수록 많이 움직임) */
export function WeekStrip({ weeks, color, className }: { weeks: { start: string; days: number }[]; color: string; className?: string }) {
  return (
    <div className={cn("flex items-end gap-[3px]", className)} role="img" aria-label={`최근 ${weeks.length}주 움직인 날: ${weeks.map((w) => w.days).join(", ")}`}>
      {weeks.map((w) => (
        <span
          key={w.start}
          title={`${w.start.slice(5).replace("-", ".")} 주 · ${w.days}일`}
          className="h-4 w-2.5 rounded-[3px]"
          style={{
            background: w.days === 0 ? "var(--surface-3)" : `color-mix(in oklab, ${color} ${Math.round(30 + (Math.min(w.days, 7) / 7) * 70)}%, var(--surface))`,
          }}
        />
      ))}
    </div>
  );
}

"use client";

import * as React from "react";
import { CircleCheck, Compass, Hash, Plus, Repeat, Star } from "lucide-react";
import { catColor } from "@/lib/dream";
import { cn } from "@/lib/utils";
import type { DreamCategoryRow, DreamCellKind, DreamCellRow } from "@/lib/types";
import { CellIndicator, MovedLabel, Rings } from "./parts";
import type { DreamModel } from "./model";

export const KIND_ICON: Record<DreamCellKind, typeof Repeat> = {
  note: Compass,
  habit: Repeat,
  task: CircleCheck,
  number: Hash,
};

/** 진척만큼 카테고리 색이 짙어지는 바탕 */
export function tint(color: string, v: number | null, base = 5) {
  const amount = v === null ? base : base + Math.round(Math.min(1, Math.max(0, v)) * 24);
  return `color-mix(in oklab, ${color} ${amount}%, var(--surface))`;
}

export function edge(color: string, amount = 24) {
  return `color-mix(in oklab, ${color} ${amount}%, var(--border))`;
}

/** 카테고리 칸 위쪽의 진한 색 띠 (고른 색이 바로 보이게) */
export function band(color: string, px = 4) {
  return `inset 0 ${px}px 0 ${color}`;
}

/** 실천 칸 하나 (3×3 확대 보기는 md, 9×9 전체 보기는 sm) */
export function CellTile({
  model,
  cell,
  color,
  size = "md",
  onClick,
}: {
  model: DreamModel;
  cell: DreamCellRow;
  color: string;
  size?: "sm" | "md";
  onClick: () => void;
}) {
  const p = model.stats.get(cell.category_id)?.progress.get(cell.id);
  const focus = model.focus.has(cell.id);
  const Icon = focus ? Star : KIND_ICON[cell.kind];
  const checkedToday = cell.kind === "habit" && !!cell.habit_id && !!model.ctx.checks.get(cell.habit_id)?.has(model.today);
  const v = cell.kind === "note" ? null : cell.kind === "task" ? (p?.done ? 1 : 0) : (p?.value ?? null);
  const sm = size === "sm";
  return (
    <button
      type="button"
      onClick={onClick}
      title={cell.title}
      aria-label={`${cell.title}${focus ? " · 이번 주 집중" : ""}${p?.label ? ` · ${p.label}` : ""}`}
      className={cn(
        "@container relative flex h-full w-full flex-col justify-between overflow-hidden border text-left transition-[transform,box-shadow] duration-150 hover:-translate-y-px hover:shadow-sm focus-visible:outline-2 focus-visible:outline-accent",
        sm ? "gap-0.5 rounded-md p-1 lg:p-1.5" : "gap-1 rounded-lg p-2 sm:p-2.5",
        focus && "ring-2 ring-accent ring-offset-1 ring-offset-background",
        p?.status === "paused" && "opacity-60",
      )}
      style={{ background: tint(color, v), borderColor: edge(color) }}
    >
      <span className={cn("flex items-start gap-1", sm ? "text-[length:clamp(10px,13cqi,19px)] leading-tight sm:text-[length:clamp(12px,13cqi,19px)]" : "text-[length:clamp(13px,10cqi,18px)] font-medium leading-snug")}>
        <span className="line-clamp-3 min-w-0 flex-1 break-keep">{cell.title}</span>
        {!sm && <Icon className={cn("mt-0.5 size-3 shrink-0", focus ? "fill-accent text-accent" : "text-subtle")} aria-hidden />}
      </span>
      <CellIndicator cell={cell} p={p} color={color} checkedToday={checkedToday} dense={sm} />
    </button>
  );
}

/** 빈 자리 */
export function EmptyTile({
  label,
  size = "md",
  onClick,
  disabled,
}: {
  label: string;
  size?: "sm" | "md";
  onClick?: () => void;
  disabled?: boolean;
}) {
  if (disabled || !onClick) {
    return <div className={cn("h-full w-full border border-dashed border-border/70", size === "sm" ? "rounded-md" : "rounded-lg")} aria-hidden />;
  }
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cn(
        "flex h-full w-full flex-col items-center justify-center gap-1 border border-dashed border-border-strong/60 text-subtle transition-colors hover:border-accent hover:bg-accent-soft/40 hover:text-accent focus-visible:outline-2 focus-visible:outline-accent",
        size === "sm" ? "rounded-md" : "rounded-lg",
      )}
    >
      <Plus className={size === "sm" ? "size-3" : "size-4"} />
      {size === "md" && <span className="text-micro">{label}</span>}
    </button>
  );
}

/** 3×3 한눈에 보기의 카테고리 칸 */
export function CategoryTile({ model, cat, onClick }: { model: DreamModel; cat: DreamCategoryRow; onClick: () => void }) {
  const stats = model.stats.get(cat.id);
  const color = catColor(cat);
  const n = model.cellSlots.get(cat.id)?.size ?? 0;
  const v = stats ? (stats.consistency ?? stats.reach) : null;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${cat.name} 열기`}
      className={cn(
        "@container flex h-full w-full flex-col justify-between overflow-hidden rounded-xl border p-2 text-left transition-[transform,box-shadow] duration-150 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-accent sm:p-3",
        stats?.stalledDays != null && "border-dashed",
      )}
      style={{ background: tint(color, v, 16), borderColor: edge(color, 50), boxShadow: band(color) }}
    >
      <span className="flex items-start justify-between gap-1">
        <span className="text-heading leading-none sm:text-title">{cat.emoji ?? "·"}</span>
        {stats && <Rings consistency={stats.consistency} reach={stats.reach} color={color} size={30} />}
      </span>
      <span className="min-w-0">
        <span className="line-clamp-2 break-keep text-[length:clamp(14px,11cqi,20px)] font-semibold leading-snug">{cat.name}</span>
        <span className="mt-0.5 block truncate text-micro">
          {n === 0 ? <span className="text-subtle">칸을 채워 보세요</span> : stats ? <MovedLabel stats={stats} today={model.today} /> : null}
        </span>
      </span>
    </button>
  );
}

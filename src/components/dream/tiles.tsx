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

/** 카테고리 색을 바탕에 섞는다 (amount %) */
export function catFill(color: string, amount: number) {
  return `color-mix(in oklab, ${color} ${amount}%, var(--surface))`;
}

/** 테두리 대신 안쪽 1px 선 (카테고리 색 amount %) */
export function catRing(color: string, amount: number) {
  return `inset 0 0 0 1px color-mix(in oklab, ${color} ${amount}%, transparent)`;
}

/** 실천 칸 바탕: 진척만큼 카테고리 색이 살짝 스민다 */
function cellFill(color: string, v: number | null) {
  return v === null ? "var(--surface)" : catFill(color, 4 + Math.round(Math.min(1, Math.max(0, v)) * 18));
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
        "@container relative flex h-full w-full flex-col justify-between overflow-hidden text-left transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-accent",
        sm ? "gap-0.5 rounded-lg p-1.5 lg:p-2" : "gap-1.5 rounded-2xl p-2.5 sm:p-3",
        focus && "ring-2 ring-accent ring-offset-2 ring-offset-background",
        p?.status === "paused" && "opacity-55",
      )}
      style={{ background: cellFill(color, v), boxShadow: focus ? undefined : `${catRing(color, 18)}, 0 1px 2px rgb(0 0 0 / 0.08)` }}
    >
      <span
        className={cn(
          "flex items-start gap-1",
          sm
            ? "text-[length:clamp(10px,13cqi,19px)] leading-tight sm:text-[length:clamp(12px,13cqi,19px)]"
            : "text-[length:clamp(13px,10cqi,18px)] font-medium leading-snug",
        )}
      >
        <span className="line-clamp-3 min-w-0 flex-1 break-keep">{cell.title}</span>
        {!sm && <Icon className={cn("mt-0.5 size-3.5 shrink-0", focus ? "fill-accent text-accent" : "text-subtle")} aria-hidden />}
      </span>
      <CellIndicator cell={cell} p={p} color={color} checkedToday={checkedToday} dense={sm} />
    </button>
  );
}

/** 빈 자리: 테두리 없이 옅은 바탕. + 는 마우스를 올리면 보이고, 터치 화면에서는 늘 옅게 */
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
  const r = size === "sm" ? "rounded-lg" : "rounded-2xl";
  if (disabled || !onClick) return <div className={cn("h-full w-full bg-foreground/[0.025]", r)} aria-hidden />;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cn(
        "group/empty flex h-full w-full flex-col items-center justify-center gap-1 bg-foreground/[0.035] text-subtle transition-colors duration-150 hover:bg-accent-soft hover:text-accent focus-visible:outline-2 focus-visible:outline-accent",
        r,
      )}
    >
      <Plus
        className={cn(
          "opacity-0 transition-opacity group-hover/empty:opacity-100 group-focus-visible/empty:opacity-100 [@media(hover:none)]:opacity-40",
          size === "sm" ? "size-3" : "size-5",
        )}
      />
      {size === "md" && (
        <span className="text-micro opacity-0 transition-opacity group-hover/empty:opacity-100 group-focus-visible/empty:opacity-100">{label}</span>
      )}
    </button>
  );
}

/** 3×3 한눈에 보기의 카테고리 칸 */
export function CategoryTile({ model, cat, onClick }: { model: DreamModel; cat: DreamCategoryRow; onClick: () => void }) {
  const stats = model.stats.get(cat.id);
  const color = catColor(cat);
  const n = model.cellSlots.get(cat.id)?.size ?? 0;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${cat.name} 열기`}
      className="@container flex h-full w-full flex-col justify-between overflow-hidden rounded-2xl p-3 text-left transition-transform duration-200 ease-out hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-accent sm:p-4"
      style={{ background: catFill(color, 22), boxShadow: catRing(color, 34) }}
    >
      <span className="flex items-start justify-between gap-1">
        <span className="text-[length:clamp(20px,15cqi,32px)] leading-none">{cat.emoji ?? "·"}</span>
        {stats && <Rings consistency={stats.consistency} reach={stats.reach} color={color} size={30} />}
      </span>
      <span className="min-w-0">
        <span className="line-clamp-2 break-keep text-[length:clamp(14px,11cqi,20px)] font-semibold leading-snug">{cat.name}</span>
        <span className="mt-0.5 block truncate text-micro text-muted">
          {n === 0 ? "칸을 채워 보세요" : stats ? <MovedLabel stats={stats} today={model.today} /> : null}
        </span>
      </span>
    </button>
  );
}

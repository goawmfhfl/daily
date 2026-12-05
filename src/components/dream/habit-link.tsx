"use client";

import * as React from "react";
import Link from "next/link";
import { useDream } from "@/lib/query/dream";
import { catColor } from "@/lib/dream";
import { cn } from "@/lib/utils";
import type { DreamCategoryRow, DreamCellRow } from "@/lib/types";
import { CatDot } from "./parts";

export interface HabitDreamLink {
  category: DreamCategoryRow;
  cell: DreamCellRow;
}

/** 지속활동 id → 이어진 만다라트 반복 칸과 그 카테고리 (지금 판, 보관하지 않은 것만) */
export function useHabitDreamLinks() {
  const dream = useDream();
  return React.useMemo(() => {
    const out = new Map<string, HabitDreamLink>();
    const data = dream.data;
    if (!data?.board) return out;
    const cats = new Map(data.categories.filter((c) => !c.archived_at).map((c) => [c.id, c]));
    for (const cell of data.cells) {
      if (cell.archived_at || !cell.habit_id) continue;
      const category = cats.get(cell.category_id);
      if (category) out.set(cell.habit_id, { category, cell });
    }
    return out;
  }, [dream.data]);
}

/** "● 💪 건강" — 누르면 만다라트에서 그 카테고리를 연다 */
export function HabitDreamTag({ link, compact, className }: { link: HabitDreamLink; compact?: boolean; className?: string }) {
  const { category } = link;
  return (
    <Link
      href={`/dream?c=${category.id}`}
      title={`만다라트 · ${category.name} · ${link.cell.title}`}
      className={cn("inline-flex min-w-0 max-w-full items-center gap-1 rounded-full text-micro text-subtle hover:text-foreground", className)}
    >
      <CatDot color={catColor(category)} />
      <span className={cn("truncate", compact && "hidden sm:inline")}>
        {category.emoji ? `${category.emoji} ` : ""}
        {category.name}
      </span>
    </Link>
  );
}

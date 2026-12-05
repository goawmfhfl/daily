"use client";

import * as React from "react";
import { useHabits, useToday } from "@/lib/query/hooks";
import { useDream, useDreamBoard, useYearChecks } from "@/lib/query/dream";
import { buildCtx, categoryStats, kstDate, liveCategories, reviewOf, type CategoryStats, type DreamCtx } from "@/lib/dream-progress";
import { weekStartKey } from "@/lib/utils";
import type { DreamCategoryRow, DreamCellRow, DreamData, HabitRow } from "@/lib/types";

export interface DreamModel {
  data: DreamData;
  today: string;
  ctx: DreamCtx;
  habits: HabitRow[];
  /** 쓰는 카테고리 (자리 순) */
  categories: DreamCategoryRow[];
  /** 자리 → 카테고리 */
  bySlot: Map<number, DreamCategoryRow>;
  /** 카테고리 id → 오늘 기준 진척 */
  stats: Map<string, CategoryStats>;
  /** 카테고리 id → 자리 → 칸 (보관하지 않은 것) */
  cellSlots: Map<string, Map<number, DreamCellRow>>;
  /** 이번 주 집중 칸 */
  focus: Set<string>;
  /** 보관한 옛 판을 보는 중 (고칠 수 없음) */
  readOnly: boolean;
}

/**
 * 보관한 판은 새 판을 시작할 때 카테고리·칸이 판과 같은 시각에 함께 보관된다.
 * 그 판을 볼 때는 "판을 닫을 때 살아 있던 것"을 살아 있는 것으로 되돌려 그린다.
 */
function asOfArchive(data: DreamData): DreamData {
  const at = data.board?.archived_at;
  if (!at) return data;
  return {
    ...data,
    categories: data.categories.map((c) => (c.archived_at === at ? { ...c, archived_at: null } : c)),
    cells: data.cells.map((c) => (c.archived_at === at ? { ...c, archived_at: null } : c)),
  };
}

/** 꿈 탭 화면들이 함께 쓰는 준비물: 판 · 지속활동 · 체크 1년치를 받아 진척을 센다. boardId 를 주면 보관한 판 (읽기만) */
export function useDreamModel(boardId?: string | null) {
  const realToday = useToday();
  const current = useDream();
  const old = useDreamBoard(boardId ?? null);
  const dream = boardId ? old : current;
  const habits = useHabits();
  const checks = useYearChecks(realToday);

  const model = React.useMemo<DreamModel | null>(() => {
    if (!realToday || !dream.data || !habits.data || !checks.data) return null;
    const archivedAt = boardId ? dream.data.board?.archived_at : null;
    const data = archivedAt ? asOfArchive(dream.data) : dream.data;
    const today = archivedAt ? kstDate(archivedAt) : realToday;
    const ctx = buildCtx(data, habits.data, checks.data, today);
    const categories = liveCategories(data.categories);
    const stats = new Map(categories.map((c) => [c.id, categoryStats(c, data.cells, ctx)]));
    const cellSlots = new Map<string, Map<number, DreamCellRow>>();
    for (const c of categories) cellSlots.set(c.id, new Map());
    for (const cell of data.cells) {
      if (cell.archived_at) continue;
      cellSlots.get(cell.category_id)?.set(cell.position, cell);
    }
    const week = reviewOf(data.reviews, "week", weekStartKey(today));
    return {
      data,
      today,
      ctx,
      habits: habits.data,
      categories,
      bySlot: new Map(categories.map((c) => [c.position, c])),
      stats,
      cellSlots,
      focus: new Set(archivedAt ? [] : (week?.focus_cell_ids ?? [])),
      readOnly: !!archivedAt,
    };
  }, [realToday, boardId, dream.data, habits.data, checks.data]);

  const queries = [dream, habits, checks];
  return {
    model,
    error: queries.find((q) => q.error)?.error ?? null,
    retry: () => queries.forEach((q) => void q.refetch()),
    pending: !model && !queries.some((q) => q.error),
  };
}

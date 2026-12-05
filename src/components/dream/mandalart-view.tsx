"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Archive, ChevronLeft, ChevronRight, Grid2x2, Grid3x3, PenLine, Star } from "lucide-react";
import { DndContext, type DragEndEvent } from "@dnd-kit/core";
import { useMoveSlots } from "@/lib/query/dream";
import { catColor, GRID_ORDER, slotOrigin } from "@/lib/dream";
import { useLocalPref } from "@/lib/local-pref";
import { cn } from "@/lib/utils";
import type { DreamCategoryRow } from "@/lib/types";
import { Segmented } from "@/components/ui/segmented";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageSkeleton, QueryError } from "@/components/ui/query-state";
import { useToast } from "@/components/ui/toast";
import { useDreamModel, type DreamModel } from "./model";
import { DreamOnboarding } from "./onboarding";
import { CellSheet, type CellTarget } from "./cell-sheet";
import { CategorySheet, type CategoryTarget } from "./category-sheet";
import { DreamSheet } from "./dream-sheet";
import { CategoryTile, CellTile, EmptyTile, catFill, catRing } from "./tiles";
import { CategoryDrop, CellDnd, DragItem, DropSlot, parseDrop, pointerFirst, useSlotSensors } from "./drag";
import { MandalartFull } from "./mandalart-full";
import { MovedLabel, Rings } from "./parts";
import { ArchivedBanner } from "./board-link";
import { ArchiveSheet, archiveCounts } from "./archive-sheet";

type ViewPref = "auto" | "grid" | "full";

/** 넓은 화면인지 (9×9 전체 보기를 기본으로) */
function useWide() {
  return React.useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia("(min-width: 1024px)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia("(min-width: 1024px)").matches,
    () => false,
  );
}

export function MandalartView() {
  const params = useSearchParams();
  const boardId = params.get("board");
  const { model, error, retry } = useDreamModel(boardId);

  if (error && !model) return <QueryError error={error} onRetry={retry} />;
  if (!model) return <PageSkeleton />;
  if (!model.data.board) {
    if (boardId) {
      return (
        <EmptyState
          icon={<Archive className="size-5" />}
          title="이 판을 찾을 수 없어요"
          action={
            <ButtonLink href="/dream" size="sm">
              지금 판으로
            </ButtonLink>
          }
        />
      );
    }
    return <DreamOnboarding habits={model.habits} />;
  }
  return <Board model={model} />;
}

function Board({ model }: { model: DreamModel }) {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const move = useMoveSlots();
  const wide = useWide();
  const [pref, setPref] = useLocalPref<ViewPref>("daily:dream-view", "auto", ["auto", "grid", "full"]);
  const view = pref === "auto" ? (wide ? "full" : "grid") : pref;
  const [cellTarget, setCellTarget] = React.useState<CellTarget | null>(null);
  const [catTarget, setCatTarget] = React.useState<CategoryTarget | null>(null);
  const [dreamOpen, setDreamOpen] = React.useState(false);
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const board = model.data.board!;
  const ro = model.readOnly;
  const archived = ro ? 0 : archiveCounts(model).total;

  const zoomId = params.get("c");
  const zoomed = view === "grid" && zoomId ? model.categories.find((c) => c.id === zoomId) : undefined;

  const go = React.useCallback(
    (c: string | null, replace = false) => {
      const sp = new URLSearchParams(params.toString());
      if (c) sp.set("c", c);
      else sp.delete("c");
      const q = sp.toString();
      const url = `/dream${q ? `?${q}` : ""}`;
      if (replace) router.replace(url, { scroll: false });
      else router.push(url, { scroll: false });
    },
    [params, router],
  );

  // 끌어 놓은 직후의 클릭 · 쓸어 넘기기는 무시
  const draggingRef = React.useRef(false);
  const guard = (fn: () => void) => () => {
    if (!draggingRef.current) fn();
  };

  // 카테고리 자리 맞바꾸기 (3×3 한눈에). 실천 칸은 CellDnd 가 옮긴다
  function swapCategory(e: DragEndEvent) {
    setTimeout(() => (draggingRef.current = false), 50);
    const t = parseDrop(e.over?.id);
    const from = e.active.data.current?.position as number | undefined;
    if (t?.type !== "slot" || from === undefined || t.pos === from) return;
    const moves = [{ id: String(e.active.id), position: t.pos }];
    const other = model.bySlot.get(t.pos);
    if (other) moves.push({ id: other.id, position: from });
    move.mutate(
      { kind: "category", moves },
      { onError: (err) => toast.push({ tone: "error", title: "자리를 옮기지 못했습니다", description: err.message }) },
    );
  }

  const focusCells = model.data.cells.filter((c) => model.focus.has(c.id) && !c.archived_at);

  return (
    <div className="space-y-4">
      <h1 className="sr-only">만다라트</h1>
      <ArchivedBanner model={model} current="mandalart" />

      <div className="flex flex-wrap items-center justify-between gap-2">
        {!ro ? (
          <FocusLine model={model} cells={focusCells} onOpen={(id) => setCellTarget({ mode: "view", cellId: id })} />
        ) : (
          <span />
        )}
        <div className="flex items-center gap-1.5">
          {archived > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setArchiveOpen(true)} aria-label={`보관함 ${archived}개`}>
              <Archive className="size-3.5" /> 보관함 <span className="tabular text-subtle">{archived}</span>
            </Button>
          )}
          <Segmented<"grid" | "full">
            size="sm"
            value={view}
            onChange={(v) => setPref(v)}
            options={[
              { value: "grid", label: "3×3", icon: <Grid2x2 className="size-3.5" /> },
              { value: "full", label: "9×9", icon: <Grid3x3 className="size-3.5" /> },
            ]}
          />
        </div>
      </div>

      {view === "full" ? (
        <MandalartFull
          model={model}
          draggingRef={draggingRef}
          onDream={() => !ro && setDreamOpen(true)}
          onCategory={(c) => !ro && setCatTarget({ mode: "edit", id: c.id })}
          onNewCategory={(position) => setCatTarget({ mode: "new", position })}
          onCell={(id) => !draggingRef.current && setCellTarget({ mode: "view", cellId: id })}
          onNewCell={(categoryId, position) => setCellTarget({ mode: "new", categoryId, position })}
        />
      ) : zoomed ? (
        <Zoomed
          key={zoomed.id}
          model={model}
          cat={zoomed}
          go={go}
          guard={guard}
          draggingRef={draggingRef}
          onCategory={() => !ro && setCatTarget({ mode: "edit", id: zoomed.id })}
          onCell={(id) => setCellTarget({ mode: "view", cellId: id })}
          onNewCell={(position) => setCellTarget({ mode: "new", categoryId: zoomed.id, position })}
        />
      ) : (
        <Overview
          model={model}
          guard={guard}
          draggingRef={draggingRef}
          onSwap={swapCategory}
          onDream={() => !ro && setDreamOpen(true)}
          onOpen={(c) => go(c.id)}
          onNewCategory={(position) => setCatTarget({ mode: "new", position })}
        />
      )}

      <CellSheet model={model} target={cellTarget} onClose={() => setCellTarget(null)} readOnly={ro} />
      {!ro && (
        <>
          <CategorySheet boardId={board.id} categories={model.data.categories} target={catTarget} onClose={() => setCatTarget(null)} />
          <DreamSheet data={model.data} open={dreamOpen} onClose={() => setDreamOpen(false)} />
          <ArchiveSheet
            model={model}
            open={archiveOpen}
            onClose={() => setArchiveOpen(false)}
            onOpenCell={(id) => {
              setArchiveOpen(false);
              setCellTarget({ mode: "view", cellId: id });
            }}
          />
        </>
      )}
    </div>
  );
}

/** 이번 주 집중 칸 (돌아보기에서 고름) */
function FocusLine({ model, cells, onOpen }: { model: DreamModel; cells: DreamModel["data"]["cells"]; onOpen: (id: string) => void }) {
  if (cells.length === 0) {
    return (
      <Link href="/dream/review" className="inline-flex items-center gap-1.5 text-caption text-subtle hover:text-foreground">
        <Star className="size-3.5" /> 돌아보기에서 이번 주 집중할 칸을 1~3개 골라 보세요
      </Link>
    );
  }
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <span className="inline-flex items-center gap-1 text-caption font-medium text-accent">
        <Star className="size-3.5 fill-accent" /> 이번 주 집중
      </span>
      {cells.map((c) => {
        const cat = model.data.categories.find((x) => x.id === c.category_id);
        const p = model.stats.get(c.category_id)?.progress.get(c.id);
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => onOpen(c.id)}
            className="inline-flex h-7 max-w-[14rem] items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 text-caption hover:border-border-strong"
          >
            <span className="size-2 shrink-0 rounded-full" style={{ background: catColor(cat) }} aria-hidden />
            <span className="truncate">{c.title}</span>
            {p?.label && <span className="shrink-0 tabular text-micro text-muted">{p.label}</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ───────── 3×3 한눈에: 가운데 꿈 + 카테고리 8칸 ───────── */

function Overview({
  model,
  guard,
  draggingRef,
  onSwap,
  onDream,
  onOpen,
  onNewCategory,
}: {
  model: DreamModel;
  guard: (fn: () => void) => () => void;
  draggingRef: React.RefObject<boolean>;
  onSwap: (e: DragEndEvent) => void;
  onDream: () => void;
  onOpen: (c: DreamCategoryRow) => void;
  onNewCategory: (position: number) => void;
}) {
  const sensors = useSlotSensors();
  const ro = model.readOnly;
  return (
    <div className="animate-fade-in">
      <DndContext sensors={sensors} collisionDetection={pointerFirst} onDragStart={() => (draggingRef.current = true)} onDragCancel={() => (draggingRef.current = false)} onDragEnd={onSwap}>
        <div className="mx-auto grid aspect-square w-full max-w-[36rem] grid-cols-3 grid-rows-3 gap-2.5 sm:gap-3.5">
          {GRID_ORDER.map((slot) => {
            if (slot === -1) return <DreamCenter key="center" model={model} onClick={onDream} />;
            const cat = model.bySlot.get(slot);
            return (
              <DropSlot key={slot} id={`slot:${slot}`} disabled={ro} className="rounded-2xl">
                {cat ? (
                  <DragItem id={cat.id} data={{ position: slot }} disabled={ro}>
                    <CategoryTile model={model} cat={cat} onClick={guard(() => onOpen(cat))} />
                  </DragItem>
                ) : (
                  <EmptyTile label="카테고리" disabled={ro} onClick={() => onNewCategory(slot)} />
                )}
              </DropSlot>
            );
          })}
        </div>
      </DndContext>
      {!ro && <p className="mt-4 text-center text-micro text-subtle">카테고리를 눌러 실천 칸을 열어요 · 길게 눌러 끌면 자리를 바꿔요</p>}
    </div>
  );
}

function DreamCenter({ model, onClick }: { model: DreamModel; onClick: () => void }) {
  const board = model.data.board!;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={model.readOnly}
      className="@container group relative flex flex-col items-center justify-center gap-1.5 overflow-hidden rounded-2xl bg-primary p-3 text-center text-primary-foreground shadow-[0_10px_30px_-12px_rgb(0_0_0/0.5)] transition-transform duration-200 ease-out hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default disabled:hover:translate-y-0 sm:p-4"
    >
      <span className="text-micro font-medium uppercase tracking-wider opacity-60">꿈</span>
      <span className="line-clamp-4 break-keep text-[length:clamp(13px,10cqi,18px)] font-semibold leading-snug sm:line-clamp-5">{board.dream}</span>
      {!model.readOnly && <PenLine className="absolute right-2 top-2 size-3 opacity-0 transition-opacity group-hover:opacity-60" aria-hidden />}
    </button>
  );
}

/* ───────── 3×3 확대: 가운데 카테고리 + 실천 칸 8칸 ───────── */

function Zoomed({
  model,
  cat,
  go,
  guard,
  draggingRef,
  onCategory,
  onCell,
  onNewCell,
}: {
  model: DreamModel;
  cat: DreamCategoryRow;
  go: (c: string | null, replace?: boolean) => void;
  guard: (fn: () => void) => () => void;
  draggingRef: React.RefObject<boolean>;
  onCategory: () => void;
  onCell: (id: string) => void;
  onNewCell: (position: number) => void;
}) {
  const ro = model.readOnly;
  const color = catColor(cat);
  const stats = model.stats.get(cat.id);
  const slots = model.cellSlots.get(cat.id) ?? new Map();
  const list = model.categories;
  const idx = list.findIndex((c) => c.id === cat.id);
  const prev = list[(idx - 1 + list.length) % list.length];
  const next = list[(idx + 1) % list.length];
  const touch = React.useRef<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const others = list.filter((c) => c.id !== cat.id);

  // ← → 로 옆 카테고리, Esc 로 한눈에 (시트가 열려 있으면 시트가 먼저)
  React.useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (document.querySelector("dialog[open]")) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.key === "ArrowLeft" && list.length > 1) go(prev.id, true);
      else if (e.key === "ArrowRight" && list.length > 1) go(next.id, true);
      else if (e.key === "Escape") go(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, prev.id, next.id, list.length]);

  const header = (
    <div className="mx-auto mb-3 flex h-9 w-full max-w-[36rem] items-center justify-between gap-2">
      {dragging && others.length > 0 ? (
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5" role="group" aria-label="다른 카테고리로 옮기기">
          <span className="shrink-0 pr-1 text-caption font-medium text-muted">다른 카테고리로 →</span>
          {others.map((c) => (
            <CategoryDrop key={c.id} model={model} cat={c} />
          ))}
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={() => go(null)}
            className="inline-flex h-8 items-center gap-1 rounded-full pl-2 pr-3 text-caption text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
          >
            <ArrowLeft className="size-4" /> 한눈에
          </button>
          {!ro && (
            <button
              type="button"
              onClick={onCategory}
              className="mr-auto inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-caption text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
            >
              <span className="size-2.5 rounded-full" style={{ background: color }} aria-hidden />
              이름·색 바꾸기
            </button>
          )}
          {list.length > 1 && (
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => go(prev.id, true)}
                aria-label={`이전 카테고리: ${prev.name}`}
                className="inline-flex size-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
              >
                <ChevronLeft className="size-4" />
              </button>
              <span className="flex gap-1 px-1" aria-hidden>
                {list.map((c) => (
                  <span
                    key={c.id}
                    className={cn("h-1.5 rounded-full transition-all", c.id === cat.id ? "w-4" : "w-1.5")}
                    style={{ background: c.id === cat.id ? catColor(c) : "var(--border-strong)" }}
                  />
                ))}
              </span>
              <button
                type="button"
                onClick={() => go(next.id, true)}
                aria-label={`다음 카테고리: ${next.name}`}
                className="inline-flex size-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );

  const grid = (
    <div className="mx-auto grid aspect-square w-full max-w-[36rem] grid-cols-3 grid-rows-3 gap-2.5 sm:gap-3.5">
      {GRID_ORDER.map((slot) => {
        if (slot === -1) {
          return (
            <button
              key="center"
              type="button"
              onClick={onCategory}
              disabled={ro}
              className="@container relative flex flex-col items-center justify-center gap-1.5 overflow-hidden rounded-2xl p-3 text-center transition-transform duration-200 ease-out hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default disabled:hover:translate-y-0 sm:p-4"
              style={{ background: catFill(color, 28), boxShadow: catRing(color, 50) }}
            >
              {stats && <Rings consistency={stats.consistency} reach={stats.reach} color={color} size={30} className="absolute right-2 top-2" />}
              <span className="text-[length:clamp(22px,16cqi,36px)] leading-none">{cat.emoji ?? "·"}</span>
              <span className="line-clamp-2 break-keep text-[length:clamp(14px,11cqi,20px)] font-semibold">{cat.name}</span>
              {cat.vision && <span className="line-clamp-2 hidden break-keep text-micro text-muted sm:block">{cat.vision}</span>}
              {stats && <MovedLabel stats={stats} today={model.today} className="text-micro" />}
            </button>
          );
        }
        const cell = slots.get(slot);
        return (
          <DropSlot key={slot} id={`cell:${cat.id}:${slot}`} disabled={ro} className="rounded-2xl">
            {cell ? (
              <DragItem id={cell.id} disabled={ro} float>
                <CellTile model={model} cell={cell} color={color} onClick={guard(() => onCell(cell.id))} />
              </DragItem>
            ) : (
              <EmptyTile label="실천 칸" disabled={ro} onClick={() => onNewCell(slot)} />
            )}
          </DropSlot>
        );
      })}
    </div>
  );

  return (
    <div
      className="animate-zoom-in"
      style={{ transformOrigin: slotOrigin(cat.position) }}
      onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
      onTouchEnd={(e) => {
        const s = touch.current;
        touch.current = null;
        if (!s || draggingRef.current || list.length < 2) return;
        const dx = e.changedTouches[0].clientX - s.x;
        const dy = e.changedTouches[0].clientY - s.y;
        if (Math.abs(dx) > 60 && Math.abs(dy) < 50) go(dx < 0 ? next.id : prev.id, true);
      }}
    >
      {ro ? (
        <>
          {header}
          {grid}
        </>
      ) : (
        <CellDnd model={model} draggingRef={draggingRef} size="md" onDragging={setDragging}>
          {header}
          {grid}
        </CellDnd>
      )}

      {!ro && (
        <p className="mx-auto mt-4 max-w-[36rem] text-center text-micro text-subtle">
          {slots.size === 0
            ? "처음엔 1~3칸만 채워도 충분해요. 반복(지속활동) · 한 번 · 숫자 · 방향 중에서 골라요."
            : "칸을 눌러 체크하고 값을 적어요 · 길게 눌러 끌면 자리를 바꾸거나 위에 뜨는 다른 카테고리로 옮겨요"}
        </p>
      )}
    </div>
  );
}

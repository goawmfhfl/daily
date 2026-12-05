"use client";

import * as React from "react";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  pointerWithin,
  rectIntersection,
  type CollisionDetection,
  type DragEndEvent,
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { useMoveSlots, type SlotMove } from "@/lib/query/dream";
import { catColor } from "@/lib/dream";
import { cn } from "@/lib/utils";
import type { DreamCategoryRow } from "@/lib/types";
import { useToast } from "@/components/ui/toast";
import { CellTile } from "./tiles";
import type { DreamModel } from "./model";

const SLOTS = 8;

/** 손가락(마우스) 아래에 있는 곳을 먼저, 없으면 가장 많이 겹친 곳 (작은 카테고리 칩에도 잘 놓이게) */
export const pointerFirst: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : rectIntersection(args);
};

export function useSlotSensors() {
  return useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 280, tolerance: 8 } }),
  );
}

/**
 * 놓는 자리 id
 * - slot:<pos>            카테고리 자리 (3×3 한눈에)
 * - cell:<catId>:<pos>    실천 칸 자리
 * - cat:<catId>           카테고리 자체 (빈 자리 아무 데나)
 */
export type DropTarget = { type: "slot"; pos: number } | { type: "cell"; categoryId: string; pos: number } | { type: "cat"; categoryId: string };

export function parseDrop(id: unknown): DropTarget | null {
  if (typeof id !== "string") return null;
  const [type, a, b] = id.split(":");
  if (type === "slot") return { type, pos: Number(a) };
  if (type === "cell" && a && b !== undefined) return { type, categoryId: a, pos: Number(b) };
  if (type === "cat" && a) return { type, categoryId: a };
  return null;
}

export function DropSlot({
  id,
  disabled,
  className,
  children,
}: {
  id: string;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "relative min-h-0 min-w-0 rounded-xl transition-[box-shadow,transform] duration-150",
        isOver && "scale-[1.03] ring-2 ring-accent ring-offset-2 ring-offset-background",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** 끌 수 있는 것. float 면 제자리에 흐리게 남고 손가락을 따라가는 건 DragOverlay 가 그린다 */
export function DragItem({
  id,
  data,
  disabled,
  float,
  children,
}: {
  id: string;
  data?: Record<string, unknown>;
  disabled?: boolean;
  float?: boolean;
  children: React.ReactNode;
}) {
  const { setNodeRef, listeners, transform, isDragging } = useDraggable({ id, data, disabled });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      style={float ? undefined : { transform: CSS.Translate.toString(transform) }}
      className={cn(
        "h-full touch-manipulation",
        float ? isDragging && "opacity-30" : isDragging && "relative z-20 scale-[1.03] opacity-90 shadow-xl",
      )}
    >
      {children}
    </div>
  );
}

/** 칸 하나를 (다른 카테고리로도) 옮긴다. 빈 자리면 그리로, 칸이 있으면 맞바꾼다. 카테고리에 놓으면 첫 빈 자리로 */
export function useCellMover(model: DreamModel) {
  const move = useMoveSlots();
  const toast = useToast();
  return React.useCallback(
    (cellId: string, categoryId: string, position?: number) => {
      const cell = model.data.cells.find((c) => c.id === cellId && !c.archived_at);
      const target = model.categories.find((c) => c.id === categoryId);
      if (!cell || !target) return;
      const slots = model.cellSlots.get(categoryId) ?? new Map();
      let pos = position;
      if (pos === undefined) {
        if (categoryId === cell.category_id) return;
        pos = Array.from({ length: SLOTS }, (_, i) => i).find((i) => !slots.has(i));
        if (pos === undefined) {
          toast.push({ tone: "error", title: `${target.name}에 빈 자리가 없어요`, description: "칸 위에 바로 놓으면 그 칸과 자리를 맞바꿔요." });
          return;
        }
      }
      if (categoryId === cell.category_id && pos === cell.position) return;
      const cross = categoryId !== cell.category_id;
      const other = slots.get(pos);
      const moves: SlotMove[] = [{ id: cell.id, position: pos, ...(cross ? { category_id: categoryId } : {}) }];
      if (other && other.id !== cell.id) moves.push({ id: other.id, position: cell.position, ...(cross ? { category_id: cell.category_id } : {}) });
      move.mutate(
        { kind: "cell", moves },
        {
          onSuccess: () => {
            if (cross) toast.push({ tone: "success", title: `${target.emoji ? `${target.emoji} ` : ""}${target.name}(으)로 옮겼어요` });
          },
          onError: (err) => toast.push({ tone: "error", title: "옮기지 못했습니다", description: err.message }),
        },
      );
    },
    [model, move, toast],
  );
}

/** 실천 칸 끌어 놓기 무대: 칸 자리·카테고리에 놓으면 옮긴다. 끄는 동안 칸 모양이 손가락을 따라간다 */
export function CellDnd({
  model,
  draggingRef,
  size,
  onDragging,
  children,
}: {
  model: DreamModel;
  draggingRef: React.RefObject<boolean>;
  size: "sm" | "md";
  onDragging?: (on: boolean) => void;
  children: React.ReactNode;
}) {
  const sensors = useSlotSensors();
  const moveCell = useCellMover(model);
  const [active, setActive] = React.useState<string | null>(null);
  const cell = active ? model.data.cells.find((c) => c.id === active) : undefined;
  const cat = cell ? model.data.categories.find((c) => c.id === cell.category_id) : undefined;

  function end(e?: DragEndEvent) {
    setTimeout(() => (draggingRef.current = false), 50);
    setActive(null);
    onDragging?.(false);
    if (!e) return;
    const t = parseDrop(e.over?.id);
    const id = String(e.active.id);
    if (t?.type === "cell") moveCell(id, t.categoryId, t.pos);
    else if (t?.type === "cat") moveCell(id, t.categoryId);
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerFirst}
      onDragStart={(e) => {
        draggingRef.current = true;
        setActive(String(e.active.id));
        onDragging?.(true);
      }}
      onDragCancel={() => end()}
      onDragEnd={end}
    >
      {children}
      <DragOverlay dropAnimation={null}>
        {cell && (
          <div className="h-full w-full rotate-[2deg] cursor-grabbing rounded-xl shadow-2xl">
            <CellTile model={model} cell={cell} color={catColor(cat)} size={size} onClick={() => {}} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

/** 끄는 동안 보이는 카테고리 칩: 놓으면 그 카테고리의 첫 빈 자리로 */
export function CategoryDrop({ model, cat }: { model: DreamModel; cat: DreamCategoryRow }) {
  const { setNodeRef, isOver } = useDroppable({ id: `cat:${cat.id}` });
  const color = catColor(cat);
  const full = (model.cellSlots.get(cat.id)?.size ?? 0) >= SLOTS;
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-caption font-semibold text-foreground transition-all duration-150",
        isOver && "scale-110 shadow-lg",
        full && !isOver && "opacity-45",
      )}
      style={{
        background: `color-mix(in oklab, ${color} ${isOver ? 55 : 26}%, var(--surface))`,
        boxShadow: `inset 0 0 0 1.5px color-mix(in oklab, ${color} ${isOver ? 90 : 55}%, transparent)`,
      }}
    >
      <span aria-hidden>{cat.emoji ?? "·"}</span>
      {cat.name}
      {full && <span className="text-micro font-normal text-subtle">가득</span>}
    </div>
  );
}

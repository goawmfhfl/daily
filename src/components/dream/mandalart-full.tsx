"use client";

import * as React from "react";
import { catColor, GRID_ORDER } from "@/lib/dream";
import { cn } from "@/lib/utils";
import type { DreamCategoryRow } from "@/lib/types";
import { CellTile, EmptyTile, catFill, catRing } from "./tiles";
import { Rings } from "./parts";
import { CellDnd, DragItem, DropSlot } from "./drag";
import type { DreamModel } from "./model";

/**
 * 9×9 전체 보기: 가운데 3×3 = 꿈 + 카테고리 8개, 바깥 3×3 블록 = 각 카테고리 + 실천 칸 8개.
 * 블록의 자리는 가운데 3×3 에서 카테고리가 놓인 자리와 같다.
 * 실천 칸은 끌어서 다른 자리·다른 카테고리 블록의 자리·카테고리 칸에 놓으면 옮겨진다.
 */
export function MandalartFull({
  model,
  draggingRef,
  onDream,
  onCategory,
  onNewCategory,
  onCell,
  onNewCell,
}: {
  model: DreamModel;
  draggingRef: React.RefObject<boolean>;
  onDream: () => void;
  onCategory: (c: DreamCategoryRow) => void;
  onNewCategory: (position: number) => void;
  onCell: (id: string) => void;
  onNewCell: (categoryId: string, position: number) => void;
}) {
  const ro = model.readOnly;
  const grid = (
    <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
      {GRID_ORDER.map((block) =>
        block === -1 ? (
          <Block key="center" tone="var(--fg)" amount={4}>
            {GRID_ORDER.map((slot) => {
              if (slot === -1) {
                return (
                  <button
                    key="dream"
                    type="button"
                    onClick={onDream}
                    disabled={ro}
                    title={model.data.board?.dream}
                    className="@container flex items-center justify-center overflow-hidden rounded-lg bg-primary p-1 text-center text-primary-foreground shadow-sm focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default lg:p-2"
                  >
                    <span className="line-clamp-4 break-keep text-[length:clamp(10px,11cqi,17px)] font-semibold leading-tight sm:text-[length:clamp(12px,11cqi,17px)] lg:line-clamp-5">
                      {model.data.board?.dream}
                    </span>
                  </button>
                );
              }
              const cat = model.bySlot.get(slot);
              return cat ? (
                <CatCell key={slot} model={model} cat={cat} onClick={() => onCategory(cat)} disabled={ro} />
              ) : (
                <EmptyTile key={slot} size="sm" label="카테고리 만들기" disabled={ro} onClick={() => onNewCategory(slot)} />
              );
            })}
          </Block>
        ) : (
          <CategoryBlock key={block} model={model} position={block} onCategory={onCategory} onNewCategory={onNewCategory} onCell={onCell} onNewCell={onNewCell} />
        ),
      )}
    </div>
  );
  return (
    <div className="animate-fade-in">
      {ro ? (
        grid
      ) : (
        <CellDnd model={model} draggingRef={draggingRef} size="sm">
          {grid}
        </CellDnd>
      )}
      {!ro && <p className="mt-3 text-center text-micro text-subtle">칸을 끌어 다른 자리나 다른 카테고리에 놓으면 옮겨져요 · 카테고리 자리 바꾸기는 3×3 보기에서</p>}
    </div>
  );
}

function Block({ tone, amount, faint, children }: { tone: string; amount: number; faint?: boolean; children: React.ReactNode }) {
  return (
    <div
      className={cn("grid aspect-square grid-cols-3 grid-rows-3 gap-0.5 rounded-xl p-0.5 sm:gap-1 sm:rounded-2xl sm:p-1 lg:gap-1.5 lg:p-1.5", faint && "opacity-60")}
      style={{ background: `color-mix(in oklab, ${tone} ${amount}%, transparent)` }}
    >
      {children}
    </div>
  );
}

/** 카테고리 칸: 누르면 이름·색 고치기, 칸을 끌어 놓으면 그 카테고리의 빈 자리로 */
function CatCell({ model, cat, onClick, disabled }: { model: DreamModel; cat: DreamCategoryRow; onClick: () => void; disabled: boolean }) {
  const color = catColor(cat);
  const stats = model.stats.get(cat.id);
  return (
    <DropSlot id={`cat:${cat.id}`} disabled={disabled} className="rounded-lg">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        title={cat.vision ?? cat.name}
        className="@container relative flex h-full w-full flex-col items-center justify-center gap-0.5 overflow-hidden rounded-lg p-0.5 text-center focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default sm:p-1"
        style={{ background: catFill(color, 30), boxShadow: catRing(color, 45) }}
      >
        {stats && (
          <Rings consistency={stats.consistency} reach={stats.reach} color={color} size={18} className="absolute right-1 top-1 hidden sm:block" />
        )}
        <span className="text-[length:clamp(13px,20cqi,32px)] leading-none">{cat.emoji ?? "·"}</span>
        <span className="line-clamp-2 break-keep text-[length:clamp(10px,13cqi,19px)] font-semibold leading-tight sm:text-[length:clamp(12px,13cqi,19px)]">
          {cat.name}
        </span>
      </button>
    </DropSlot>
  );
}

function CategoryBlock({
  model,
  position,
  onCategory,
  onNewCategory,
  onCell,
  onNewCell,
}: {
  model: DreamModel;
  position: number;
  onCategory: (c: DreamCategoryRow) => void;
  onNewCategory: (position: number) => void;
  onCell: (id: string) => void;
  onNewCell: (categoryId: string, position: number) => void;
}) {
  const ro = model.readOnly;
  const cat = model.bySlot.get(position);
  if (!cat) {
    return (
      <Block tone="var(--fg)" amount={2} faint>
        {GRID_ORDER.map((slot) =>
          slot === -1 ? <EmptyTile key="c" size="sm" label="카테고리 만들기" disabled={ro} onClick={() => onNewCategory(position)} /> : <div key={slot} />,
        )}
      </Block>
    );
  }
  const color = catColor(cat);
  const slots = model.cellSlots.get(cat.id) ?? new Map();
  return (
    <Block tone={color} amount={7}>
      {GRID_ORDER.map((slot) => {
        if (slot === -1) return <CatCell key="c" model={model} cat={cat} onClick={() => onCategory(cat)} disabled={ro} />;
        const cell = slots.get(slot);
        return (
          <DropSlot key={slot} id={`cell:${cat.id}:${slot}`} disabled={ro} className="rounded-lg">
            {cell ? (
              <DragItem id={cell.id} disabled={ro} float>
                <CellTile model={model} cell={cell} color={color} size="sm" onClick={() => onCell(cell.id)} />
              </DragItem>
            ) : (
              <EmptyTile size="sm" label={`${cat.name}에 실천 칸 만들기`} disabled={ro} onClick={() => onNewCell(cat.id, slot)} />
            )}
          </DropSlot>
        );
      })}
    </Block>
  );
}

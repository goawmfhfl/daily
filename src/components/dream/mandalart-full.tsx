"use client";

import * as React from "react";
import { catColor, GRID_ORDER } from "@/lib/dream";
import { cn } from "@/lib/utils";
import type { DreamCategoryRow } from "@/lib/types";
import { CellTile, EmptyTile, band, edge, tint } from "./tiles";
import { Rings } from "./parts";
import type { DreamModel } from "./model";

/**
 * 9×9 전체 보기: 가운데 3×3 = 꿈 + 카테고리 8개, 바깥 3×3 블록 = 각 카테고리 + 실천 칸 8개.
 * 블록의 자리는 가운데 3×3 에서 카테고리가 놓인 자리와 같다.
 */
export function MandalartFull({
  model,
  onDream,
  onCategory,
  onNewCategory,
  onCell,
  onNewCell,
}: {
  model: DreamModel;
  onDream: () => void;
  onCategory: (c: DreamCategoryRow) => void;
  onNewCategory: (position: number) => void;
  onCell: (id: string) => void;
  onNewCell: (categoryId: string, position: number) => void;
}) {
  const ro = model.readOnly;
  return (
    <div className="animate-fade-in">
      <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
        {GRID_ORDER.map((block) =>
          block === -1 ? (
            <Block key="center" color="var(--fg)" strong>
              {GRID_ORDER.map((slot) => {
                if (slot === -1) {
                  return (
                    <button
                      key="dream"
                      type="button"
                      onClick={onDream}
                      disabled={ro}
                      title={model.data.board?.dream}
                      className="@container flex items-center justify-center overflow-hidden rounded-md bg-primary p-1 text-center text-primary-foreground focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default"
                    >
                      <span className="line-clamp-4 break-keep font-semibold lg:line-clamp-5 text-[length:clamp(10px,11cqi,17px)] leading-tight sm:text-[length:clamp(12px,11cqi,17px)]">{model.data.board?.dream}</span>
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
      {!ro && <p className="mt-3 text-center text-micro text-subtle">자리 바꾸기는 3×3 보기에서 할 수 있어요</p>}
    </div>
  );
}

function Block({ color, strong, faint, children }: { color: string; strong?: boolean; faint?: boolean; children: React.ReactNode }) {
  return (
    <div
      className={cn("grid aspect-square grid-cols-3 grid-rows-3 gap-0.5 rounded-lg border p-0.5 sm:gap-1 sm:rounded-xl sm:p-1", faint && "opacity-50")}
      style={{ borderColor: edge(color, strong ? 40 : 30), background: strong ? "var(--surface-2)" : undefined }}
    >
      {children}
    </div>
  );
}

function CatCell({ model, cat, onClick, disabled }: { model: DreamModel; cat: DreamCategoryRow; onClick: () => void; disabled: boolean }) {
  const color = catColor(cat);
  const stats = model.stats.get(cat.id);
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={cat.vision ?? cat.name}
      className="@container relative flex flex-col items-center justify-center gap-0.5 overflow-hidden rounded-md border p-0.5 text-center focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default sm:p-1"
      style={{ background: tint(color, null, 30), borderColor: edge(color, 70), boxShadow: band(color, 3) }}
    >
      {stats && (
        <Rings consistency={stats.consistency} reach={stats.reach} color={color} size={18} className="absolute right-0.5 top-0.5 hidden sm:block" />
      )}
      <span className="text-[length:clamp(13px,20cqi,32px)] leading-none">{cat.emoji ?? "·"}</span>
      <span className="line-clamp-2 break-keep font-semibold text-[length:clamp(10px,13cqi,19px)] leading-tight sm:text-[length:clamp(12px,13cqi,19px)]">{cat.name}</span>
    </button>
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
      <Block color="var(--border)" faint>
        {GRID_ORDER.map((slot) =>
          slot === -1 ? (
            <EmptyTile key="c" size="sm" label="카테고리 만들기" disabled={ro} onClick={() => onNewCategory(position)} />
          ) : (
            <div key={slot} />
          ),
        )}
      </Block>
    );
  }
  const color = catColor(cat);
  const slots = model.cellSlots.get(cat.id) ?? new Map();
  return (
    <Block color={color}>
      {GRID_ORDER.map((slot) => {
        if (slot === -1) return <CatCell key="c" model={model} cat={cat} onClick={() => onCategory(cat)} disabled={ro} />;
        const cell = slots.get(slot);
        return cell ? (
          <CellTile key={slot} model={model} cell={cell} color={color} size="sm" onClick={() => onCell(cell.id)} />
        ) : (
          <EmptyTile key={slot} size="sm" label={`${cat.name}에 실천 칸 만들기`} disabled={ro} onClick={() => onNewCell(cat.id, slot)} />
        );
      })}
    </Block>
  );
}

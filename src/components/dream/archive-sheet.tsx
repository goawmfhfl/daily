"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronRight, Trash2 } from "lucide-react";
import { CELL_KIND_LABEL, catColor } from "@/lib/dream";
import { kstDate } from "@/lib/dream-progress";
import { formatDateKo } from "@/lib/utils";
import type { DreamBoardRow, DreamCategoryRow, DreamCellRow } from "@/lib/types";
import { Dialog } from "@/components/ui/dialog";
import { SectionTitle } from "@/components/ui/page-header";
import { CatDot } from "./parts";
import { KIND_ICON } from "./tiles";
import { RestoreCategoryButton, RestoreCellButton } from "./restore";
import { DeleteCellDialog } from "./cell-sheet";
import { DeleteCategoryDialog } from "./category-sheet";
import { DeleteBoardDialog } from "./delete-board";
import type { DreamModel } from "./model";

const SLOTS = 8;

/** 보관함에 무엇이 있는지 (없으면 버튼도 숨긴다) */
export function archiveCounts(model: DreamModel) {
  const liveCats = new Set(model.categories.map((c) => c.id));
  const categories = model.data.categories.filter((c) => c.archived_at);
  const cells = model.data.cells.filter((c) => c.archived_at && liveCats.has(c.category_id));
  return { boards: model.data.archivedBoards.length, categories, cells, total: model.data.archivedBoards.length + categories.length + cells.length };
}

/** 보관함: 보관한 판 · 보관한 카테고리 · 보관한 칸 (지금 판). 카테고리와 칸은 되살릴 수 있다 */
export function ArchiveSheet({
  model,
  open,
  onClose,
  onOpenCell,
}: {
  model: DreamModel;
  open: boolean;
  onClose: () => void;
  onOpenCell: (id: string) => void;
}) {
  return (
    <Dialog sheet open={open} onClose={onClose} title="보관함" description="보관한 판은 읽기만 하고, 필요 없으면 삭제할 수 있어요. 지금 판에서 보관한 카테고리와 칸은 되살리거나 아예 삭제할 수 있어요.">
      {open && <ArchiveBody model={model} onClose={onClose} onOpenCell={onOpenCell} />}
    </Dialog>
  );
}

function ArchiveBody({ model, onClose, onOpenCell }: { model: DreamModel; onClose: () => void; onOpenCell: (id: string) => void }) {
  const { categories, cells } = archiveCounts(model);
  const boards = model.data.archivedBoards;
  const catsFull = model.categories.length >= SLOTS;
  const byCat = new Map<string, DreamCellRow[]>();
  for (const c of [...cells].sort((a, b) => (a.archived_at! < b.archived_at! ? 1 : -1))) {
    byCat.set(c.category_id, [...(byCat.get(c.category_id) ?? []), c]);
  }
  const empty = boards.length + categories.length + cells.length === 0;

  return (
    <div className="space-y-6">
      {empty && <p className="py-6 text-center text-caption text-subtle">보관한 것이 없어요.</p>}

      {cells.length > 0 && (
        <section className="space-y-2">
          <SectionTitle>보관한 칸 {cells.length}</SectionTitle>
          <div className="space-y-3">
            {model.categories
              .filter((cat) => byCat.has(cat.id))
              .map((cat) => {
                const full = (model.cellSlots.get(cat.id)?.size ?? 0) >= SLOTS;
                return (
                  <div key={cat.id} className="space-y-1">
                    <p className="flex items-center gap-1.5 text-micro font-medium text-muted">
                      <CatDot color={catColor(cat)} /> {cat.emoji} {cat.name}
                      {full && <span className="font-normal text-subtle">· 빈 자리가 없어요</span>}
                    </p>
                    <ul className="divide-y divide-border rounded-lg border border-border">
                      {byCat.get(cat.id)!.map((c) => (
                        <CellRow key={c.id} model={model} cell={c} full={full} onOpen={() => onOpenCell(c.id)} />
                      ))}
                    </ul>
                  </div>
                );
              })}
          </div>
        </section>
      )}

      {categories.length > 0 && (
        <section className="space-y-2">
          <SectionTitle>보관한 카테고리 {categories.length}</SectionTitle>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {[...categories]
              .sort((a, b) => (a.archived_at! < b.archived_at! ? 1 : -1))
              .map((cat) => (
                <CategoryRow key={cat.id} model={model} cat={cat} full={catsFull} onClose={onClose} />
              ))}
          </ul>
          {catsFull && <p className="text-micro text-subtle">카테고리 8칸이 다 차 있어요. 하나를 보관하면 되살릴 수 있어요.</p>}
        </section>
      )}

      {boards.length > 0 && (
        <section className="space-y-2">
          <SectionTitle>보관한 판 {boards.length}</SectionTitle>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {boards.map((b) => (
              <BoardRow key={b.id} board={b} onClose={onClose} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function BoardRow({ board, onClose }: { board: DreamBoardRow; onClose: () => void }) {
  const [deleting, setDeleting] = React.useState(false);
  return (
    <li className="flex items-center gap-2 pr-2">
      <Link href={`/dream?board=${board.id}`} onClick={onClose} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left hover:bg-surface-2">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body">{board.dream || "꿈을 쓰지 않은 판"}</span>
          <span className="text-micro text-subtle">
            {formatDateKo(board.started_on, "yyyy.M.d")} – {formatDateKo(kstDate(board.archived_at!), "yyyy.M.d")} · 만다라트·진척·돌아보기를 읽기만
          </span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-subtle" />
      </Link>
      <DeleteIconButton label="보관한 판 삭제" onClick={() => setDeleting(true)} />
      <DeleteBoardDialog open={deleting} board={board} onClose={() => setDeleting(false)} />
    </li>
  );
}

function CategoryRow({ model, cat, full, onClose }: { model: DreamModel; cat: DreamCategoryRow; full: boolean; onClose: () => void }) {
  const together = model.data.cells.filter((c) => c.category_id === cat.id && c.archived_at === cat.archived_at).length;
  const [deleting, setDeleting] = React.useState(false);
  return (
    <li className="flex items-center gap-3 px-3 py-2.5">
      <CatDot color={catColor(cat)} />
      <Link href={`/dream/c/${cat.id}`} onClick={onClose} className="min-w-0 flex-1 hover:underline">
        <span className="block truncate text-body">
          {cat.emoji} {cat.name}
        </span>
        <span className="text-micro text-subtle">
          {formatDateKo(kstDate(cat.archived_at!), "yy.M.d")} 보관{together ? ` · 같이 보관한 칸 ${together}개` : ""}
        </span>
      </Link>
      {!full && <RestoreCategoryButton category={cat} variant="ghost" />}
      <DeleteIconButton label={`${cat.name} 삭제`} onClick={() => setDeleting(true)} />
      <DeleteCategoryDialog open={deleting} category={cat} onClose={() => setDeleting(false)} />
    </li>
  );
}

function CellRow({ model, cell, full, onOpen }: { model: DreamModel; cell: DreamCellRow; full: boolean; onOpen: () => void }) {
  const Icon = KIND_ICON[cell.kind];
  const [deleting, setDeleting] = React.useState(false);
  return (
    <li className="flex items-center gap-2 pr-2">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left hover:bg-surface-2">
        <Icon className="size-3.5 shrink-0 text-subtle" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-caption">{cell.title}</span>
          <span className="text-micro text-subtle">
            {CELL_KIND_LABEL[cell.kind]} · {formatDateKo(kstDate(cell.archived_at!), "yy.M.d")} 보관
          </span>
        </span>
      </button>
      {!full && <RestoreCellButton cell={cell} categoryLive variant="ghost" />}
      <DeleteIconButton label={`${cell.title} 삭제`} onClick={() => setDeleting(true)} />
      <DeleteCellDialog
        open={deleting}
        cell={cell}
        habitName={cell.habit_id ? model.ctx.habits.get(cell.habit_id)?.name : undefined}
        onClose={() => setDeleting(false)}
      />
    </li>
  );
}

function DeleteIconButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title="삭제"
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-subtle transition-colors hover:bg-danger-soft hover:text-danger"
    >
      <Trash2 className="size-3.5" />
    </button>
  );
}

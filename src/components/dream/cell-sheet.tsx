"use client";

import * as React from "react";
import Link from "next/link";
import { Archive, Check, ChevronRight, PenLine, Trash2 } from "lucide-react";
import { useToggleHabitCheck } from "@/lib/query/hooks";
import { useAddLog, useArchiveCell, useDeleteCell, useDeleteLog, useToggleTaskDone } from "@/lib/query/dream";
import { CELL_KIND_LABEL, catColor, fmtNum } from "@/lib/dream";
import { cellProgress, habitWindow } from "@/lib/dream-progress";
import { addDaysKey, cn, formatDateKo, isHabitDay, relativeDayLabel, weekStartKey, weekdaysLabel } from "@/lib/utils";
import { WEEKDAY_LABEL } from "@/lib/constants";
import type { DreamCategoryRow, DreamCellRow } from "@/lib/types";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { Bar } from "./parts";
import { CellForm } from "./cell-form";
import { CellEmotions } from "./cell-emotions";
import type { DreamModel } from "./model";
import { withBoard } from "./board-link";
import { RestoreCellButton } from "./restore";

export type CellTarget =
  | { mode: "view"; cellId: string }
  | { mode: "new"; categoryId: string; position: number };

/** 칸 시트: 보기(체크·끝냄·값 적기·메모) ↔ 고치기. 휴대폰에서는 아래에서 올라온다 */
export function CellSheet({
  model,
  target,
  onClose,
  readOnly,
}: {
  model: DreamModel;
  target: CellTarget | null;
  onClose: () => void;
  readOnly?: boolean;
}) {
  const [editing, setEditing] = React.useState(false);
  const [createdId, setCreatedId] = React.useState<string | null>(null);
  // 시트를 새로 열 때마다 보기 모드로
  const key = target ? (target.mode === "view" ? target.cellId : `${target.categoryId}:${target.position}`) : "";
  const [lastKey, setLastKey] = React.useState(key);
  if (key !== lastKey) {
    setLastKey(key);
    setEditing(false);
    setCreatedId(null);
  }

  const cellId = createdId ?? (target?.mode === "view" ? target.cellId : null);
  const cell = cellId ? model.data.cells.find((c) => c.id === cellId) : undefined;
  const categoryId = cell?.category_id ?? (target?.mode === "new" ? target.categoryId : null);
  const category = model.data.categories.find((c) => c.id === categoryId);
  const color = catColor(category);
  const creating = target?.mode === "new" && !createdId;
  const taken = React.useMemo(
    () => new Set(model.data.cells.filter((c) => !c.archived_at && c.habit_id && c.id !== cell?.id).map((c) => c.habit_id!)),
    [model.data.cells, cell?.id],
  );

  return (
    <Dialog
      sheet
      open={!!target}
      onClose={onClose}
      title={
        creating ? (
          <span className="flex items-center gap-2">
            <span>{category?.emoji}</span> {category?.name} · 새 실천 칸
          </span>
        ) : (
          <span className="block pr-2">{cell?.title ?? ""}</span>
        )
      }
      description={
        !creating && cell && category ? (
          <span className="flex flex-wrap items-center gap-1.5">
            <span style={{ color }} className="font-medium">
              {category.emoji} {category.name}
            </span>
            <span aria-hidden>·</span>
            <span>{CELL_KIND_LABEL[cell.kind]}</span>
            {model.focus.has(cell.id) && <Badge tone="accent">이번 주 집중</Badge>}
            {cell.archived_at && <Badge>보관함</Badge>}
          </span>
        ) : undefined
      }
    >
      {creating || editing ? (
        <CellForm
          key={cell?.id ?? "new"}
          cell={editing ? cell : undefined}
          slot={creating && target?.mode === "new" ? { category_id: target.categoryId, position: target.position } : undefined}
          habits={model.habits}
          takenHabitIds={taken}
          onCancel={() => (creating ? onClose() : setEditing(false))}
          onDone={(c) => {
            setCreatedId(c.id);
            setEditing(false);
          }}
        />
      ) : cell ? (
        <CellBody model={model} cell={cell} category={category} color={color} readOnly={readOnly || model.readOnly || !!cell.archived_at} onEdit={() => setEditing(true)} onClose={onClose} />
      ) : null}
    </Dialog>
  );
}

function CellBody({
  model,
  cell,
  category,
  color,
  readOnly,
  onEdit,
  onClose,
}: {
  model: DreamModel;
  cell: DreamCellRow;
  category: DreamCategoryRow | undefined;
  color: string;
  readOnly: boolean;
  onEdit: () => void;
  onClose: () => void;
}) {
  const p = cellProgress(cell, model.ctx);
  const [confirmArchive, setConfirmArchive] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  return (
    <div className="space-y-5">
      {cell.note && <p className="whitespace-pre-line text-body text-muted">{cell.note}</p>}

      {cell.kind === "habit" && <HabitBody model={model} cell={cell} color={color} readOnly={readOnly} />}
      {cell.kind === "task" && <TaskBody model={model} cell={cell} color={color} readOnly={readOnly} />}
      {cell.kind === "number" && <NumberBody model={model} cell={cell} color={color} readOnly={readOnly} />}

      <MemoBody model={model} cell={cell} readOnly={readOnly} />

      <CellEmotions model={model} cell={cell} readOnly={readOnly} />

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        {category && (
          <Link
            href={withBoard(model, `/dream/c/${category.id}`)}
            onClick={onClose}
            className="inline-flex items-center gap-0.5 text-caption text-muted hover:text-foreground"
          >
            {category.name} 자세히 <ChevronRight className="size-3.5" />
          </Link>
        )}
        {!model.readOnly && (
          <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirmDelete(true)}
              aria-label="이 칸 삭제"
              className="hover:bg-danger-soft hover:text-danger"
            >
              <Trash2 className="size-3.5" /> 삭제
            </Button>
            {cell.archived_at ? (
              <RestoreCellButton cell={cell} categoryLive={!!category && !category.archived_at} />
            ) : (
              !readOnly && (
                <>
                  <Button variant="ghost" size="sm" onClick={() => setConfirmArchive(true)}>
                    <Archive className="size-3.5" /> 보관
                  </Button>
                  <Button variant="secondary" size="sm" onClick={onEdit}>
                    <PenLine className="size-3.5" /> 고치기
                  </Button>
                </>
              )
            )}
          </div>
        )}
      </div>
      {p.lastMoved && (
        <p className="-mt-3 text-micro text-subtle">마지막 움직임 {relativeDayLabel(p.lastMoved, model.today)}</p>
      )}
      <ArchiveCellDialog
        open={confirmArchive}
        cell={cell}
        habitName={cell.habit_id ? model.ctx.habits.get(cell.habit_id)?.name : undefined}
        onClose={() => setConfirmArchive(false)}
        onArchived={onClose}
      />
      <DeleteCellDialog
        open={confirmDelete}
        cell={cell}
        habitName={cell.habit_id ? model.ctx.habits.get(cell.habit_id)?.name : undefined}
        onClose={() => setConfirmDelete(false)}
        onDeleted={onClose}
      />
    </div>
  );
}

/* ───────── 반복 ───────── */

function HabitBody({ model, cell, color, readOnly }: { model: DreamModel; cell: DreamCellRow; color: string; readOnly: boolean }) {
  const toast = useToast();
  const toggle = useToggleHabitCheck();
  const habit = cell.habit_id ? model.ctx.habits.get(cell.habit_id) : undefined;
  if (!habit) {
    return (
      <p className="rounded-lg bg-warning-soft px-3 py-2.5 text-caption text-warning">
        이어진 지속활동이 없어요. 고치기에서 다시 잇거나 방향 칸으로 바꿀 수 있어요.
      </p>
    );
  }
  const checks = model.ctx.checks.get(habit.id);
  const today = model.today;
  const doneToday = !!checks?.has(today);
  const dueToday = isHabitDay(habit, today);
  const w = habitWindow(habit, checks, today, today);
  const week = Array.from({ length: 7 }, (_, i) => addDaysKey(weekStartKey(today), i));

  function flip() {
    toggle.mutate(
      { habit_id: habit!.id, entry_date: today, done: !doneToday },
      { onError: (e) => toast.push({ tone: "error", title: "체크를 저장하지 못했습니다", description: e.message }) },
    );
  }

  return (
    <div className="space-y-3">
      {!readOnly && habit.active && (
        <button
          type="button"
          onClick={flip}
          aria-pressed={doneToday}
          className={cn(
            "flex h-12 w-full items-center justify-center gap-2 rounded-lg border text-body font-semibold transition-colors",
            doneToday ? "border-transparent text-white" : "border-border bg-surface hover:bg-surface-2",
          )}
          style={doneToday ? { background: color } : undefined}
        >
          <Check className="size-4" strokeWidth={3} />
          {doneToday ? "오늘 했어요" : dueToday ? "오늘 체크하기" : "오늘은 쉬는 요일 · 그래도 체크"}
        </button>
      )}
      {!habit.active && <p className="text-caption text-subtle">지속활동을 쉬는 중이에요. 설정 &gt; 활동 관리에서 다시 시작할 수 있어요.</p>}
      <div className="flex items-center justify-between gap-3">
        <div className="flex gap-1.5" aria-label="이번 주">
          {week.map((d) => {
            const due = isHabitDay(habit, d) && d >= habit.started_at;
            const done = checks?.has(d);
            return (
              <div key={d} className="flex flex-col items-center gap-1">
                <span className={cn("text-micro", d === today ? "font-semibold text-foreground" : "text-subtle")}>
                  {WEEKDAY_LABEL[new Date(d + "T00:00:00").getDay()]}
                </span>
                <span
                  className={cn("size-5 rounded-full border", !due && !done && "border-dashed border-border opacity-50")}
                  style={done ? { background: color, borderColor: color } : due ? { borderColor: color } : undefined}
                />
              </div>
            );
          })}
        </div>
        <div className="text-right">
          <p className="text-heading font-semibold tabular">{w.due >= 4 ? `${Math.round((w.hit / w.due) * 100)}%` : `${w.hit}/${w.due}`}</p>
          <p className="text-micro text-subtle">
            최근 4주 {w.hit}/{w.due} · {habit.emoji ? `${habit.emoji} ` : ""}
            {weekdaysLabel(habit.weekdays)}
          </p>
        </div>
      </div>
    </div>
  );
}

/* ───────── 한 번 ───────── */

function TaskBody({ model, cell, color, readOnly }: { model: DreamModel; cell: DreamCellRow; color: string; readOnly: boolean }) {
  const toast = useToast();
  const toggle = useToggleTaskDone();
  const done = !!cell.done_on;
  function set(done_on: string | null) {
    toggle.mutate(
      { id: cell.id, done_on },
      { onError: (e) => toast.push({ tone: "error", title: "저장하지 못했습니다", description: e.message }) },
    );
  }
  return (
    <div className="space-y-2">
      {done ? (
        <div className="flex items-center justify-between rounded-lg px-3 py-3" style={{ background: `color-mix(in oklab, ${color} 14%, transparent)` }}>
          <span className="flex items-center gap-2 text-body font-semibold">
            <Check className="size-4" strokeWidth={3} style={{ color }} /> {formatDateKo(cell.done_on!)}에 끝냈어요
          </span>
          {!readOnly && (
            <Button variant="ghost" size="sm" onClick={() => set(null)}>
              되돌리기
            </Button>
          )}
        </div>
      ) : (
        !readOnly && (
          <Button className="w-full" size="lg" onClick={() => set(model.today)}>
            <Check className="size-4" strokeWidth={3} /> 끝냈어요
          </Button>
        )
      )}
      {cell.due_on && !done && (
        <p className={cn("text-caption", cell.due_on < model.today ? "text-warning" : "text-subtle")}>
          {formatDateKo(cell.due_on)}까지{cell.due_on < model.today ? " · 기한이 지났어요" : ""}
        </p>
      )}
    </div>
  );
}

/* ───────── 숫자 ───────── */

const PACE_LABEL = { ahead: "앞서고 있어요", on: "제때 가고 있어요", behind: "조금 뒤처졌어요", late: "기한이 지났어요" } as const;

function NumberBody({ model, cell, color, readOnly }: { model: DreamModel; cell: DreamCellRow; color: string; readOnly: boolean }) {
  const toast = useToast();
  const add = useAddLog();
  const del = useDeleteLog();
  const p = cellProgress(cell, model.ctx);
  const [value, setValue] = React.useState("");
  const [date, setDate] = React.useState(model.today);
  const logs = (model.ctx.logs.get(cell.id) ?? []).filter((l) => l.value !== null).slice(-6).reverse();
  const unit = cell.unit ?? "";
  const sum = cell.measure === "sum";

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(value.replace(/,/g, ""));
    if (!value.trim() || !Number.isFinite(n)) return;
    add.mutate(
      { cell_id: cell.id, log_date: date, value: n },
      {
        onSuccess: () => setValue(""),
        onError: (err) => toast.push({ tone: "error", title: "값을 저장하지 못했습니다", description: err.message }),
      },
    );
  }

  return (
    <div className="space-y-3">
      <div>
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-display font-semibold tabular leading-none">
            {fmtNum(p.current)}
            <span className="ml-1 text-body font-normal text-muted">{unit}</span>
          </p>
          <p className="text-caption text-muted">
            목표 {fmtNum(cell.target_value)}
            {unit} · {p.label}
          </p>
        </div>
        <Bar value={p.value} color={color} className="mt-2 h-2" />
        <p className="mt-1.5 text-micro text-subtle">
          {sum ? `누적 · 시작 ${fmtNum(cell.start_value ?? 0)}${unit}` : `현재값 · 시작 ${fmtNum(cell.start_value)}${unit}`}
          {cell.due_on ? ` · ${formatDateKo(cell.due_on, "M월 d일")}까지` : ""}
          {p.pace ? ` · ${PACE_LABEL[p.pace]}` : ""}
        </p>
      </div>
      {!readOnly && (
        <form onSubmit={submit} className="flex gap-2">
          <Input
            inputMode="decimal"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={sum ? `더할 값 (${unit || "숫자"})` : `지금 값 (${unit || "숫자"})`}
            className="min-w-0 flex-1"
          />
          <Input type="date" value={date} max={model.today} onChange={(e) => setDate(e.target.value || model.today)} className="w-[9.5rem] shrink-0" />
          <Button type="submit" variant="secondary" loading={add.isPending} disabled={!value.trim()}>
            적기
          </Button>
        </form>
      )}
      {logs.length > 0 && (
        <ul className="divide-y divide-border rounded-lg border border-border text-caption">
          {logs.map((l) => (
            <li key={l.id} className="flex items-center gap-3 px-3 py-2">
              <span className="w-16 shrink-0 text-subtle">{formatDateKo(l.log_date, "M/d (EEE)")}</span>
              <span className="flex-1 tabular font-medium">
                {sum && Number(l.value) > 0 ? "+" : ""}
                {fmtNum(l.value)}
                {unit}
              </span>
              {!readOnly && (
                <button type="button" onClick={() => del.mutate(l.id)} className="rounded p-1 text-subtle hover:bg-surface-2 hover:text-danger" aria-label="이 값 지우기">
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ───────── 메모 (모든 칸) ───────── */

function MemoBody({ model, cell, readOnly }: { model: DreamModel; cell: DreamCellRow; readOnly: boolean }) {
  const toast = useToast();
  const add = useAddLog();
  const del = useDeleteLog();
  const [text, setText] = React.useState("");
  const memos = (model.ctx.logs.get(cell.id) ?? []).filter((l) => l.note && l.value === null).slice(-5).reverse();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    add.mutate(
      { cell_id: cell.id, log_date: model.today, note: text.trim() },
      {
        onSuccess: () => setText(""),
        onError: (err) => toast.push({ tone: "error", title: "메모를 저장하지 못했습니다", description: err.message }),
      },
    );
  }

  if (readOnly && memos.length === 0) return null;
  return (
    <div className="space-y-2">
      <p className="text-caption font-medium text-muted">
        {cell.kind === "note" ? "한 줄 남기기" : "메모"}
        <span className="ml-1.5 font-normal text-subtle">진척은 그대로, 움직임으로 쳐요</span>
      </p>
      {!readOnly && (
        <form onSubmit={submit} className="flex gap-2">
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="예: 오늘 오랜 친구에게 먼저 연락함" maxLength={200} className="min-w-0 flex-1" />
          <Button type="submit" variant="secondary" loading={add.isPending} disabled={!text.trim()}>
            남기기
          </Button>
        </form>
      )}
      {memos.length > 0 && (
        <ul className="space-y-1.5">
          {memos.map((m) => (
            <li key={m.id} className="group flex items-start gap-2 text-caption">
              <span className="w-12 shrink-0 pt-px text-subtle">{relativeDayLabel(m.log_date, model.today)}</span>
              <span className="flex-1 text-foreground">{m.note}</span>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => del.mutate(m.id)}
                  className="rounded p-0.5 text-subtle opacity-0 hover:text-danger group-hover:opacity-100 focus-visible:opacity-100"
                  aria-label="메모 지우기"
                >
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ───────── 삭제 (되돌릴 수 없음) ───────── */

export function DeleteCellDialog({
  open,
  cell,
  habitName,
  onClose,
  onDeleted,
}: {
  open: boolean;
  cell: DreamCellRow;
  habitName?: string;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const toast = useToast();
  const del = useDeleteCell();
  function run(deleteHabit: boolean) {
    del.mutate(
      { id: cell.id, deleteHabit },
      {
        onSuccess: () => {
          toast.push({ tone: "success", title: "칸을 삭제했어요" });
          onClose();
          onDeleted?.();
        },
        onError: (e) => toast.push({ tone: "error", title: "삭제하지 못했습니다", description: e.message }),
      },
    );
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`“${cell.title}”을(를) 삭제할까요?`}
      description="칸과 그동안 적은 값·메모·감정 연결이 모두 지워지고 되돌릴 수 없어요. 기록을 남기고 싶다면 보관을 써 주세요."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            취소
          </Button>
          {habitName && (
            <Button variant="danger" onClick={() => run(true)} disabled={del.isPending}>
              지속활동까지 삭제
            </Button>
          )}
          <Button variant="danger" onClick={() => run(false)} loading={del.isPending}>
            {habitName ? "칸만 삭제" : "삭제"}
          </Button>
        </>
      }
    >
      {habitName && (
        <p className="text-caption text-muted">
          이어진 지속활동 “{habitName}”은 칸만 삭제하면 그대로 남아 쓰기 화면에서 계속 체크할 수 있어요. 지속활동까지 삭제하면 그 체크 기록도 지워져요.
        </p>
      )}
    </Dialog>
  );
}

/* ───────── 보관 ───────── */

export function ArchiveCellDialog({
  open,
  cell,
  habitName,
  onClose,
  onArchived,
}: {
  open: boolean;
  cell: DreamCellRow;
  habitName?: string;
  onClose: () => void;
  onArchived?: () => void;
}) {
  const toast = useToast();
  const archive = useArchiveCell();
  function run(deleteHabit: boolean) {
    archive.mutate(
      { id: cell.id, deleteHabit },
      {
        onSuccess: () => {
          toast.push({ tone: "success", title: "칸을 보관했어요", description: "지난 기록은 그대로 남아요. 만다라트 위 보관함에서 되살릴 수 있어요." });
          onClose();
          onArchived?.();
        },
        onError: (e) => toast.push({ tone: "error", title: "보관하지 못했습니다", description: e.message }),
      },
    );
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="이 칸을 보관할까요?"
      description="만다라트에서 사라지고 그 자리가 비어요. 지난 진척과 기록은 남고, 보관함에서 되살릴 수 있어요."
      footer={
        habitName ? (
          <>
            <Button variant="danger" onClick={() => run(true)} disabled={archive.isPending}>
              지속활동도 지우기
            </Button>
            <Button onClick={() => run(false)} loading={archive.isPending}>
              칸만 보관
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              취소
            </Button>
            <Button onClick={() => run(false)} loading={archive.isPending}>
              보관
            </Button>
          </>
        )
      }
    >
      {habitName && (
        <p className="text-caption text-muted">
          이어진 지속활동 “{habitName}”은 남겨 두면 쓰기 화면에서 계속 체크할 수 있어요. 지우면 그 체크 기록도 함께 지워져요.
        </p>
      )}
    </Dialog>
  );
}

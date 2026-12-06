"use client";

import * as React from "react";
import Link from "next/link";
import { Archive, ArrowUp, Check, PenLine, Trash2, X } from "lucide-react";
import { useToggleHabitCheck } from "@/lib/query/hooks";
import { useAddLog, useArchiveCell, useDeleteCell, useDeleteLog, useToggleTaskDone } from "@/lib/query/dream";
import { CELL_KIND_LABEL, catColor, fmtNum } from "@/lib/dream";
import { cellProgress, habitWindow, habitWindowLabel } from "@/lib/dream-progress";
import { addDaysKey, cn, formatDateKo, isHabitDay, relativeDayLabel, weekStartKey } from "@/lib/utils";
import { isCountHabit, periodProgress, scheduleLabel } from "@/lib/habit-goal";
import { WEEKDAY_LABEL } from "@/lib/constants";
import type { DreamCategoryRow, DreamCellRow } from "@/lib/types";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { Bar } from "./parts";
import { CellForm } from "./cell-form";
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
            <Link
              href={withBoard(model, `/dream/c/${category.id}`)}
              onClick={onClose}
              style={{ color }}
              className="font-medium underline-offset-2 hover:underline"
              title={`${category.name} 자세히`}
            >
              {category.emoji} {category.name}
            </Link>
            <span aria-hidden>·</span>
            <span>{CELL_KIND_LABEL[cell.kind]}</span>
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
  const habitName = cell.habit_id ? model.ctx.habits.get(cell.habit_id)?.name : undefined;
  return (
    <div className="space-y-6">
      {cell.note && <p className="whitespace-pre-line text-body leading-relaxed text-muted">{cell.note}</p>}

      {cell.kind === "habit" && <HabitBody model={model} cell={cell} color={color} readOnly={readOnly} />}
      {cell.kind === "task" && <TaskBody model={model} cell={cell} color={color} readOnly={readOnly} />}
      {cell.kind === "number" && <NumberBody model={model} cell={cell} color={color} readOnly={readOnly} />}

      <Journal model={model} cell={cell} readOnly={readOnly} />

      <div className="flex items-center gap-1 border-t border-border pt-3">
        <span className="mr-auto text-micro text-subtle">
          {p.lastMoved ? `마지막 움직임 ${relativeDayLabel(p.lastMoved, model.today)}` : "아직 움직임이 없어요"}
        </span>
        {!model.readOnly && (
          <>
            <IconAction label="이 칸 삭제" danger onClick={() => setConfirmDelete(true)}>
              <Trash2 className="size-4" />
            </IconAction>
            {cell.archived_at ? (
              <RestoreCellButton cell={cell} categoryLive={!!category && !category.archived_at} />
            ) : (
              !readOnly && (
                <>
                  <IconAction label="보관" onClick={() => setConfirmArchive(true)}>
                    <Archive className="size-4" />
                  </IconAction>
                  <Button variant="secondary" size="sm" onClick={onEdit} className="ml-1">
                    <PenLine className="size-3.5" /> 고치기
                  </Button>
                </>
              )
            )}
          </>
        )}
      </div>

      <ArchiveCellDialog open={confirmArchive} cell={cell} habitName={habitName} onClose={() => setConfirmArchive(false)} onArchived={onClose} />
      <DeleteCellDialog open={confirmDelete} cell={cell} habitName={habitName} onClose={() => setConfirmDelete(false)} onDeleted={onClose} />
    </div>
  );
}

/** 글자 없는 작은 버튼 (마우스를 올리면 이름이 뜬다) */
function IconAction({ label, danger, onClick, children }: { label: string; danger?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex size-8 items-center justify-center rounded-md text-subtle transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent",
        danger && "hover:bg-danger-soft hover:text-danger",
      )}
    >
      {children}
    </button>
  );
}

/** 체크 한 줄: 반복 칸의 오늘 체크, 한 번 칸의 끝냄. 하면 카테고리 색이 옅게 찬다 */
function CheckRow({
  done,
  color,
  label,
  meta,
  metaClassName,
  onClick,
  disabled,
}: {
  done: boolean;
  color: string;
  label: React.ReactNode;
  meta?: React.ReactNode;
  metaClassName?: string;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || !onClick}
      aria-pressed={done}
      className="group flex min-h-14 w-full items-center gap-3 rounded-xl px-4 py-3 text-left transition-[background-color,transform] duration-150 enabled:active:scale-[0.99] disabled:cursor-default focus-visible:outline-2 focus-visible:outline-accent"
      style={{ background: done ? `color-mix(in oklab, ${color} 18%, var(--surface))` : "var(--surface-2)" }}
    >
      <span
        className="grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors"
        style={done ? { background: color, borderColor: color } : { borderColor: `color-mix(in oklab, ${color} 65%, var(--border))` }}
      >
        <Check
          className={cn("size-3.5 transition-opacity", done ? "opacity-100" : "opacity-0 group-enabled:group-hover:opacity-50")}
          strokeWidth={3.5}
          style={{ color: done ? "var(--surface)" : color }}
        />
      </span>
      <span className="min-w-0 flex-1 text-body font-semibold">{label}</span>
      {meta && <span className={cn("shrink-0 text-caption text-muted", metaClassName)}>{meta}</span>}
    </button>
  );
}

/* ───────── 반복 ───────── */

function HabitBody({ model, cell, color, readOnly }: { model: DreamModel; cell: DreamCellRow; color: string; readOnly: boolean }) {
  const toast = useToast();
  const toggle = useToggleHabitCheck();
  const habit = cell.habit_id ? model.ctx.habits.get(cell.habit_id) : undefined;
  if (!habit) {
    return (
      <p className="rounded-xl bg-warning-soft px-4 py-3 text-caption text-warning">
        이어진 지속활동이 없어요. 고치기에서 다시 잇거나 방향 칸으로 바꿀 수 있어요.
      </p>
    );
  }
  const checks = model.ctx.checks.get(habit.id);
  const today = model.today;
  const doneToday = !!checks?.has(today);
  // 횟수 활동(주 2회)은 정한 요일이 없다: 이번 기간에 몇 번 했는지를 보여 준다
  const counted = isCountHabit(habit) ? habit : null;
  const cur = counted ? periodProgress(counted, checks, today, today) : null;
  const dueToday = !counted && isHabitDay(habit, today);
  const w = habitWindow(habit, checks, today, today);
  const week = Array.from({ length: 7 }, (_, i) => addDaysKey(weekStartKey(today), i));
  const showWeek = !counted || counted.period === "week";

  function flip() {
    toggle.mutate(
      { habit_id: habit!.id, entry_date: today, done: !doneToday },
      { onError: (e) => toast.push({ tone: "error", title: "체크를 저장하지 못했습니다", description: e.message }) },
    );
  }

  return (
    <div className="space-y-4">
      {habit.active ? (
        <CheckRow
          done={doneToday}
          color={color}
          label={doneToday ? "오늘 했어요" : counted || dueToday ? "오늘 체크하기" : "쉬는 요일이지만 체크하기"}
          meta={`${habit.emoji ? `${habit.emoji} ` : ""}${scheduleLabel(habit)}`}
          onClick={readOnly ? undefined : flip}
        />
      ) : (
        <p className="rounded-xl bg-surface-2 px-4 py-3 text-caption text-muted">지속활동을 쉬는 중이에요. 설정 &gt; 활동 관리에서 다시 시작할 수 있어요.</p>
      )}
      <div className="flex items-center justify-between gap-3 px-1">
        {showWeek ? (
          <div className="flex gap-2" aria-label="이번 주">
            {week.map((d) => {
              const due = !counted && isHabitDay(habit, d) && d >= habit.started_at;
              const done = checks?.has(d);
              return (
                <div key={d} className="flex flex-col items-center gap-1">
                  <span className={cn("text-micro", d === today ? "font-semibold text-foreground" : "text-subtle")}>
                    {WEEKDAY_LABEL[new Date(d + "T00:00:00").getDay()]}
                  </span>
                  <span
                    className={cn("size-2.5 rounded-full", !done && "bg-foreground/10")}
                    style={done ? { background: color } : due ? { boxShadow: `inset 0 0 0 1.5px ${color}`, background: "transparent" } : undefined}
                  />
                </div>
              );
            })}
          </div>
        ) : (
          cur && <PeriodPips count={cur.count} target={cur.target} name={cur.name} color={color} />
        )}
        {cur ? (
          <div className="text-right">
            <p className="text-heading font-semibold tabular leading-none" style={cur.met ? { color } : undefined}>
              {cur.count}/{cur.target}
            </p>
            <p className="mt-1 text-micro text-subtle">
              {cur.met ? `${cur.name} 채웠어요` : cur.name}
              {cur.partial
                ? ` · ${cur.note}`
                : w.due
                  ? ` · ${habitWindowLabel(habit)} ${Math.round((w.hit / w.due) * 100)}%`
                  : ""}
            </p>
          </div>
        ) : (
          <div className="text-right">
            <p className="text-heading font-semibold tabular leading-none">{w.due >= 4 ? `${Math.round((w.hit / w.due) * 100)}%` : `${w.hit}/${w.due}`}</p>
            <p className="mt-1 text-micro text-subtle">
              최근 4주 {w.hit}/{w.due}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

/** 횟수 활동(월·연)의 이번 기간: 목표만큼 점, 한 만큼 채운다. 점이 너무 많으면 막대로 */
function PeriodPips({ count, target, name, color }: { count: number; target: number; name: string; color: string }) {
  return (
    <div className="min-w-0 space-y-1.5" aria-label={`${name} ${count}/${target}`}>
      <p className="text-micro text-subtle">{name}</p>
      {target <= 14 ? (
        <div className="flex flex-wrap gap-1.5">
          {Array.from({ length: target }, (_, i) => (
            <span
              key={i}
              className="size-2.5 rounded-full"
              style={i < count ? { background: color } : { boxShadow: `inset 0 0 0 1.5px ${color}` }}
            />
          ))}
        </div>
      ) : (
        <Bar value={Math.min(1, count / target)} color={color} className="h-1.5 w-32" />
      )}
    </div>
  );
}

/* ───────── 한 번 ───────── */

function TaskBody({ model, cell, color, readOnly }: { model: DreamModel; cell: DreamCellRow; color: string; readOnly: boolean }) {
  const toast = useToast();
  const toggle = useToggleTaskDone();
  const done = !!cell.done_on;
  const late = !done && !!cell.due_on && cell.due_on < model.today;
  function set(done_on: string | null) {
    toggle.mutate(
      { id: cell.id, done_on },
      { onError: (e) => toast.push({ tone: "error", title: "저장하지 못했습니다", description: e.message }) },
    );
  }
  return (
    <CheckRow
      done={done}
      color={color}
      label={done ? `${formatDateKo(cell.done_on!, "M월 d일")}에 끝냈어요` : readOnly ? "아직 끝내지 않았어요" : "끝냈어요"}
      meta={
        done
          ? !readOnly && "되돌리기"
          : cell.due_on && (late ? `기한 지남 · ${formatDateKo(cell.due_on, "M월 d일")}` : `${formatDateKo(cell.due_on, "M월 d일 (EEE)")}까지`)
      }
      metaClassName={late ? "text-warning" : done ? "text-subtle group-enabled:group-hover:text-foreground" : undefined}
      onClick={readOnly ? undefined : () => set(done ? null : model.today)}
    />
  );
}

/* ───────── 숫자 ───────── */

const PACE_LABEL = { ahead: "앞서고 있어요", on: "제때 가고 있어요", behind: "조금 뒤처졌어요", late: "기한이 지났어요" } as const;

function NumberBody({ model, cell, color, readOnly }: { model: DreamModel; cell: DreamCellRow; color: string; readOnly: boolean }) {
  const p = cellProgress(cell, model.ctx);
  const unit = cell.unit ?? "";
  const sum = cell.measure === "sum";
  const meta = [
    sum ? `누적 · 시작 ${fmtNum(cell.start_value ?? 0)}${unit}` : `현재값 · 시작 ${fmtNum(cell.start_value)}${unit}`,
    cell.due_on && `${formatDateKo(cell.due_on, "M월 d일")}까지`,
    p.pace && PACE_LABEL[p.pace],
  ].filter(Boolean);
  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-surface-2 px-4 py-4">
        <div className="flex items-end justify-between gap-2">
          <p className="text-display font-semibold tabular leading-none">
            {fmtNum(p.current)}
            <span className="ml-1 text-body font-normal text-muted">{unit}</span>
          </p>
          <p className="text-caption text-muted tabular">
            목표 {fmtNum(cell.target_value)}
            {unit} · {p.label}
          </p>
        </div>
        <Bar value={p.value} color={color} className="mt-3 h-1.5" />
        <p className="mt-2 text-micro text-subtle">{meta.join(" · ")}</p>
      </div>
      {!readOnly && <ValueComposer model={model} cell={cell} />}
    </div>
  );
}

/** 값 적기: 숫자 · 단위 · 날짜(기본 오늘)를 한 줄에 */
function ValueComposer({ model, cell }: { model: DreamModel; cell: DreamCellRow }) {
  const toast = useToast();
  const add = useAddLog();
  const [value, setValue] = React.useState("");
  const [date, setDate] = React.useState(model.today);
  const unit = cell.unit ?? "";
  const sum = cell.measure === "sum";

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(value.replace(/,/g, ""));
    if (!value.trim() || !Number.isFinite(n)) return;
    add.mutate(
      { cell_id: cell.id, log_date: date, value: n },
      {
        onSuccess: () => {
          setValue("");
          setDate(model.today);
        },
        onError: (err) => toast.push({ tone: "error", title: "값을 저장하지 못했습니다", description: err.message }),
      },
    );
  }

  return (
    <form onSubmit={submit} className={composerClass}>
      <input
        inputMode="decimal"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={sum ? "더할 값" : "지금 값"}
        aria-label={sum ? "더할 값" : "지금 값"}
        className="h-10 min-w-0 flex-1 bg-transparent text-body tabular placeholder:text-subtle focus:outline-none"
      />
      {unit && <span className="text-caption text-muted">{unit}</span>}
      <label className="relative ml-1 inline-flex h-7 shrink-0 cursor-pointer items-center rounded-full bg-surface px-2.5 text-micro text-muted hover:text-foreground">
        {date === model.today ? "오늘" : formatDateKo(date, "M/d")}
        <input
          type="date"
          value={date}
          max={model.today}
          onChange={(e) => setDate(e.target.value || model.today)}
          aria-label="날짜"
          className="absolute inset-0 cursor-pointer opacity-0"
        />
      </label>
      <SendButton label="값 적기" disabled={!value.trim()} loading={add.isPending} />
    </form>
  );
}

/* ───────── 기록: 메모 (모든 칸) + 숫자 값 ───────── */

const composerClass =
  "flex items-center gap-2 rounded-xl border border-border bg-surface-2 pl-4 pr-1.5 transition-[border-color,box-shadow] focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/15";

function SendButton({ label, disabled, loading }: { label: string; disabled: boolean; loading: boolean }) {
  return (
    <button
      type="submit"
      disabled={disabled || loading}
      aria-label={label}
      title={label}
      className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-opacity disabled:opacity-25"
    >
      <ArrowUp className={cn("size-4", loading && "animate-pulse")} strokeWidth={2.5} />
    </button>
  );
}

const JOURNAL_PREVIEW = 4;

function Journal({ model, cell, readOnly }: { model: DreamModel; cell: DreamCellRow; readOnly: boolean }) {
  const toast = useToast();
  const add = useAddLog();
  const del = useDeleteLog();
  const [text, setText] = React.useState("");
  const [all, setAll] = React.useState(false);
  const unit = cell.unit ?? "";
  const sum = cell.measure === "sum";
  const items = [...(model.ctx.logs.get(cell.id) ?? [])].filter((l) => l.value !== null || l.note).reverse();
  const shown = all ? items : items.slice(0, JOURNAL_PREVIEW);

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

  if (readOnly && items.length === 0) return null;
  return (
    <div className="space-y-2">
      {!readOnly && (
        <form onSubmit={submit} className={composerClass}>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={cell.kind === "note" ? "한 줄 남기기" : "메모 남기기"}
            aria-label="메모"
            maxLength={200}
            className="h-11 min-w-0 flex-1 bg-transparent text-body placeholder:text-subtle focus:outline-none"
          />
          <SendButton label="메모 남기기" disabled={!text.trim()} loading={add.isPending} />
        </form>
      )}
      {shown.length > 0 && (
        <ul>
          {shown.map((l) => (
            <li key={l.id} className="group flex items-baseline gap-3 py-1.5 pl-1">
              <span className="w-12 shrink-0 text-micro text-subtle">{relativeDayLabel(l.log_date, model.today)}</span>
              <span className="min-w-0 flex-1 break-words text-caption">
                {l.value !== null ? (
                  <span className="font-semibold tabular">
                    {sum && Number(l.value) > 0 ? "+" : ""}
                    {fmtNum(l.value)}
                    {unit}
                  </span>
                ) : null}
                {l.value !== null && l.note ? " · " : ""}
                {l.note}
              </span>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => del.mutate(l.id)}
                  className="self-center rounded p-1 text-subtle opacity-0 transition-opacity hover:text-danger focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-60"
                  aria-label={l.value !== null ? "이 값 지우기" : "메모 지우기"}
                >
                  <X className="size-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {items.length > JOURNAL_PREVIEW && (
        <button type="button" onClick={() => setAll((v) => !v)} className="pl-1 text-micro text-muted hover:text-foreground">
          {all ? "접기" : `${items.length - JOURNAL_PREVIEW}개 더 보기`}
        </button>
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

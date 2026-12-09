"use client";

import * as React from "react";
import Link from "next/link";
import { Check, GripVertical, Plus, X } from "lucide-react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type Modifier,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { HabitRow } from "@/lib/types";
import {
  useHabits,
  useHabitChecks,
  useReorderHabits,
  useToggleHabitCheck,
  useUpdateHabit,
} from "@/lib/query/hooks";
import { cn, isHabitDay, weekdayOf } from "@/lib/utils";
import { isCountHabit } from "@/lib/habit-goal";
import { WEEKDAY_LABEL } from "@/lib/constants";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmojiPicker } from "@/components/ui/emoji-picker";
import { useToast } from "@/components/ui/toast";
import { Skeleton } from "@/components/ui/skeleton";
import { HabitDreamTag, useHabitDreamLinks, type HabitDreamLink } from "@/components/dream/habit-link";
import {
  MissButton,
  NoteAddButton,
  NoteComposer,
  NoteLine,
  NotesLink,
  StatusBar,
  lastNotesBefore,
  missedOn,
  notesOn,
  storedNoteIds,
  useCheckNotes,
  type CheckNotes,
  type LastNote,
} from "./check-note";

/** 위아래로만 끌리게 */
const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 });

export function HabitChecklist({ dateKey }: { dateKey: string }) {
  const toast = useToast();
  const habitsQuery = useHabits();
  const checksQuery = useHabitChecks(dateKey);
  const toggleCheck = useToggleHabitCheck();
  const reorder = useReorderHabits();
  const updateHabit = useUpdateHabit();
  const dreamLinks = useHabitDreamLinks();

  const all = React.useMemo(() => habitsQuery.data ?? [], [habitsQuery.data]);
  const active = React.useMemo(() => all.filter((h) => h.active), [all]);
  // 요일로 정한 활동만. 횟수 활동(주 2회)은 아래 "횟수로 채우는 목표" 카드가 따로 보여 준다
  const weekly = React.useMemo(() => active.filter((h) => !isCountHabit(h)), [active]);
  // 그 요일에 해당하는 활동만
  const habits = React.useMemo(() => weekly.filter((h) => isHabitDay(h, dateKey)), [weekly, dateKey]);
  const dayLabel = WEEKDAY_LABEL[weekdayOf(dateKey)];
  const done = React.useMemo(
    () =>
      new Set(
        (checksQuery.data ?? [])
          .filter((c) => c.entry_date === dateKey && c.done)
          .map((c) => c.habit_id),
      ),
    [checksQuery.data, dateKey],
  );
  // 못 했어요로 체크한 활동
  const missed = React.useMemo(() => missedOn(checksQuery.data, dateKey), [checksQuery.data, dateKey]);
  // 체크하고 남긴 메모 · 지난 메모 (같은 30일 체크 캐시에서)
  const notes = React.useMemo(() => notesOn(checksQuery.data, dateKey), [checksQuery.data, dateKey]);
  const stored = React.useMemo(() => storedNoteIds(checksQuery.data, dateKey), [checksQuery.data, dateKey]);
  const lastNotes = React.useMemo(() => lastNotesBefore(checksQuery.data, dateKey), [checksQuery.data, dateKey]);
  const note = useCheckNotes(dateKey, notes, missed);

  const sensors = useSensors(
    // 살짝 움직여야 끌기 시작 (손잡이를 눌렀다 떼는 건 무시)
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    // 터치는 잠깐 누르고 있어야 끌림 (스크롤과 구분)
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  /** 체크 칸: 비어 있으면 했어요, 했어요 · 못 했어요면 풀기 */
  function toggle(habitId: string) {
    const on = !done.has(habitId) && !missed.has(habitId);
    // 체크하면 그 아래 메모 칸을 연다 (이미 남긴 메모가 있으면 그대로 보여 준다)
    if (on && !stored.has(habitId)) note.open(habitId);
    if (!on) note.dismiss(habitId);
    save(habitId, on, false);
  }

  /** 못 했어요: 왜 못 했는지 남길 칸을 연다 */
  function miss(habitId: string) {
    if (!stored.has(habitId)) note.open(habitId);
    save(habitId, false, true);
  }

  function save(habitId: string, on: boolean, isMissed: boolean) {
    // 캐시를 먼저 바꾸고(낙관적 업데이트) 실패하면 되돌린다
    toggleCheck.mutate(
      { habit_id: habitId, entry_date: dateKey, done: on, missed: isMissed },
      {
        onError: (e) =>
          toast.push({ tone: "error", title: "체크를 저장하지 못했습니다", description: e.message }),
      },
    );
  }

  function setEmoji(id: string, emoji: string | null) {
    updateHabit.mutate(
      { id, emoji },
      { onError: (e) => toast.push({ tone: "error", title: "이모지를 저장하지 못했습니다", description: e.message }) },
    );
  }

  /**
   * 오늘 보이는 활동끼리 순서를 바꾸면, 전체 목록에서 그 활동들이 있던 자리에
   * 새 순서대로 다시 끼워 넣는다 (다른 요일 활동의 위치는 그대로).
   */
  function onDragEnd({ active: from, over }: DragEndEvent) {
    if (!over || from.id === over.id) return;
    const ids = habits.map((h) => h.id);
    const moved = arrayMove(ids, ids.indexOf(String(from.id)), ids.indexOf(String(over.id)));
    const visible = new Set(ids);
    let k = 0;
    const next = all.map((h) => (visible.has(h.id) ? moved[k++] : h.id));
    reorder.mutate(next, {
      onError: (e) => toast.push({ tone: "error", title: "순서를 저장하지 못했습니다", description: e.message }),
    });
  }

  if (habitsQuery.isPending || checksQuery.isPending) {
    return (
      <Card>
        <CardBody className="space-y-3">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-8" />
          <Skeleton className="h-8" />
        </CardBody>
      </Card>
    );
  }

  // 횟수 활동만 있으면 이 카드는 숨긴다 (아래 목표 카드만)
  if (active.length > 0 && weekly.length === 0) return null;

  return (
    <Card>
      <CardHeader
        title="오늘 이어간 활동"
        description={
          habits.length
            ? `${dayLabel}요일 · ${habits.filter((h) => done.has(h.id)).length}/${habits.length} 완료${
                habits.some((h) => missed.has(h.id)) ? ` · ${habits.filter((h) => missed.has(h.id)).length}개 못 함` : ""
              }`
            : active.length
              ? `${dayLabel}요일`
              : "지속하고 싶은 활동을 등록하세요"
        }
        action={
          <div className="flex items-center">
            <NotesLink />
            <Link
              href="/settings#habits"
              className="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-foreground"
              aria-label="활동 관리"
            >
              <Plus className="size-4" />
            </Link>
          </div>
        }
      />
      <CardBody className="pt-4">
        {active.length === 0 ? (
          <p className="text-caption text-muted">
            예: 아침 산책, 영어 10분, 주 3회 운동. 설정에서 요일이나 횟수(주 2회 · 월 1회)와 함께 추가할 수 있습니다.
          </p>
        ) : habits.length === 0 ? (
          <p className="text-caption text-muted">오늘은 예정된 활동이 없어요. 쉬어 가는 날입니다.</p>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[verticalOnly]} onDragEnd={onDragEnd}>
            <StatusBar
              done={habits.filter((h) => done.has(h.id)).length}
              missed={habits.filter((h) => missed.has(h.id)).length}
              total={habits.length}
              className="mb-3"
            />
            <SortableContext items={habits.map((h) => h.id)} strategy={verticalListSortingStrategy}>
              <ul className="space-y-1">
                {habits.map((h) => (
                  <HabitItem
                    key={h.id}
                    habit={h}
                    on={done.has(h.id)}
                    missed={missed.has(h.id)}
                    dream={dreamLinks.get(h.id)}
                    note={notes.get(h.id)}
                    last={lastNotes.get(h.id)}
                    notes={note}
                    onToggle={() => toggle(h.id)}
                    onMiss={() => miss(h.id)}
                    onEmoji={(e) => setEmoji(h.id, e)}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
        )}
      </CardBody>
    </Card>
  );
}

function HabitItem({
  habit: h,
  on,
  missed,
  dream,
  note,
  last,
  notes,
  onToggle,
  onMiss,
  onEmoji,
}: {
  habit: HabitRow;
  on: boolean;
  /** 못 했어요로 체크함 */
  missed: boolean;
  /** 이어진 만다라트 카테고리 */
  dream?: HabitDreamLink;
  /** 그날 남긴 메모 */
  note?: string;
  /** 지난 메모 */
  last?: LastNote;
  notes: CheckNotes;
  onToggle: () => void;
  onMiss: () => void;
  onEmoji: (emoji: string | null) => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: h.id,
  });
  const composing = notes.openId === h.id;
  const marked = on || missed;
  const showNote = marked && !!note && !composing;
  const sub = !!dream || showNote;

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "group relative rounded-lg transition-[background-color,box-shadow]",
        isDragging
          ? "z-10 bg-surface shadow-md ring-1 ring-border"
          : on
            ? "bg-accent/[0.06]"
            : missed
              ? "bg-warning/[0.07]"
              : !composing && "hover:bg-surface-2",
      )}
    >
      <div className="flex items-center gap-1 pr-1.5">
        {/* 손잡이: 끌어서 순서 바꾸기 */}
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={`${h.name} 순서 바꾸기`}
          className={cn(
            "flex h-9 w-5 shrink-0 cursor-grab touch-none items-center justify-center rounded text-subtle transition-opacity active:cursor-grabbing",
            "opacity-40 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-60",
            isDragging && "opacity-100",
          )}
        >
          <GripVertical className="size-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggle}
          aria-pressed={marked}
          aria-label={`${h.name} ${on ? "완료 취소" : missed ? "못 했어요 취소" : "완료"}`}
          title={missed ? "못 했어요 — 다시 누르면 취소" : undefined}
          className="flex h-9 shrink-0 items-center px-1"
        >
          <span
            className={cn(
              "flex size-5 items-center justify-center rounded-[6px] border transition-colors",
              on
                ? "border-transparent bg-accent text-accent-foreground"
                : missed
                  ? "border-warning/50 bg-warning-soft text-warning"
                  : "border-border-strong bg-surface",
            )}
          >
            {on && <Check className="size-3.5" strokeWidth={3} />}
            {missed && <X className="size-3.5" strokeWidth={3} />}
          </span>
        </button>

        <EmojiPicker value={h.emoji} onChange={onEmoji} size="sm" />

        {/* 이름이 먼저: 이어진 만다라트 카테고리 · 남긴 메모는 이름 아래 작은 줄로 (이름을 줄이지 않게) */}
        <div className={cn("flex min-w-0 flex-1 flex-col pl-1", showNote ? "gap-0.5 py-1.5" : dream ? "py-1" : "py-0")}>
          <button
            type="button"
            onClick={onToggle}
            tabIndex={-1}
            aria-hidden
            className={cn(
              "w-full truncate text-left text-body",
              sub ? "leading-snug" : "py-2",
              on && "text-muted line-through decoration-border-strong",
              missed && "text-muted",
            )}
          >
            {h.name}
          </button>
          {dream && <HabitDreamTag link={dream} className="self-start" />}
          {showNote && <NoteLine note={note} missed={missed} onEdit={() => notes.open(h.id)} />}
        </div>

        {/* 체크했는데 메모가 없으면 다시 열 수 있게 */}
        {marked && !note && !composing && (
          <NoteAddButton
            name={h.name}
            onClick={() => notes.open(h.id)}
            className="opacity-60 group-hover:opacity-100 focus-visible:opacity-100"
          />
        )}
        {/* 아직 체크하지 않았으면: 못 했어요 */}
        {!marked && !composing && (
          <MissButton
            name={h.name}
            onClick={onMiss}
            className="opacity-40 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-60"
          />
        )}
      </div>

      {composing && (
        <NoteComposer
          key={`${h.id}:${note ?? ""}`}
          name={h.name}
          initial={note}
          last={last}
          missed={missed}
          onDraft={(t) => notes.onDraft(h.id, t)}
          onSubmit={(t) => notes.submit(h.id, t)}
          onClose={notes.close}
          className="mb-2 ml-6 mr-1 mt-0.5"
        />
      )}
    </li>
  );
}

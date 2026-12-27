"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarArrowUp,
  Check,
  GripVertical,
  Lightbulb,
  MoreHorizontal,
  Plus,
  Star,
  Undo2,
} from "lucide-react";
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
import {
  TODO_CATEGORIES,
  TODO_REASONS,
  TODO_TITLE_MAX,
  postponeCount,
  sortTodos,
  splitTodoLines,
  type TodoAction,
  type TodoRow,
} from "@/lib/todo";
import { TODO_WINDOW_DAYS, loadGap, percent, todoStats } from "@/lib/todo-stats";
import { useAddTodos, useDeleteTodo, useReorderTodos, useTodoAction, useTodos } from "@/lib/query/todos";
import { addDaysKey, cn, formatDateKo } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { StatusBar } from "./check-note";

/*
 * 오늘 할 일 (docs/todo.md). "오늘 이어간 활동" 위에 둔다.
 * - 오늘: 지난 할 일(못 끝낸 것) → 남은 일 → 끝낸 일
 * - 예정: 내일 뒤로 잡아 둔 일
 * 미루면 바로 옮기고, 이유는 그 뒤에 골라도 되고 안 골라도 된다.
 */

/** 위아래로만 끌리게 */
const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 });
/** 이만큼 미루면 작게 나누자고 말한다 */
const NUDGE_FROM = 3;

/** 방금 옮기거나 뺀 일: 되돌리기 · 이유 고르기 */
interface Notice {
  kind: "move" | "drop";
  ids: string[];
  title: string;
  to?: string;
  /** 미룬 것이면 이유를 묻는다 */
  ask: boolean;
}

export function TodoList({ today }: { today: string }) {
  const toast = useToast();
  const query = useTodos();
  const add = useAddTodos();
  const act = useTodoAction();
  const reorder = useReorderTodos();
  const remove = useDeleteTodo();
  const [tab, setTab] = React.useState<"today" | "later">("today");
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<Notice | null>(null);

  const tomorrow = addDaysKey(today, 1);
  const todos = React.useMemo(() => query.data ?? [], [query.data]);
  const groups = React.useMemo(() => {
    const open = sortTodos(todos.filter((t) => t.status === "open"));
    return {
      overdue: open.filter((t) => t.due_date < today).sort((a, b) => a.due_date.localeCompare(b.due_date)),
      now: open.filter((t) => t.due_date === today),
      later: open.filter((t) => t.due_date > today).sort((a, b) => a.due_date.localeCompare(b.due_date)),
      done: todos
        .filter((t) => t.status === "done" && t.done_date === today)
        .sort((a, b) => (a.done_at ?? "").localeCompare(b.done_at ?? "")),
    };
  }, [todos, today]);
  const load = React.useMemo(
    () => loadGap(todoStats(todos, addDaysKey(today, -(TODO_WINDOW_DAYS - 1)), today)),
    [todos, today],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const failed = (title: string) => (e: Error) => toast.push({ tone: "error", title, description: e.message });
  const run = (ids: string[], action: TodoAction) =>
    act.mutate({ ids, action }, { onError: failed("할 일을 저장하지 못했습니다") });

  /** 저장하지 못하면 적은 글을 입력칸에 돌려준다 */
  function addLines(lines: string[], restore: (text: string) => void) {
    const last = todos.reduce((m, t) => Math.max(m, t.sort_order), 0);
    add.mutate(
      lines.map((title, i) => ({
        id: crypto.randomUUID(),
        title,
        due_date: tab === "today" ? today : tomorrow,
        sort_order: last + 1 + i,
      })),
      {
        onError: (e) => {
          restore(lines.join(" / "));
          failed("할 일을 추가하지 못했습니다")(e);
        },
      },
    );
  }

  function toggle(t: TodoRow) {
    if (notice?.ids.includes(t.id)) setNotice(null);
    setOpenId(null);
    run([t.id], t.status === "done" ? { type: "reopen" } : { type: "done", on: today });
  }

  function move(list: TodoRow[], to: string) {
    const moved = list.filter((t) => t.due_date !== to);
    if (!moved.length) return;
    setOpenId(null);
    run(moved.map((t) => t.id), { type: "move", to, on: today });
    setNotice({
      kind: "move",
      ids: moved.map((t) => t.id),
      title: moved.length > 1 ? `${moved.length}개` : moved[0].title,
      to,
      // 지난 일을 오늘로 가져오거나 앞으로의 일정을 바꾼 것에는 이유를 묻지 않는다
      ask: to > today && moved.some((t) => t.due_date <= today),
    });
  }

  function drop(t: TodoRow) {
    setOpenId(null);
    run([t.id], { type: "drop" });
    setNotice({ kind: "drop", ids: [t.id], title: t.title, ask: false });
  }

  function undo() {
    if (!notice) return;
    run(notice.ids, { type: notice.kind === "drop" ? "reopen" : "unmove" });
    setNotice(null);
  }

  function star(t: TodoRow) {
    // 꼭 할 일은 맨 위로 올린다 (그 뒤에 끌어서 옮길 수 있다)
    const first = groups.now.reduce((m, x) => Math.min(m, x.sort_order), t.sort_order);
    run([t.id], { type: "edit", important: !t.important, ...(t.important ? {} : { sort_order: first - 1 }) });
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const ids = groups.now.map((t) => t.id);
    const next = arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
    // 이 일들이 쓰던 순서 값을 새 순서대로 나눠 갖는다 (겹치면 하나씩 밀어낸다)
    let prev = -Infinity;
    const order = groups.now.map((t, i) => {
      prev = Math.max(t.sort_order, prev + 1);
      return { id: next[i], sort_order: prev };
    });
    reorder.mutate(order, { onError: failed("순서를 저장하지 못했습니다") });
  }

  if (query.isPending) {
    return (
      <Card>
        <CardBody className="space-y-3">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-10" />
          <Skeleton className="h-8" />
        </CardBody>
      </Card>
    );
  }
  if (query.isError && !query.data) {
    return (
      <Card>
        <CardHeader title="오늘 할 일" description="할 일을 불러오지 못했어요" />
        <CardBody className="pt-4">
          <Button variant="secondary" size="sm" onClick={() => void query.refetch()}>
            다시 시도
          </Button>
        </CardBody>
      </Card>
    );
  }

  const { overdue, now, later, done } = groups;
  const total = now.length + done.length;
  const row = (t: TodoRow, extra?: Partial<RowProps>) => ({
    todo: t,
    today,
    tomorrow,
    editing: openId === t.id,
    onEdit: (on: boolean) => setOpenId(on ? t.id : null),
    onToggle: () => toggle(t),
    onMove: (to: string) => move([t], to),
    onDrop: () => drop(t),
    onStar: () => star(t),
    onSave: (action: TodoAction) => run([t.id], action),
    onDelete: () => {
      setOpenId(null);
      remove.mutate(t.id, { onError: failed("할 일을 지우지 못했습니다") });
    },
    ...extra,
  });

  return (
    <Card>
      <CardHeader
        title="오늘 할 일"
        description={
          total
            ? `${done.length}/${total} 완료${overdue.length ? ` · 지난 할 일 ${overdue.length}개` : ""}`
            : overdue.length
              ? `지난 할 일 ${overdue.length}개`
              : "오늘 끝내고 싶은 일을 적어 두세요"
        }
        action={
          <div className="flex items-center gap-1">
            <Segmented<"today" | "later">
              size="sm"
              value={tab}
              onChange={(v) => {
                setTab(v);
                setOpenId(null);
              }}
              options={[
                { value: "today", label: "오늘" },
                { value: "later", label: later.length ? `예정 ${later.length}` : "예정" },
              ]}
            />
            <Link
              href="/habits?tab=todo"
              className="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-foreground"
              aria-label="할 일 인사이트 보기"
              title="할 일 인사이트"
            >
              <Lightbulb className="size-4" />
            </Link>
          </div>
        }
      />
      <CardBody className="space-y-3 pt-4">
        {tab === "today" && <StatusBar done={done.length} total={total} />}
        <AddTodo key={tab} placeholder={tab === "today" ? "할 일 추가" : "내일 할 일 추가"} onAdd={addLines} />

        {notice && (
          <MoveNotice
            notice={notice}
            today={today}
            reason={todos.find((t) => t.id === notice.ids[0])?.moves.at(-1)?.reason ?? null}
            onReason={(reason) => run(notice.ids, { type: "reason", reason })}
            onUndo={undo}
            onClose={() => setNotice(null)}
          />
        )}

        {tab === "today" ? (
          <>
            {overdue.length > 0 && (
              <section className="rounded-lg border border-warning/30 bg-warning/[0.05] pb-1.5">
                <div className="flex items-center justify-between gap-2 py-1 pl-3 pr-1.5">
                  <p className="text-caption font-medium text-warning">지난 할 일 {overdue.length}개</p>
                  <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => move(overdue, today)}>
                    {overdue.length > 1 ? "모두 오늘로" : "오늘로"}
                  </Button>
                </div>
                <ul className="space-y-0.5 px-1">
                  {overdue.map((t) => (
                    <TodoItem
                      key={t.id}
                      {...row(t, { dateLabel: `${formatDateKo(t.due_date, "M/d (EEE)")}에 하려던 일`, moveTo: overdue.length > 1 ? "today" : "none" })}
                    />
                  ))}
                </ul>
              </section>
            )}

            {now.length > 0 && (
              <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[verticalOnly]} onDragEnd={onDragEnd}>
                <SortableContext items={now.map((t) => t.id)} strategy={verticalListSortingStrategy}>
                  <ul className="space-y-0.5">
                    {now.map((t) => (
                      <SortableTodo key={t.id} {...row(t)} />
                    ))}
                  </ul>
                </SortableContext>
              </DndContext>
            )}

            {now.length === 0 && done.length > 0 && (
              <p className="text-caption text-muted">
                {overdue.length ? "오늘 적은 일은 모두 끝냈어요." : "오늘 할 일을 모두 끝냈어요."}
              </p>
            )}

            {load && now.length + done.length > load.best.max && (
              <p className="text-caption leading-relaxed text-muted">
                요즘은 하루 {load.best.label}일 때 {percent(load.best)}%를 끝냈어요. 꼭 오늘이 아니어도 되는 일은 내일로 옮겨도 좋아요.
              </p>
            )}

            {now.length > 1 && (
              <div className="flex justify-end">
                <Button variant="ghost" size="sm" onClick={() => move(now, tomorrow)}>
                  남은 {now.length}개 모두 내일로 <ArrowRight className="size-3.5" />
                </Button>
              </div>
            )}

            {done.length > 0 && (
              <ul className="space-y-0.5 border-t border-border pt-2">
                {done.map((t) => (
                  <TodoItem key={t.id} {...row(t)} />
                ))}
              </ul>
            )}
          </>
        ) : later.length === 0 ? (
          <p className="text-caption text-muted">내일 할 일을 미리 적거나, 오늘 못 한 일을 내일로 미루면 여기에 모여요.</p>
        ) : (
          <ul className="space-y-0.5">
            {later.map((t) => (
              <TodoItem
                key={t.id}
                {...row(t, { dateLabel: t.due_date === tomorrow ? "내일" : formatDateKo(t.due_date), moveTo: "today" })}
              />
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

/* ───────── 추가 ───────── */

function AddTodo({
  placeholder,
  onAdd,
}: {
  placeholder: string;
  onAdd: (lines: string[], restore: (text: string) => void) => void;
}) {
  const [text, setText] = React.useState("");
  const ref = React.useRef<HTMLInputElement>(null);

  function submit() {
    // 한글 마지막 글자를 놓치지 않게 화면 값을 읽는다
    const lines = splitTodoLines(ref.current?.value ?? text);
    if (!lines.length) return;
    setText("");
    onAdd(lines, (back) => setText((cur) => cur || back.slice(0, TODO_TITLE_MAX)));
    ref.current?.focus();
  }

  return (
    <div className="flex items-center gap-2 rounded-lg border border-border bg-surface pl-3 pr-1.5 transition-[border-color,box-shadow] focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/15">
      <Plus aria-hidden className="size-4 shrink-0 text-subtle" />
      <input
        ref={ref}
        value={text}
        maxLength={TODO_TITLE_MAX}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        onPaste={(e) => {
          // 여러 줄을 붙여 넣으면 한 줄이 할 일 하나
          const pasted = e.clipboardData.getData("text");
          const lines = splitTodoLines(pasted);
          if (text.trim() || lines.length < 2) return;
          e.preventDefault();
          onAdd(lines, setText);
        }}
        aria-label={placeholder}
        placeholder={placeholder}
        enterKeyHint="done"
        className="h-10 min-w-0 flex-1 bg-transparent text-body placeholder:text-subtle focus:outline-none"
      />
      <Button variant="soft" size="sm" className="h-7" onClick={submit} disabled={!text.trim()}>
        추가
      </Button>
    </div>
  );
}

/* ───────── 방금 옮긴 일 ───────── */

function MoveNotice({
  notice,
  today,
  reason,
  onReason,
  onUndo,
  onClose,
}: {
  notice: Notice;
  today: string;
  reason: string | null;
  onReason: (r: (typeof TODO_REASONS)[number] | null) => void;
  onUndo: () => void;
  onClose: () => void;
}) {
  const where =
    notice.to === today ? "오늘로 가져왔어요" : notice.to === addDaysKey(today, 1) ? "내일로 옮겼어요" : `${formatDateKo(notice.to ?? today)}로 옮겼어요`;
  return (
    <div role="status" className="animate-fade-up rounded-lg bg-surface-2/70 px-3 py-2">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 text-caption">
          <span className="line-clamp-1 break-all font-medium">{notice.title}</span>
          <span className="text-muted">{notice.kind === "drop" ? "안 하기로 했어요" : where}</span>
        </p>
        <Button variant="ghost" size="sm" className="h-7 px-2" onClick={onUndo}>
          <Undo2 className="size-3.5" /> 되돌리기
        </Button>
        <Button variant="ghost" size="sm" className="h-7 px-2" onClick={onClose}>
          닫기
        </Button>
      </div>
      {notice.ask && (
        <div className="mt-2 border-t border-border pt-2">
          <p className="text-micro text-muted">왜 미뤘나요? 골라 두면 인사이트와 리포트에 쓰여요.</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {TODO_REASONS.map((r) => (
              <Pick key={r} on={reason === r} onClick={() => onReason(reason === r ? null : r)}>
                {r}
              </Pick>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Pick({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-micro font-medium transition-colors",
        on ? "border-transparent bg-primary text-primary-foreground" : "border-border bg-surface text-foreground hover:bg-surface-2",
      )}
    >
      {children}
    </button>
  );
}

/* ───────── 한 줄 ───────── */

interface RowProps {
  todo: TodoRow;
  today: string;
  tomorrow: string;
  editing: boolean;
  /** 제목 아래 날짜 (지난 일 · 예정) */
  dateLabel?: string;
  /** 오른쪽 버튼이 옮길 곳 */
  moveTo?: "tomorrow" | "today" | "none";
  onEdit: (open: boolean) => void;
  onToggle: () => void;
  onMove: (to: string) => void;
  onDrop: () => void;
  onStar: () => void;
  onSave: (action: TodoAction) => void;
  onDelete: () => void;
}

function SortableTodo(props: RowProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: props.todo.id,
  });
  return (
    <TodoItem
      {...props}
      itemRef={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      dragging={isDragging}
      handle={
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={`${props.todo.title} 순서 바꾸기`}
          className={cn(
            "flex h-9 w-5 shrink-0 cursor-grab touch-none items-center justify-center rounded text-subtle transition-opacity active:cursor-grabbing",
            "opacity-40 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-60",
            isDragging && "opacity-100",
          )}
        >
          <GripVertical className="size-3.5" />
        </button>
      }
    />
  );
}

function TodoItem({
  todo: t,
  today,
  tomorrow,
  editing,
  dateLabel,
  moveTo = "tomorrow",
  onEdit,
  onToggle,
  onMove,
  onDrop,
  onStar,
  onSave,
  onDelete,
  itemRef,
  style,
  dragging,
  handle,
}: RowProps & {
  itemRef?: (el: HTMLElement | null) => void;
  style?: React.CSSProperties;
  dragging?: boolean;
  handle?: React.ReactNode;
}) {
  const done = t.status === "done";
  const late = postponeCount(t);
  const meta = [dateLabel, late ? `${late}번 미룸` : null, t.category].filter(Boolean).join(" · ");

  return (
    <li
      ref={itemRef}
      style={style}
      className={cn(
        "group relative rounded-lg transition-[background-color,box-shadow]",
        dragging ? "z-10 bg-surface shadow-md ring-1 ring-border" : editing ? "bg-surface-2/60" : "hover:bg-surface-2",
      )}
    >
      <div className="flex items-start gap-1 pr-1">
        {handle}
        <button
          type="button"
          onClick={onToggle}
          aria-pressed={done}
          aria-label={`${t.title} ${done ? "완료 취소" : "완료"}`}
          className={cn("flex h-9 shrink-0 items-center px-1", !handle && "pl-2")}
        >
          <span
            className={cn(
              "flex size-5 items-center justify-center rounded-[6px] border transition-colors",
              done ? "border-transparent bg-accent text-accent-foreground" : "border-border-strong bg-surface",
            )}
          >
            {done && <Check className="size-3.5" strokeWidth={3} />}
          </span>
        </button>

        <button
          type="button"
          onClick={() => (done ? onToggle() : onEdit(!editing))}
          title={done ? undefined : "눌러서 고치기"}
          className="min-w-0 flex-1 py-1.5 pl-1 text-left"
        >
          <span
            className={cn(
              "block break-words text-body leading-snug",
              done && "text-muted line-through decoration-border-strong",
            )}
          >
            {t.important && (
              <Star aria-label="꼭 할 일" className="mr-1 inline size-3.5 -translate-y-px fill-warning text-warning" />
            )}
            {t.title}
          </span>
          {meta && <span className="mt-0.5 block text-micro text-subtle">{meta}</span>}
          {!done && late >= NUDGE_FROM && (
            <span className="mt-0.5 block text-micro text-warning">자꾸 밀린다면 첫 동작만 남게 작게 고쳐 보세요</span>
          )}
        </button>

        {!done && moveTo !== "none" && (
          <Button
            variant="ghost"
            size="sm"
            className="mt-0.5 shrink-0 gap-1 px-2"
            onClick={() => onMove(moveTo === "today" ? today : tomorrow)}
            aria-label={`${t.title} ${moveTo === "today" ? "오늘로" : "내일로"} 옮기기`}
          >
            {moveTo === "today" ? (
              "오늘로"
            ) : (
              <>
                <CalendarArrowUp aria-hidden className="size-3.5" /> 내일로
              </>
            )}
          </Button>
        )}
        {!done && (
          <button
            type="button"
            onClick={() => onEdit(!editing)}
            aria-expanded={editing}
            aria-label={`${t.title} 더 보기`}
            className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md text-subtle transition-colors hover:bg-surface-3 hover:text-foreground"
          >
            <MoreHorizontal className="size-4" />
          </button>
        )}
      </div>
      {editing && !done && (
        <TodoEditor
          todo={t}
          today={today}
          tomorrow={tomorrow}
          onSave={onSave}
          onMove={onMove}
          onStar={onStar}
          onDrop={onDrop}
          onDelete={onDelete}
          onClose={() => onEdit(false)}
        />
      )}
    </li>
  );
}

/* ───────── 고치기 ───────── */

function TodoEditor({
  todo: t,
  today,
  tomorrow,
  onSave,
  onMove,
  onStar,
  onDrop,
  onDelete,
  onClose,
}: Pick<RowProps, "todo" | "today" | "tomorrow" | "onSave" | "onMove" | "onStar" | "onDrop" | "onDelete"> & { onClose: () => void }) {
  const [title, setTitle] = React.useState(t.title);
  const [sure, setSure] = React.useState(false);

  /** 다른 곳을 누르거나 닫을 때도 고친 제목은 남긴다 (빈 글이면 그대로 둔다) */
  function saveTitle() {
    const next = title.trim();
    if (next && next !== t.title) onSave({ type: "edit", title: next });
    else if (!next) setTitle(t.title);
  }

  return (
    <div className="space-y-3 px-3 pb-3 pt-1">
      <input
        value={title}
        maxLength={TODO_TITLE_MAX}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={saveTitle}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter") {
            e.preventDefault();
            saveTitle();
            onClose();
          } else if (e.key === "Escape") onClose();
        }}
        aria-label="할 일 고치기"
        className="h-9 w-full rounded-md border border-border bg-surface px-3 text-body focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15"
      />
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="분야">
        {TODO_CATEGORIES.map((c) => (
          <Pick key={c} on={t.category === c} onClick={() => onSave({ type: "edit", category: t.category === c ? null : c })}>
            {c}
          </Pick>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Pick on={t.important} onClick={onStar}>
          <Star className={cn("size-3", t.important && "fill-current")} /> 꼭 할 일
        </Pick>
        {t.due_date !== tomorrow && (
          <Pick on={false} onClick={() => onMove(tomorrow)}>
            내일로
          </Pick>
        )}
        <label className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 text-micro font-medium">
          날짜
          <input
            type="date"
            value={t.due_date < today ? "" : t.due_date}
            min={today}
            onChange={(e) => {
              if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value) && e.target.value >= today) onMove(e.target.value);
            }}
            className="bg-transparent text-micro tabular focus:outline-none"
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-1 border-t border-border pt-2">
        <Button variant="ghost" size="sm" className="h-7 px-2" onClick={onDrop} title="할 필요가 없어졌을 때. 못 끝낸 일로 세지 않아요">
          안 하기로 하기
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-danger hover:text-danger"
          onClick={() => (sure ? onDelete() : setSure(true))}
          onBlur={() => setSure(false)}
        >
          {sure ? "정말 지우기" : "지우기"}
        </Button>
        <Button variant="soft" size="sm" className="ml-auto h-7" onClick={onClose}>
          닫기
        </Button>
      </div>
    </div>
  );
}

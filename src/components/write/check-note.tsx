"use client";

import * as React from "react";
import Link from "next/link";
import { MessageSquarePlus, MessageSquareQuote, Pencil, X } from "lucide-react";
import type { HabitCheckRow } from "@/lib/types";
import { NOTE_COUNT_FROM, NOTE_MAX, isVisibleNote } from "@/lib/habit-note";
import { useSaveHabitNote } from "@/lib/query/hooks";
import { cn, formatDateKo } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

/*
 * 체크하고 남기는 한 줄 메모.
 * 체크하면 그 활동 아래에 메모 칸이 열리고, 남긴 메모는 이름 아래 한 줄로 보인다 (누르면 고치기).
 * 한 카드에 메모 칸은 하나만: 다른 활동을 체크하면 쓰던 글은 남겨 두고 그쪽으로 옮겨 간다.
 * "못 했어요"로 체크해도 메모 칸이 열린다 (왜 못 했는지). 못 한 날 메모는 노란 줄로 구분한다.
 */

export interface LastNote {
  date: string;
  note: string;
  /** 못 한 날 남긴 메모 */
  missed: boolean;
}

/** 활동별로 그 날짜 전 마지막 메모 (메모 칸에 "지난 메모"로) */
export function lastNotesBefore(checks: HabitCheckRow[] | undefined, dateKey: string) {
  const m = new Map<string, LastNote>();
  for (const c of checks ?? []) {
    if (!isVisibleNote(c) || c.entry_date >= dateKey) continue;
    const prev = m.get(c.habit_id);
    if (!prev || c.entry_date > prev.date) m.set(c.habit_id, { date: c.entry_date, note: c.note, missed: !!c.missed });
  }
  return m;
}

/** 그날 못 했어요로 체크한 활동 */
export function missedOn(checks: HabitCheckRow[] | undefined, dateKey: string) {
  return new Set((checks ?? []).filter((c) => c.entry_date === dateKey && c.missed).map((c) => c.habit_id));
}

/** 그날 메모 (했어요 · 못 했어요로 체크한 활동만) */
export function notesOn(checks: HabitCheckRow[] | undefined, dateKey: string) {
  const m = new Map<string, string>();
  for (const c of checks ?? []) if (c.entry_date === dateKey && isVisibleNote(c)) m.set(c.habit_id, c.note);
  return m;
}

/** 그날 메모가 있는 활동 (체크를 풀어 숨은 메모까지: 다시 체크하면 메모가 돌아오므로 칸을 열지 않는다) */
export function storedNoteIds(checks: HabitCheckRow[] | undefined, dateKey: string) {
  return new Set((checks ?? []).filter((c) => c.entry_date === dateKey && c.note).map((c) => c.habit_id));
}

/** 카드 하나의 메모 칸: 어느 활동 칸이 열려 있는지 · 저장 (못 했어요로 체크한 활동은 그 상태 그대로 메모만) */
export function useCheckNotes(dateKey: string, notes: Map<string, string>, missed?: Set<string>) {
  const toast = useToast();
  const save = useSaveHabitNote();
  const [openId, setOpenId] = React.useState<string | null>(null);
  /** 열린 칸에 쓰는 중인 글 (다른 활동으로 옮겨 갈 때 버리지 않으려고) */
  const draft = React.useRef<{ habitId: string; text: string } | null>(null);

  // 날짜를 바꾸면 닫는다
  const [shownDate, setShownDate] = React.useState(dateKey);
  if (shownDate !== dateKey) {
    setShownDate(dateKey);
    setOpenId(null);
  }

  const submit = React.useCallback(
    (habitId: string, text: string) => {
      draft.current = null;
      save.mutate(
        { habit_id: habitId, entry_date: dateKey, note: text, missed: missed?.has(habitId) },
        { onError: (e) => toast.push({ tone: "error", title: "메모를 저장하지 못했습니다", description: e.message }) },
      );
    },
    [save, dateKey, toast, missed],
  );

  /** 쓰던 글이 있으면 남겨 두고 닫는다 */
  const keepDraft = React.useCallback(() => {
    const d = draft.current;
    draft.current = null;
    if (!d) return;
    const text = d.text.trim();
    if (text && text !== (notes.get(d.habitId) ?? "")) submit(d.habitId, text);
  }, [notes, submit]);

  return {
    openId,
    open: (habitId: string) => {
      if (openId && openId !== habitId) keepDraft();
      draft.current = null;
      setOpenId(habitId);
    },
    /** 체크를 풀면 그 활동 칸은 닫는다 (쓰던 글은 버린다) */
    dismiss: (habitId: string) => {
      if (openId !== habitId) return;
      draft.current = null;
      setOpenId(null);
    },
    close: () => {
      draft.current = null;
      setOpenId(null);
    },
    onDraft: (habitId: string, text: string) => {
      draft.current = { habitId, text };
    },
    submit: (habitId: string, text: string) => {
      submit(habitId, text);
      setOpenId(null);
    },
  };
}

export type CheckNotes = ReturnType<typeof useCheckNotes>;

/** 마우스로 쓰는 화면인지 (휴대폰은 자판이 갑자기 올라오지 않게 바로 입력하지 않는다) */
function finePointer() {
  return typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches;
}

export function NoteComposer({
  name,
  initial,
  last,
  missed,
  onDraft,
  onSubmit,
  onClose,
  className,
}: {
  name: string;
  /** 이미 남긴 메모 (고치기) */
  initial?: string;
  /** 지난 메모 (새로 쓸 때만 보여 준다) */
  last?: LastNote;
  /** 못 했어요로 체크한 날의 메모 (왜 못 했는지) */
  missed?: boolean;
  onDraft?: (text: string) => void;
  /** 빈 글이면 지운다 */
  onSubmit: (text: string) => void;
  onClose: () => void;
  className?: string;
}) {
  const [text, setText] = React.useState(initial ?? "");
  const [fine] = React.useState(finePointer);
  const ref = React.useRef<HTMLTextAreaElement>(null);

  React.useEffect(() => {
    const el = ref.current;
    if (!el || !fine) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, [fine]);

  // 글 길이만큼 높이를 늘린다 (최대 높이를 넘으면 스크롤)
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  function submit() {
    // 한글 입력이 끝나기 전에 Enter 를 누른 경우까지 마지막 글자를 놓치지 않게 화면 값을 읽는다
    const value = (ref.current?.value ?? text).trim();
    if (!value) return;
    if (value === (initial ?? "")) return onClose();
    onSubmit(value);
  }

  return (
    <div
      className={cn(
        "animate-fade-up rounded-lg border bg-surface px-3 pb-2 pt-2.5 shadow-sm",
        missed ? "border-warning/40" : "border-border",
        className,
      )}
    >
      {last && !initial && (
        // 한 줄로 자르되 줄바꿈이 되는 글로 둔다 (nowrap 이면 긴 메모가 카드 폭을 밀어낸다)
        <p className="mb-1 line-clamp-1 break-all text-micro text-subtle">
          지난 메모 · {formatDateKo(last.date, "M/d")}
          {last.missed && " 못 함"} “{last.note}”
        </p>
      )}
      <textarea
        ref={ref}
        rows={1}
        value={text}
        maxLength={NOTE_MAX}
        onChange={(e) => {
          setText(e.target.value);
          onDraft?.(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          }
        }}
        aria-label={`${name} ${missed ? "못 한 이유" : "메모"}`}
        placeholder={missed ? "무엇이 막았나요? 한 줄 남겨 두세요" : "방금 어땠나요? 한 줄 남겨 두세요"}
        enterKeyHint="done"
        className="block max-h-32 w-full resize-none bg-transparent text-body leading-relaxed placeholder:text-subtle focus:outline-none"
      />
      <div className="mt-1.5 flex items-center gap-1">
        <span className="mr-auto text-micro text-subtle tabular">
          {text.length >= NOTE_COUNT_FROM ? `${text.length}/${NOTE_MAX}` : fine ? "Enter로 남기기" : ""}
        </span>
        {initial && (
          <Button variant="ghost" size="sm" className="h-7 px-2 text-danger hover:text-danger" onClick={() => onSubmit("")}>
            지우기
          </Button>
        )}
        <Button variant="ghost" size="sm" className="h-7 px-2.5" onClick={onClose}>
          {initial ? "취소" : "나중에"}
        </Button>
        <Button variant="primary" size="sm" className="h-7 px-3" onClick={submit} disabled={!text.trim()}>
          남기기
        </Button>
      </div>
    </div>
  );
}

/** 남긴 메모 한 줄 (누르면 고치기). 못 한 날 메모는 노란 줄 */
export function NoteLine({
  note,
  missed,
  onEdit,
  className,
}: {
  note: string;
  missed?: boolean;
  onEdit: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onEdit}
      title="메모 고치기"
      className={cn(
        "group/note flex w-full min-w-0 items-start gap-1.5 rounded text-left text-caption leading-snug text-muted transition-colors hover:text-foreground",
        className,
      )}
    >
      <span aria-hidden className={cn("mt-[3px] h-3 w-0.5 shrink-0 rounded-full", missed ? "bg-warning" : "bg-accent/60")} />
      <span className="line-clamp-2 min-w-0 break-words">{note}</span>
      <Pencil aria-hidden className="mt-0.5 size-3 shrink-0 opacity-0 transition-opacity group-hover/note:opacity-100" />
    </button>
  );
}

/** 체크했는데 메모가 없을 때: 메모 칸 다시 열기 */
export function NoteAddButton({ name, onClick, className }: { name: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${name} 메모 남기기`}
      title="한 줄 남기기"
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-md text-subtle transition-colors hover:bg-surface-3 hover:text-foreground",
        className,
      )}
    >
      <MessageSquarePlus className="size-4" />
    </button>
  );
}

/** 체크하지 않은 활동: 못 했어요로 체크하기 */
export function MissButton({ name, onClick, className }: { name: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${name} 못 했어요`}
      title="못 했어요 — 이유를 한 줄 남길 수 있어요"
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-md text-subtle transition-colors hover:bg-warning-soft hover:text-warning",
        className,
      )}
    >
      <X className="size-4" />
    </button>
  );
}

/** 카드 머리 아래 얇은 막대: 했어요(초록) · 못 했어요(노랑) · 남은 것 */
export function StatusBar({
  done,
  missed = 0,
  total,
  className,
}: {
  done: number;
  missed?: number;
  total: number;
  className?: string;
}) {
  if (!total) return null;
  const width = (n: number) => `${Math.min(100, (n / total) * 100)}%`;
  return (
    <div
      role="img"
      aria-label={`${total}개 중 ${done}개 완료${missed ? `, ${missed}개 못 함` : ""}`}
      className={cn("flex h-1.5 overflow-hidden rounded-full bg-foreground/10", className)}
    >
      <span className="h-full bg-accent transition-[width] duration-300" style={{ width: width(done) }} />
      <span className="h-full bg-warning transition-[width] duration-300" style={{ width: width(missed) }} />
    </div>
  );
}

/** 카드 머리의 "메모 모아 보기" */
export function NotesLink() {
  return (
    <Link
      href="/habits"
      className="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-foreground"
      aria-label="지속 활동에서 메모 모아 보기"
      title="지속 활동에서 메모 모아 보기"
    >
      <MessageSquareQuote className="size-4" />
    </Link>
  );
}

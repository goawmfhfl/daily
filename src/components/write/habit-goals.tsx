"use client";

import * as React from "react";
import Link from "next/link";
import { Check, Settings2 } from "lucide-react";
import { differenceInCalendarDays, parseISO } from "date-fns";
import type { HabitPeriod, HabitRow } from "@/lib/types";
import { useHabits, useHabitChecks, useHabitChecksRange, useToday, useToggleHabitCheck } from "@/lib/query/hooks";
import { HABIT_PERIODS, isCountHabit, periodBounds, periodProgress } from "@/lib/habit-goal";
import { cn, formatDateKo } from "@/lib/utils";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { HabitDreamTag, useHabitDreamLinks, type HabitDreamLink } from "@/components/dream/habit-link";
import {
  NoteAddButton,
  NoteComposer,
  NoteLine,
  NotesLink,
  StatusBar,
  lastNotesBefore,
  notesOn,
  storedNoteIds,
  useCheckNotes,
  type CheckNotes,
  type LastNote,
} from "./check-note";

type Progress = ReturnType<typeof periodProgress>;
type Goal = HabitRow & { period: HabitPeriod; target: number };

/**
 * 횟수로 채우는 목표 (주 2회 · 월 1회 · 연 6회). 정한 요일이 없어 "오늘 이어간 활동"과 따로 둔다.
 * 기간마다 묶어 몇 번 했는지 · 몇 번 남았는지를 먼저 보이고, 동그라미를 누르면 그날 한 번으로 센다.
 */
export function HabitGoals({ dateKey }: { dateKey: string }) {
  const toast = useToast();
  const habitsQuery = useHabits();
  const toggle = useToggleHabitCheck();
  const dreamLinks = useHabitDreamLinks();
  const today = useToday() ?? dateKey;

  const goals = React.useMemo(
    () => (habitsQuery.data ?? []).filter((h): h is Goal => h.active && isCountHabit(h)),
    [habitsQuery.data],
  );
  // 그날이 든 주·달·해 체크를 한 번에 받는다
  const range = React.useMemo(() => {
    const bounds = goals.map((h) => periodBounds(h.period, dateKey));
    if (!bounds.length) return null;
    return {
      from: bounds.reduce((m, b) => (b.start < m ? b.start : m), bounds[0].start),
      to: bounds.reduce((m, b) => (b.end > m ? b.end : m), bounds[0].end),
    };
  }, [goals, dateKey]);
  const checksQuery = useHabitChecksRange(range);
  // 메모 · 지난 메모는 "오늘 이어간 활동"과 같은 30일 체크 캐시에서 (따로 요청하지 않는다)
  const recentQuery = useHabitChecks(dateKey);
  const notes = React.useMemo(() => notesOn(recentQuery.data, dateKey), [recentQuery.data, dateKey]);
  const stored = React.useMemo(() => storedNoteIds(recentQuery.data, dateKey), [recentQuery.data, dateKey]);
  const lastNotes = React.useMemo(() => lastNotesBefore(recentQuery.data, dateKey), [recentQuery.data, dateKey]);
  const note = useCheckNotes(dateKey, notes);

  const byHabit = React.useMemo(() => {
    const m = new Map<string, string[]>();
    for (const c of checksQuery.data ?? []) {
      if (c.done) m.set(c.habit_id, [...(m.get(c.habit_id) ?? []), c.entry_date]);
    }
    return m;
  }, [checksQuery.data]);

  const groups = React.useMemo(
    () =>
      HABIT_PERIODS.map((period) => {
        const items = goals
          .filter((h) => h.period === period)
          .map((h) => ({ habit: h, p: periodProgress(h, byHabit.get(h.id), dateKey, today), on: !!byHabit.get(h.id)?.includes(dateKey) }));
        return { period, items };
      }).filter((g) => g.items.length > 0),
    [goals, byHabit, dateKey, today],
  );

  if (!habitsQuery.data || goals.length === 0) return null;
  if (checksQuery.isPending) {
    return (
      <Card>
        <CardBody className="space-y-3">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </CardBody>
      </Card>
    );
  }

  const all = groups.flatMap((g) => g.items);
  const met = all.filter((x) => x.p.met).length;

  function flip(habit: Goal, on: boolean) {
    // 체크하면 그 아래 메모 칸을 연다
    if (!on && !stored.has(habit.id)) note.open(habit.id);
    if (on) note.dismiss(habit.id);
    toggle.mutate(
      { habit_id: habit.id, entry_date: dateKey, done: !on },
      { onError: (e) => toast.push({ tone: "error", title: "체크를 저장하지 못했습니다", description: e.message }) },
    );
  }

  return (
    <Card>
      <CardHeader
        title="횟수로 채우는 목표"
        description={met === all.length ? `${all.length}개 모두 채웠어요` : `${all.length}개 중 ${met}개 채움 · 한 날 체크하면 한 번`}
        action={
          <div className="flex items-center">
            <NotesLink />
            <Link
              href="/settings#habits"
              className="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-foreground"
              aria-label="목표 관리"
            >
              <Settings2 className="size-4" />
            </Link>
          </div>
        }
      />
      <CardBody className="space-y-5 pt-4">
        <StatusBar done={met} total={all.length} />
        {groups.map(({ period, items }) => (
          <section key={period} className="space-y-2">
            <PeriodHeading period={period} p={items[0].p} today={today} />
            <ul className="grid gap-2 sm:grid-cols-2">
              {items.map(({ habit, p, on }) => (
                <GoalRow
                  key={habit.id}
                  habit={habit}
                  p={p}
                  on={on}
                  dateKey={dateKey}
                  today={today}
                  dream={dreamLinks.get(habit.id)}
                  note={notes.get(habit.id)}
                  last={lastNotes.get(habit.id)}
                  notes={note}
                  onToggle={() => flip(habit, on)}
                />
              ))}
            </ul>
          </section>
        ))}
      </CardBody>
    </Card>
  );
}

/** "이번 주 · 12/1–12/7 · 3일 남음" (주만 날짜를 붙인다) */
function PeriodHeading({ period, p, today }: { period: HabitPeriod; p: Progress; today: string }) {
  const current = p.start <= today && today <= p.end;
  const left = current ? differenceInCalendarDays(parseISO(p.end), parseISO(today)) : null;
  const span = period === "week" ? `${formatDateKo(p.start, "M/d")}–${formatDateKo(p.end, "M/d")}` : null;
  return (
    <p className="flex flex-wrap items-baseline gap-x-1.5 px-0.5 text-micro text-subtle">
      <span className="text-caption font-semibold text-foreground">{p.name}</span>
      {span && <span className="tabular">{span}</span>}
      {left !== null && <span>· {left === 0 ? "오늘이 마지막 날" : `${left}일 남음`}</span>}
    </p>
  );
}

function GoalRow({
  habit: h,
  p,
  on,
  dateKey,
  today,
  dream,
  note,
  last,
  notes,
  onToggle,
}: {
  habit: Goal;
  p: Progress;
  /** 그날 체크했는지 */
  on: boolean;
  dateKey: string;
  today: string;
  dream?: HabitDreamLink;
  /** 그날 남긴 메모 */
  note?: string;
  /** 지난 메모 */
  last?: LastNote;
  notes: CheckNotes;
  onToggle: () => void;
}) {
  const left = Math.max(0, p.target - p.count);
  const day = dateKey === today ? "오늘" : formatDateKo(dateKey, "M/d");
  const composing = notes.openId === h.id;
  return (
    // 목표 하나가 작은 타일. 메모를 쓰는 동안은 두 칸을 차지한다
    <li
      className={cn(
        "group rounded-xl border px-3 py-2.5 transition-colors",
        p.met ? "border-accent/30 bg-accent/[0.06]" : "border-border",
        !p.met && !composing && "hover:border-border-strong hover:bg-surface-2/60",
        composing && "sm:col-span-2",
      )}
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onToggle}
          aria-pressed={on}
          aria-label={`${h.name} ${day} ${on ? "체크 취소" : "했어요"}`}
          title={on ? `${day} 한 번 — 다시 누르면 취소` : `${day} 했으면 눌러서 한 번 세기`}
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
            on ? "border-transparent bg-accent text-accent-foreground" : "border-border-strong text-transparent hover:border-accent hover:text-accent/60",
          )}
        >
          <Check className="size-4" strokeWidth={3} />
        </button>

        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-center gap-1.5 text-body leading-snug">
            {h.emoji && <span aria-hidden>{h.emoji}</span>}
            <span className={cn("truncate", p.met && "text-muted")}>{h.name}</span>
          </p>
          <div className="mt-1.5 flex min-w-0 items-center gap-2">
            <Pips count={p.count} target={p.target} met={p.met} />
            {p.partial && <span className="shrink-0 text-micro text-subtle">{p.note}</span>}
            {dream && <HabitDreamTag link={dream} compact className="min-w-0" />}
          </div>
          {on && note && !composing && <NoteLine note={note} onEdit={() => notes.open(h.id)} className="mt-1.5" />}
        </div>

        {on && !note && !composing && (
          <NoteAddButton
            name={h.name}
            onClick={() => notes.open(h.id)}
            className="-mx-1.5 opacity-60 group-hover:opacity-100 focus-visible:opacity-100"
          />
        )}

        <div className="shrink-0 text-right">
          <p className={cn("text-body font-semibold tabular leading-none", p.met && "text-accent")}>
            {p.count}
            <span className="font-normal text-subtle">/{p.target}</span>
          </p>
          <p className={cn("mt-1 text-micro", p.met ? "font-medium text-accent" : "text-subtle")}>
            {p.met ? "채웠어요" : `${left}번 남음`}
          </p>
        </div>
      </div>

      {composing && (
        <NoteComposer
          key={`${h.id}:${note ?? ""}`}
          name={h.name}
          initial={note}
          last={last}
          onDraft={(t) => notes.onDraft(h.id, t)}
          onSubmit={(t) => notes.submit(h.id, t)}
          onClose={notes.close}
          className="mb-0.5 ml-10 mt-2"
        />
      )}
    </li>
  );
}

/** 목표만큼 짧은 막대, 한 만큼 채움 (카테고리 색 점과 헷갈리지 않게). 10번이 넘으면 긴 막대 하나로 */
function Pips({ count, target, met }: { count: number; target: number; met: boolean }) {
  if (target > 10) {
    return (
      <span className="h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-foreground/10" aria-hidden>
        <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (count / target) * 100)}%` }} />
      </span>
    );
  }
  return (
    <span className="flex shrink-0 gap-0.5" aria-hidden>
      {Array.from({ length: target }, (_, i) => (
        <span
          key={i}
          className={cn("h-1.5 w-3 rounded-full", i < count ? "bg-accent" : met ? "bg-accent/25" : "bg-foreground/15")}
        />
      ))}
    </span>
  );
}

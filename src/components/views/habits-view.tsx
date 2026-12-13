"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarRange, MessageSquareQuote, Pencil, RefreshCw, Repeat, Scale, Search, Sparkles } from "lucide-react";
import { subDays, parseISO } from "date-fns";
import type { EntryWithTags, HabitCheckRow, HabitRow, NoteEvidence } from "@/lib/types";
import { isVisibleNote, noteInsightMin } from "@/lib/habit-note";
import { isCountHabit, periodBounds, scheduleLabel } from "@/lib/habit-goal";
import {
  MOOD_MIN_DAYS,
  MOOD_MIN_DIFF,
  doneDates,
  entriesByDate,
  habitMood,
  habitRate,
  missedDates,
  moodDiff,
  type HabitMood,
  type MoodSide,
} from "@/lib/habit-stats";
import {
  useEntries,
  useGenerateHabitNoteInsight,
  useHabitChecksRange,
  useHabitNoteInsight,
  useHabitNotes,
  useHabits,
  useSaveHabitNote,
  useToday,
} from "@/lib/query/hooks";
import { addDaysKey, cn, formatDateKo, isHabitDay, todayKey, weekStartKey } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Button, ButtonLink } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { PageSkeleton, QueryError } from "@/components/ui/query-state";
import { useToast } from "@/components/ui/toast";
import { MeterList } from "@/components/charts/meter-list";
import { NoteComposer } from "@/components/write/check-note";

type Note = HabitCheckRow & { note: string };

/** 달력 · 한 날과 안 한 날 비교는 최근 8주 */
const WEEKS = 8;
const WINDOW_DAYS = WEEKS * 7;
/** 체크율은 최근 30일 */
const RATE_DAYS = 30;

/**
 * 지속 활동: 체크율 · 한 날과 안 한 날의 기록 비교 · 남긴 메모(와 AI 돌아보기)를 한곳에서 본다 (docs/activity-notes.md).
 * 위에서 활동을 고르면(전체 · 활동 하나) 아래 모든 카드가 그 활동으로 바뀐다.
 */
export function HabitsView() {
  const today = useToday();
  const habits = useHabits();
  const notes = useHabitNotes();
  const entries = useEntries();
  // 최근 8주. 횟수 활동이 있으면 그 이번 주·달·해 첫날부터 (기간 횟수를 세려고)
  const range = React.useMemo(() => {
    if (!today || !habits.data) return null;
    let from = todayKey(subDays(parseISO(today), WINDOW_DAYS - 1));
    for (const h of habits.data) {
      if (!isCountHabit(h)) continue;
      const start = periodBounds(h.period, today).start;
      if (start < from) from = start;
    }
    return { from, to: today };
  }, [today, habits.data]);
  const checks = useHabitChecksRange(range);

  const queries = [habits, notes, entries, checks];
  const failed = queries.find((q) => q.isError);
  if (failed) return <QueryError error={failed.error} onRetry={() => queries.forEach((q) => q.isError && q.refetch())} />;
  if (!habits.data || !notes.data || !entries.data || !checks.data || !today) return <PageSkeleton />;

  return (
    <Habits
      habits={habits.data}
      notes={notes.data.filter(isVisibleNote)}
      entries={entries.data}
      checks={checks.data}
      today={today}
    />
  );
}

function Habits({
  habits,
  notes,
  entries,
  checks,
  today,
}: {
  habits: HabitRow[];
  notes: Note[];
  entries: EntryWithTags[];
  checks: HabitCheckRow[];
  today: string;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const [q, setQ] = React.useState("");

  const byId = React.useMemo(() => new Map(habits.map((h) => [h.id, h])), [habits]);
  const noteCount = React.useMemo(() => {
    const count = new Map<string, number>();
    for (const n of notes) count.set(n.habit_id, (count.get(n.habit_id) ?? 0) + 1);
    return count;
  }, [notes]);
  // 이어 가는 활동은 정한 순서로, 쉬는 활동은 메모가 있을 때만 뒤에
  const scopes = React.useMemo(
    () =>
      [...habits]
        .filter((h) => h.active || noteCount.has(h.id))
        .sort((a, b) => Number(b.active) - Number(a.active) || a.sort_order - b.sort_order),
    [habits, noteCount],
  );

  const raw = sp.get("habit");
  const scope = raw && scopes.some((h) => h.id === raw) ? raw : "all";
  const scopeHabit = scope === "all" ? null : byId.get(scope) ?? null;
  const setScope = (next: string) => {
    setQ("");
    router.replace(next === "all" ? "/habits" : `/habits?habit=${next}`, { scroll: false });
  };

  const inScope = React.useMemo(() => (scope === "all" ? notes : notes.filter((n) => n.habit_id === scope)), [notes, scope]);
  const shown = React.useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return inScope;
    return inScope.filter((n) => n.note.toLowerCase().includes(needle) || byId.get(n.habit_id)?.name.toLowerCase().includes(needle));
  }, [inScope, q, byId]);

  // 비교는 어제까지 (오늘은 아직 체크 전일 수 있으니)
  const yesterday = addDaysKey(today, -1);
  const windowFrom = addDaysKey(today, -(WINDOW_DAYS - 1));
  const byDate = React.useMemo(() => entriesByDate(entries.filter((e) => e.entry_date >= windowFrom && e.entry_date <= yesterday)), [entries, windowFrom, yesterday]);

  if (scopes.length === 0) {
    return (
      <div className="space-y-8">
        <Header />
        <EmptyState
          icon={<Repeat className="size-5" />}
          title="아직 이어 가는 활동이 없어요"
          description="지속하고 싶은 활동을 등록하면 쓰기 화면에서 체크하고, 여기서 체크율과 그날의 기분, 남긴 메모를 함께 돌아볼 수 있어요."
          action={<ButtonLink href="/settings#habits" variant="primary">활동 등록하기</ButtonLink>}
        />
      </div>
    );
  }

  const monthKey = today.slice(0, 7);
  const thisMonth = inScope.filter((n) => n.entry_date.startsWith(monthKey)).length;
  const first = inScope[inScope.length - 1]?.entry_date;

  return (
    <div className="space-y-6">
      <Header />

      <ScopeChips scopes={scopes} counts={noteCount} total={notes.length} value={scope} onChange={setScope} />

      {scopeHabit ? (
        <HabitDetail
          key={`detail-${scopeHabit.id}`}
          habit={scopeHabit}
          checks={checks}
          notes={inScope}
          mood={habitMood(scopeHabit, doneDates(checks, scopeHabit.id), byDate, windowFrom, yesterday)}
          today={today}
        />
      ) : (
        <Overview habits={scopes.filter((h) => h.active)} checks={checks} byDate={byDate} from={windowFrom} to={yesterday} today={today} onSelect={setScope} />
      )}

      <NoteInsightCard
        key={`insight-${scope}`}
        scope={scope}
        title={scopeHabit ? scopeHabit.name : "모든 활동"}
        count={inScope.length}
        habits={byId}
      />

      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-caption text-muted">
            남긴 메모 <span className="font-semibold text-foreground tabular">{inScope.length}</span>개
            {inScope.length > 0 && (
              <>
                {" · "}이번 달 <span className="tabular">{thisMonth}</span>개
                {first && <> · {formatDateKo(first, "yyyy년 M월 d일")}부터</>}
              </>
            )}
          </p>
          {inScope.length > 0 && (
            <div className="relative sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="메모에서 찾기" className="h-9 pl-9" />
            </div>
          )}
        </div>

        {inScope.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-4 py-8 text-center">
            <MessageSquareQuote className="size-5 text-subtle" />
            <p className="text-caption text-muted">
              아직 남긴 메모가 없어요. 쓰기 화면에서 체크하면 그 아래에 한 줄을 남길 수 있어요.
            </p>
            <Link href="/" className="text-caption font-medium text-accent hover:underline">
              쓰기로 가기 →
            </Link>
          </div>
        ) : shown.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-caption text-muted">
            ‘{q.trim()}’이(가) 들어간 메모가 없어요.
          </p>
        ) : (
          <NoteTimeline notes={shown} habits={byId} showHabit={scope === "all"} today={today} />
        )}
      </section>
    </div>
  );
}

function Header() {
  return (
    <PageHeader
      title="지속 활동"
      description="체크율, 한 날과 안 한 날의 기분 차이, 체크하며 남긴 메모를 함께 보며 이 활동이 나에게 무엇을 주는지 돌아봐요."
      action={
        <Link href="/settings#habits" className="text-caption text-muted hover:text-foreground">
          활동 관리
        </Link>
      }
    />
  );
}

/* ───────── 활동 고르기 ───────── */

function ScopeChips({
  scopes,
  counts,
  total,
  value,
  onChange,
}: {
  scopes: HabitRow[];
  /** 활동별 메모 수 */
  counts: Map<string, number>;
  total: number;
  value: string;
  onChange: (scope: string) => void;
}) {
  return (
    <div role="radiogroup" aria-label="활동 고르기" className="flex flex-wrap gap-1.5">
      <Chip on={value === "all"} onClick={() => onChange("all")} label="전체" count={total} />
      {scopes.map((h) => (
        <Chip
          key={h.id}
          on={value === h.id}
          onClick={() => onChange(h.id)}
          label={h.name}
          emoji={h.emoji}
          count={counts.get(h.id) ?? 0}
          muted={!h.active}
        />
      ))}
    </div>
  );
}

function Chip({
  on,
  onClick,
  label,
  emoji,
  count,
  muted,
}: {
  on: boolean;
  onClick: () => void;
  label: string;
  emoji?: string | null;
  /** 메모 수 (0 이면 안 보인다) */
  count: number;
  /** 쉬는 활동 */
  muted?: boolean;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 max-w-full items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-caption transition-colors",
        on
          ? "border-transparent bg-primary text-primary-foreground"
          : "border-border bg-surface text-foreground hover:border-border-strong hover:bg-surface-2",
        muted && !on && "text-muted",
      )}
    >
      {emoji && <span aria-hidden>{emoji}</span>}
      <span className="truncate">{label}</span>
      {count > 0 && (
        <span className={cn("tabular", on ? "opacity-70" : "text-subtle")} aria-label={`메모 ${count}개`}>
          {count}
        </span>
      )}
    </button>
  );
}

/* ───────── 전체: 체크율 · 한 날과 안 한 날 ───────── */

function Overview({
  habits,
  checks,
  byDate,
  from,
  to,
  today,
  onSelect,
}: {
  habits: HabitRow[];
  checks: HabitCheckRow[];
  byDate: Map<string, EntryWithTags[]>;
  from: string;
  to: string;
  today: string;
  onSelect: (id: string) => void;
}) {
  const rateFrom = addDaysKey(today, -(RATE_DAYS - 1));
  const rows = habits.map((h) => ({ name: h.name, ...habitRate(h, checks, rateFrom, today), onSelect: () => onSelect(h.id) }));
  // 한 날과 안 한 날 차이가 큰 활동부터
  const moods = habits
    .map((h) => ({ habit: h, mood: habitMood(h, doneDates(checks, h.id), byDate, from, to) }))
    .filter((x) => x.mood.enough)
    .map((x) => ({ ...x, size: Math.max(Math.abs(moodDiff(x.mood, "energy") ?? 0), Math.abs(moodDiff(x.mood, "stress") ?? 0)) }))
    .sort((a, b) => b.size - a.size);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="체크율" description={`최근 ${RATE_DAYS}일 · 누르면 그 활동만 봐요`} action={<CalendarRange className="mt-1 size-4 text-muted" />} />
        <CardBody className="pt-4">
          {rows.length === 0 ? (
            <p className="text-caption text-muted">지금 이어 가는 활동이 없어요.</p>
          ) : (
            <MeterList rows={rows} className="lg:grid lg:grid-cols-2 lg:gap-x-10 lg:gap-y-3 lg:space-y-0" />
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="한 날과 안 한 날"
          description={`최근 ${WEEKS}주 · 그날 기록의 에너지와 스트레스`}
          action={<Scale className="mt-1 size-4 text-muted" />}
        />
        <CardBody className="pt-4">
          {moods.length === 0 ? (
            <p className="text-caption leading-relaxed text-muted">
              한 날과 안 한 날에 각각 {MOOD_MIN_DAYS}일 이상 기록이 있으면, 그날들의 에너지와 스트레스를 비교해 보여 드려요.
            </p>
          ) : (
            <ul className="grid gap-x-10 gap-y-3 lg:grid-cols-2">
              {moods.map(({ habit: h, mood }) => (
                <li key={h.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(h.id)}
                    className="-mx-2 block w-[calc(100%+1rem)] rounded-md px-2 py-1 text-left transition-colors hover:bg-surface-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                      <p className="min-w-0 truncate text-body font-medium">
                        {h.emoji && <span aria-hidden>{h.emoji} </span>}
                        {h.name}
                      </p>
                      <div className="flex shrink-0 gap-1.5">
                        <DiffChip label="에너지" diff={moodDiff(mood, "energy")} goodWhen="up" />
                        <DiffChip label="스트레스" diff={moodDiff(mood, "stress")} goodWhen="down" />
                      </div>
                    </div>
                    <p className="mt-0.5 text-micro text-subtle">
                      한 날 {mood.did.days}일 · 안 한 날 {mood.skipped.days}일
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-micro text-subtle">함께 나타난 경향이에요. 활동이 그 기분의 원인이라고 단정하지는 않아요.</p>
        </CardBody>
      </Card>
    </div>
  );
}

/** 한 날 - 안 한 날. 좋은 쪽이면 초록, 아니면 노랑, 차이가 작으면 회색 */
function DiffChip({ label, diff, goodWhen }: { label: string; diff: number | null; goodWhen: "up" | "down" }) {
  if (diff == null) return null;
  const small = Math.abs(diff) < MOOD_MIN_DIFF;
  const good = goodWhen === "up" ? diff > 0 : diff < 0;
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-micro font-medium tabular",
        small ? "bg-surface-2 text-muted" : good ? "bg-success-soft text-success" : "bg-warning-soft text-warning",
      )}
    >
      {label} {small ? "비슷" : `${diff > 0 ? "+" : ""}${diff}`}
    </span>
  );
}

/* ───────── 활동 하나: 달력 · 숫자 · 한 날과 안 한 날 ───────── */

function HabitDetail({
  habit: h,
  checks,
  notes,
  mood,
  today,
}: {
  habit: HabitRow;
  checks: HabitCheckRow[];
  notes: Note[];
  mood: HabitMood;
  today: string;
}) {
  const done = doneDates(checks, h.id);
  const missed = missedDates(checks, h.id);
  const noteOn = new Map(notes.map((n) => [n.entry_date, n.note]));
  const rate = habitRate(h, checks, addDaysKey(today, -(RATE_DAYS - 1)), today);
  // 최근 8주, 그 안에 시작했으면 시작한 주부터
  const recentStart = addDaysKey(weekStartKey(today), -7 * (WEEKS - 1));
  const begun = h.started_at > recentStart;
  const calStart = begun ? weekStartKey(h.started_at) : recentStart;
  const inCal = (d: string) => d >= calStart && d <= today;
  const doneN = [...done].filter(inCal).length;
  const missedN = [...missed].filter(inCal).length;

  return (
    <Card>
      <CardHeader
        title={
          <span>
            {h.emoji && <span aria-hidden>{h.emoji} </span>}
            {h.name}
          </span>
        }
        description={`${scheduleLabel(h)} · ${formatDateKo(h.started_at, "yyyy년 M월 d일")}부터${h.active ? "" : " · 쉬는 중"}`}
      />
      <CardBody className="space-y-6 pt-4">
        <dl className="grid grid-cols-3 gap-3">
          <Stat label={`최근 ${RATE_DAYS}일`} value={rate.figure} hint={rate.hint.split(" · ").pop()} />
          <Stat label={begun ? "시작한 뒤 한 날" : `${WEEKS}주 동안 한 날`} value={`${doneN}일`} hint={missedN ? `못 한 날 ${missedN}일` : undefined} />
          <Stat label="남긴 메모" value={`${notes.length}개`} hint={notes[0] ? `마지막 ${formatDateKo(notes[0].entry_date, "M/d")}` : undefined} />
        </dl>

        <HabitCalendar habit={h} done={done} missed={missed} notes={noteOn} start={calStart} today={today} />

        <div>
          <p className="flex items-center gap-1.5 text-caption font-semibold">
            <Scale className="size-3.5 text-muted" />한 날과 안 한 날
            <span className="font-normal text-subtle">· 최근 {WEEKS}주 기록</span>
          </p>
          {mood.enough ? (
            <>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <MoodBox title="한 날" side={mood.did} tone="accent" />
                <MoodBox title="안 한 날" side={mood.skipped} tone="muted" />
              </div>
              <p className="mt-2.5 text-micro text-subtle">
                {moodSentence(mood)} 함께 나타난 경향이지, 원인이라고 단정하지는 않아요.
              </p>
            </>
          ) : (
            <p className="mt-2 text-caption leading-relaxed text-muted">
              한 날 {mood.did.days}일 · 안 한 날 {mood.skipped.days}일에 기록이 있어요. 각각 {MOOD_MIN_DAYS}일 이상이면 그날들의 기분을 비교해 드려요.
            </p>
          )}
        </div>
      </CardBody>
    </Card>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg bg-surface-2/60 px-3 py-2.5">
      <dt className="text-micro text-subtle">{label}</dt>
      <dd className="mt-0.5 text-heading font-semibold tabular">{value}</dd>
      {hint && <dd className="text-micro text-muted">{hint}</dd>}
    </div>
  );
}

/** "한 날 에너지가 0.4 높고 스트레스가 0.6 낮았어요." (차이가 작으면 "비슷했어요") */
function moodSentence(m: HabitMood) {
  const e = moodDiff(m, "energy");
  const s = moodDiff(m, "stress");
  const part = (name: string, d: number | null) =>
    d == null || Math.abs(d) < MOOD_MIN_DIFF ? null : `${name} ${Math.abs(d)} ${d > 0 ? "높" : "낮"}`;
  const parts = [part("에너지가", e), part("스트레스가", s)].filter(Boolean) as string[];
  if (!parts.length) return "한 날과 안 한 날의 에너지·스트레스가 비슷했어요.";
  return `한 날 ${parts.join("고 ")}았어요.`;
}

function MoodBox({ title, side, tone }: { title: string; side: MoodSide; tone: "accent" | "muted" }) {
  return (
    <div className={cn("rounded-lg border px-3.5 py-3", tone === "accent" ? "border-accent/30 bg-accent-soft/30" : "border-border")}>
      <p className="text-micro font-semibold text-muted">
        {title} <span className="font-normal tabular">{side.days}일</span>
      </p>
      <dl className="mt-1.5 grid grid-cols-2 gap-x-2 text-caption">
        <dt className="text-subtle">에너지</dt>
        <dd className="text-right font-medium tabular">{side.energy ?? "-"}</dd>
        <dt className="text-subtle">스트레스</dt>
        <dd className="text-right font-medium tabular">{side.stress ?? "-"}</dd>
      </dl>
      {side.emotions.length > 0 && (
        <p className="mt-1.5 truncate text-micro text-muted">주로 {side.emotions.map(([k]) => k).join(" · ")}</p>
      )}
    </div>
  );
}

const DOW = ["월", "화", "수", "목", "금", "토", "일"];

/** 최근 8주 달력: 한 날 · 못 한 날 · 안 한 날 · 쉬는 날, 메모가 있는 날은 점 */
function HabitCalendar({
  habit: h,
  done,
  missed,
  notes,
  start,
  today,
}: {
  habit: HabitRow;
  done: Set<string>;
  missed: Set<string>;
  notes: Map<string, string>;
  start: string;
  today: string;
}) {
  const count = isCountHabit(h);
  const n = Math.round((Date.parse(weekStartKey(today)) - Date.parse(start)) / (7 * 864e5)) + 1;
  const weeks = Array.from({ length: n }, (_, w) => Array.from({ length: 7 }, (_, i) => addDaysKey(start, w * 7 + i)));

  const state = (d: string) => {
    if (d > today || d < h.started_at) return "none" as const;
    if (done.has(d)) return "done" as const;
    if (missed.has(d)) return "missed" as const;
    if (!count && !isHabitDay(h, d)) return "rest" as const;
    return d === today ? ("today" as const) : ("skipped" as const);
  };
  const label = { none: "", done: "했어요", missed: "못 했어요", rest: "쉬는 날", skipped: count ? "안 함" : "안 한 날", today: "오늘 (아직 체크 전)" };

  return (
    <div>
      <div className="grid max-w-[22rem] grid-cols-[2.25rem_repeat(7,minmax(0,1fr))] gap-1">
        <span />
        {DOW.map((d) => (
          <span key={d} className="text-center text-micro text-subtle">
            {d}
          </span>
        ))}
        {weeks.map((days) => (
          <React.Fragment key={days[0]}>
            <span className="self-center text-micro text-subtle tabular">{formatDateKo(days[0], "M/d")}</span>
            {days.map((d) => {
              const s = state(d);
              const note = notes.get(d);
              return (
                <span
                  key={d}
                  title={s === "none" ? undefined : `${formatDateKo(d)} · ${label[s]}${note ? ` · “${note}”` : ""}`}
                  className={cn(
                    "relative flex aspect-square items-center justify-center rounded-[5px]",
                    s === "done" && "bg-accent",
                    s === "missed" && "bg-warning/80",
                    s === "skipped" && "bg-surface-3",
                    s === "rest" && "border border-dashed border-border",
                    s === "today" && "bg-surface-3 ring-1 ring-accent",
                  )}
                >
                  {note && (
                    <span
                      aria-hidden
                      className={cn("size-1.5 rounded-full", s === "done" || s === "missed" ? "bg-background/80" : "bg-foreground/50")}
                    />
                  )}
                </span>
              );
            })}
          </React.Fragment>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-3.5 gap-y-1 text-micro text-muted">
        <Legend className="bg-accent">한 날</Legend>
        <Legend className="bg-warning/80">못 한 날</Legend>
        <Legend className="bg-surface-3">안 한 날</Legend>
        {!count && <Legend className="border border-dashed border-border">쉬는 날</Legend>}
        <span className="inline-flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-foreground/50" />
          메모
        </span>
      </div>
    </div>
  );
}

function Legend({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("size-2.5 rounded-[3px]", className)} />
      {children}
    </span>
  );
}

/* ───────── 돌아보기 (AI) ───────── */

function NoteInsightCard({
  scope,
  title,
  count,
  habits,
}: {
  scope: string;
  title: string;
  /** 화면에 있는 그 범위 메모 수 */
  count: number;
  habits: Map<string, HabitRow>;
}) {
  const query = useHabitNoteInsight(scope);
  const generate = useGenerateHabitNoteInsight();
  const data = query.data;
  const writing = generate.isPending;
  const write = () => generate.mutate(scope);

  if (query.isError || data?.status === "no_ai") return null;

  const head = (
    <CardHeader
      title="메모가 말해 주는 것"
      description={`${title} · 무엇을 얻고 있는지, 잘 될 때와 힘들 때`}
      action={<Sparkles className="mt-1 size-4 text-accent" />}
    />
  );

  if (query.isPending || writing) {
    return (
      <Card>
        {head}
        <CardBody className="space-y-2.5 pt-4">
          {writing && <p className="text-caption text-muted">메모 {count}개를 읽고 정리하는 중이에요…</p>}
          <Skeleton className="h-4 w-11/12" />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-4 w-2/3" />
        </CardBody>
      </Card>
    );
  }
  if (!data) return null;

  if (data.status === "few" || data.status === "none") {
    const min = data.status === "few" ? data.min : noteInsightMin(scope);
    const enough = data.status === "none";
    return (
      <Card>
        {head}
        <CardBody className="pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-dashed border-border px-3.5 py-3">
            <p className="text-caption leading-relaxed text-muted">
              {generate.isError
                ? `정리하지 못했어요. ${generate.error.message}`
                : enough
                  ? `메모 ${data.count}개가 모였어요. 이 활동에서 무엇을 얻고 있는지 정리해 볼까요?`
                  : `메모가 ${min}개 모이면 정리해 드려요. 지금 ${data.count}개예요.`}
            </p>
            {enough && (
              <Button variant="accent" size="sm" onClick={write}>
                <Sparkles className="size-3.5" /> {generate.isError ? "다시 시도" : "돌아보기"}
              </Button>
            )}
          </div>
        </CardBody>
      </Card>
    );
  }

  const { insight, stale, fresh } = data;
  const c = insight.content_json;
  return (
    <Card>
      {head}
      <CardBody className="space-y-5 pt-4">
        <p className="text-body leading-relaxed text-foreground">{c.headline}</p>

        {c.gains.length > 0 && (
          <div>
            <p className="text-micro font-semibold text-subtle">얻고 있는 것</p>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {c.gains.map((g, i) => (
                <li key={i} className="rounded-md bg-accent-soft px-2.5 py-1.5 text-caption leading-snug text-foreground">
                  {g}
                </li>
              ))}
            </ul>
          </div>
        )}

        {c.patterns.length > 0 && (
          <div>
            <p className="text-micro font-semibold text-subtle">자주 보이는 흐름</p>
            <ul className="mt-2 space-y-3">
              {c.patterns.map((p, i) => (
                <li key={i} className="text-caption leading-relaxed">
                  <p className="text-foreground">{p.text}</p>
                  {p.evidence.map((ev, k) => (
                    <Quote key={k} ev={ev} habit={habits.get(ev.habit_id)} showHabit={scope === "all"} />
                  ))}
                </li>
              ))}
            </ul>
          </div>
        )}

        {c.shift && (
          <div>
            <p className="text-micro font-semibold text-subtle">달라진 점</p>
            <p className="mt-1.5 text-caption leading-relaxed text-foreground">{c.shift}</p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <p className="text-micro text-subtle">
            메모 {insight.note_count}개를 읽고 {formatDateKo(insight.created_at, "M월 d일")}에 정리했어요
            {stale && (fresh > 0 ? ` · 그 뒤로 남기거나 고친 메모 ${fresh}개` : " · 그 뒤로 메모가 바뀌었어요")}
          </p>
          <Button variant={stale ? "soft" : "ghost"} size="sm" className="h-7 px-2.5" onClick={write}>
            <RefreshCw className="size-3.5" /> 다시 정리
          </Button>
        </div>
        {generate.isError && <p className="text-micro text-danger">정리하지 못했어요. {generate.error.message}</p>}
      </CardBody>
    </Card>
  );
}

function Quote({ ev, habit, showHabit }: { ev: NoteEvidence; habit?: HabitRow; showHabit: boolean }) {
  return (
    <p className="mt-1.5 flex min-w-0 gap-2 text-muted">
      <span aria-hidden className="mt-[3px] h-3 w-0.5 shrink-0 rounded-full bg-border-strong" />
      <span className="min-w-0">
        <span className="text-subtle tabular">
          {formatDateKo(ev.date, "M/d")}
          {showHabit && habit && ` · ${habit.emoji ? `${habit.emoji} ` : ""}${habit.name}`}
        </span>{" "}
        “{ev.note}”
      </span>
    </p>
  );
}

/* ───────── 메모 목록 ───────── */

/** 달 → 날짜로 묶어 최근부터 */
function NoteTimeline({
  notes,
  habits,
  showHabit,
  today,
}: {
  notes: Note[];
  habits: Map<string, HabitRow>;
  showHabit: boolean;
  today: string;
}) {
  const months = React.useMemo(() => {
    const out: { key: string; days: { date: string; notes: Note[] }[]; count: number }[] = [];
    for (const n of notes) {
      const key = n.entry_date.slice(0, 7);
      let m = out[out.length - 1];
      if (!m || m.key !== key) out.push((m = { key, days: [], count: 0 }));
      let d = m.days[m.days.length - 1];
      if (!d || d.date !== n.entry_date) m.days.push((d = { date: n.entry_date, notes: [] }));
      d.notes.push(n);
      m.count++;
    }
    return out;
  }, [notes]);

  return (
    <div className="space-y-8">
      {months.map((m) => (
        <section key={m.key} className="space-y-3">
          <h2 className="flex items-baseline gap-2 border-b border-border pb-2">
            <span className="text-heading font-semibold">
              {m.key.slice(0, 4) === today.slice(0, 4) ? `${Number(m.key.slice(5))}월` : `${m.key.slice(0, 4)}년 ${Number(m.key.slice(5))}월`}
            </span>
            <span className="text-caption text-subtle tabular">메모 {m.count}개</span>
          </h2>
          <ol className="space-y-4">
            {m.days.map((d) => (
              <li key={d.date} className="grid grid-cols-[2.75rem_1fr] gap-3">
                <div className={cn("pt-2 text-center", d.date === today && "text-accent")}>
                  <p className="text-title font-semibold leading-none tabular">{Number(d.date.slice(8))}</p>
                  <p className="mt-1 text-micro text-subtle">{d.date === today ? "오늘" : formatDateKo(d.date, "EEE")}</p>
                </div>
                <ul className="min-w-0 space-y-2">
                  {d.notes.map((n) => (
                    <NoteCard key={n.id} note={n} habit={habits.get(n.habit_id)} showHabit={showHabit} />
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

function NoteCard({ note: n, habit, showHabit }: { note: Note; habit?: HabitRow; showHabit: boolean }) {
  const toast = useToast();
  const save = useSaveHabitNote();
  const [editing, setEditing] = React.useState(false);
  const name = habit?.name ?? "활동";

  function submit(text: string) {
    setEditing(false);
    save.mutate(
      { habit_id: n.habit_id, entry_date: n.entry_date, note: text, missed: n.missed },
      {
        onSuccess: () => !text && toast.push({ tone: "success", title: "메모를 지웠어요", description: "체크는 그대로 남아 있어요." }),
        onError: (e) => toast.push({ tone: "error", title: "메모를 저장하지 못했습니다", description: e.message }),
      },
    );
  }

  if (editing) {
    return (
      <li>
        <NoteComposer name={name} initial={n.note} missed={n.missed} onSubmit={submit} onClose={() => setEditing(false)} />
      </li>
    );
  }

  return (
    <li
      className={cn(
        "group relative rounded-lg border bg-surface px-4 py-3 transition-colors",
        n.missed ? "border-warning/30 hover:border-warning/60" : "border-border hover:border-border-strong",
      )}
    >
      {(showHabit || n.missed) && (
        <p className="mb-1 flex min-w-0 items-center gap-1.5 pr-8 text-caption text-muted">
          {showHabit && (
            <>
              {habit?.emoji && <span aria-hidden>{habit.emoji}</span>}
              <span className="truncate">{name}</span>
            </>
          )}
          {n.missed && (
            <span className="shrink-0 rounded-full bg-warning-soft px-1.5 py-px text-micro font-medium text-warning">
              못 한 날
            </span>
          )}
        </p>
      )}
      <p className={cn("whitespace-pre-wrap break-words text-body leading-relaxed", !showHabit && !n.missed && "pr-8")}>{n.note}</p>
      <button
        type="button"
        onClick={() => setEditing(true)}
        aria-label={`${name} ${formatDateKo(n.entry_date, "M월 d일")} 메모 고치기`}
        className="absolute right-2 top-2 flex size-8 items-center justify-center rounded-md text-subtle opacity-0 transition-opacity hover:bg-surface-2 hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-60"
      >
        <Pencil className="size-3.5" />
      </button>
    </li>
  );
}

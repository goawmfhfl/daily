"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { MessageSquareQuote, Pencil, RefreshCw, Search, Sparkles } from "lucide-react";
import type { HabitCheckRow, HabitRow, NoteEvidence } from "@/lib/types";
import { isVisibleNote, noteInsightMin } from "@/lib/habit-note";
import { scheduleLabel } from "@/lib/habit-goal";
import { useGenerateHabitNoteInsight, useHabitNoteInsight, useHabitNotes, useHabits, useSaveHabitNote, useToday } from "@/lib/query/hooks";
import { cn, formatDateKo } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Button, ButtonLink } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { PageSkeleton, QueryError } from "@/components/ui/query-state";
import { useToast } from "@/components/ui/toast";
import { NoteComposer } from "@/components/write/check-note";

type Note = HabitCheckRow & { note: string };

/**
 * 활동 메모: 지속활동을 체크하고 남긴 한 줄을 모아 본다.
 * 위에서 활동을 고르고(전체 · 활동 하나), 그 메모로 "무엇을 얻고 있는지" 돌아보기(AI)를 쓴 뒤, 아래에 달·날짜별로 메모를 늘어놓는다.
 */
export function NotesView() {
  const habits = useHabits();
  const notes = useHabitNotes();
  const today = useToday();

  const queries = [habits, notes];
  const failed = queries.find((q) => q.isError);
  if (failed) return <QueryError error={failed.error} onRetry={() => queries.forEach((q) => q.isError && q.refetch())} />;
  if (!habits.data || !notes.data || !today) return <PageSkeleton />;

  return <Notes habits={habits.data} notes={notes.data.filter(isVisibleNote)} today={today} />;
}

function Notes({ habits, notes, today }: { habits: HabitRow[]; notes: Note[]; today: string }) {
  const router = useRouter();
  const sp = useSearchParams();
  const [q, setQ] = React.useState("");

  const byId = React.useMemo(() => new Map(habits.map((h) => [h.id, h])), [habits]);
  // 메모가 있는 활동만, 메모 많은 순 (같으면 활동 순서)
  const scopes = React.useMemo(() => {
    const count = new Map<string, number>();
    for (const n of notes) count.set(n.habit_id, (count.get(n.habit_id) ?? 0) + 1);
    return habits
      .filter((h) => count.has(h.id))
      .map((h) => ({ habit: h, count: count.get(h.id)! }))
      .sort((a, b) => b.count - a.count || a.habit.sort_order - b.habit.sort_order);
  }, [habits, notes]);

  const raw = sp.get("habit");
  const scope = raw && scopes.some((s) => s.habit.id === raw) ? raw : "all";
  const scopeHabit = scope === "all" ? null : byId.get(scope) ?? null;
  const setScope = (next: string) => {
    setQ("");
    router.replace(next === "all" ? "/notes" : `/notes?habit=${next}`, { scroll: false });
  };

  const inScope = React.useMemo(() => (scope === "all" ? notes : notes.filter((n) => n.habit_id === scope)), [notes, scope]);
  const shown = React.useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return inScope;
    return inScope.filter((n) => n.note.toLowerCase().includes(needle) || byId.get(n.habit_id)?.name.toLowerCase().includes(needle));
  }, [inScope, q, byId]);

  if (notes.length === 0) {
    return (
      <div className="space-y-8">
        <Header />
        <EmptyState
          icon={<MessageSquareQuote className="size-5" />}
          title="아직 남긴 메모가 없어요"
          description="쓰기 화면에서 지속활동을 체크하면 그 아래에 한 줄을 남길 수 있어요. 남긴 메모는 여기 모여요."
          action={<ButtonLink href="/" variant="primary">쓰기로 가기</ButtonLink>}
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

      <ScopeChips scopes={scopes} total={notes.length} value={scope} onChange={setScope} />

      <NoteInsightCard
        key={scope}
        scope={scope}
        title={scopeHabit ? scopeHabit.name : "모든 활동"}
        count={inScope.length}
        habits={byId}
      />

      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-caption text-muted">
            메모 <span className="font-semibold text-foreground tabular">{inScope.length}</span>개
            {" · "}이번 달 <span className="tabular">{thisMonth}</span>개
            {first && <> · {formatDateKo(first, "yyyy년 M월 d일")}부터</>}
            {scopeHabit && <> · {scheduleLabel(scopeHabit)}</>}
          </p>
          <div className="relative sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="메모에서 찾기" className="h-9 pl-9" />
          </div>
        </div>

        {shown.length === 0 ? (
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
      title="활동 메모"
      description="지속활동을 체크하고 남긴 한 줄을 모아 보고, 그 활동에서 무엇을 얻고 있는지 돌아봐요."
    />
  );
}

/* ───────── 활동 고르기 ───────── */

function ScopeChips({
  scopes,
  total,
  value,
  onChange,
}: {
  scopes: { habit: HabitRow; count: number }[];
  total: number;
  value: string;
  onChange: (scope: string) => void;
}) {
  return (
    <div role="radiogroup" aria-label="활동 고르기" className="flex flex-wrap gap-1.5">
      <Chip on={value === "all"} onClick={() => onChange("all")} label="전체" count={total} />
      {scopes.map(({ habit: h, count }) => (
        <Chip
          key={h.id}
          on={value === h.id}
          onClick={() => onChange(h.id)}
          label={h.name}
          emoji={h.emoji}
          count={count}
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
      <span className={cn("tabular", on ? "opacity-70" : "text-subtle")}>{count}</span>
    </button>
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

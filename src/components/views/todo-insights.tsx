"use client";

import * as React from "react";
import { CalendarDays, Hourglass, Lightbulb, ListTodo, RefreshCw, Scale, Sparkles } from "lucide-react";
import type { EntryWithTags } from "@/lib/types";
import { postponeCount, type TodoRow } from "@/lib/todo";
import {
  MIN_DAYS,
  MIN_SLOTS,
  TODO_WEEKS,
  TODO_WINDOW_DAYS,
  WEEKDAY_ORDER,
  percent,
  ratio,
  stuckTodos,
  todoFindings,
  todoStats,
  type TodoStats,
} from "@/lib/todo-stats";
import { MOOD_MIN_DAYS, MOOD_MIN_DIFF, entriesByDate, moodSide } from "@/lib/habit-stats";
import { useEntries, useToday } from "@/lib/query/hooks";
import { useGenerateTodoInsight, useTodoInsight, useTodos } from "@/lib/query/todos";
import { addDaysKey, cn, formatDateKo } from "@/lib/utils";
import { MeterList } from "@/components/charts/meter-list";
import { MoodBox, Stat } from "@/components/charts/mood-box";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageSkeleton, QueryError } from "@/components/ui/query-state";
import { Skeleton } from "@/components/ui/skeleton";

/** 날짜별 막대는 최근 4주 */
const CHART_DAYS = 28;
/** 하기로 한 일의 이만큼 끝내면 "잘 끝낸 날" */
const GOOD_DAY = 0.8;

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];

/** 지속 활동 > 할 일: 최근 8주 할 일에서 보이는 것 (docs/todo.md) */
export function TodoInsights() {
  const today = useToday();
  const todos = useTodos();
  const entries = useEntries();
  const queries = [todos, entries];
  const failed = queries.find((q) => q.isError && !q.data);
  if (failed) return <QueryError error={failed.error} onRetry={() => queries.forEach((q) => q.isError && q.refetch())} />;
  if (!today || !todos.data || !entries.data) return <PageSkeleton />;
  return <Insights todos={todos.data} entries={entries.data} today={today} />;
}

function Insights({ todos, entries, today }: { todos: TodoRow[]; entries: EntryWithTags[]; today: string }) {
  const stats = React.useMemo(() => todoStats(todos, addDaysKey(today, -(TODO_WINDOW_DAYS - 1)), today), [todos, today]);
  const findings = React.useMemo(() => todoFindings(stats), [stats]);
  const stuck = React.useMemo(() => stuckTodos(todos), [todos]);

  if (!todos.length) {
    return (
      <EmptyState
        icon={<ListTodo className="size-5" />}
        title="아직 할 일이 없어요"
        description="쓰기 화면의 ‘오늘 할 일’에 적고 끝내거나 미루면, 하루에 몇 개가 알맞은지 · 무엇을 자꾸 미루는지가 여기에 보여요."
        action={<ButtonLink href="/" variant="primary">오늘 할 일 적기</ButtonLink>}
      />
    );
  }

  const loads = stats.loads.filter((l) => l.days >= MIN_DAYS);
  const weekdays = WEEKDAY_ORDER.map((d) => stats.weekdays[d]).filter((d) => d.total);
  const showWeekdays = weekdays.filter((d) => d.days >= MIN_DAYS).length >= 2;
  const categories = stats.categories.filter((c) => c.total);
  const activeDays = stats.days.filter((d) => d.date < today && d.done + d.missed > 0).length;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="한눈에" description={`최근 ${TODO_WEEKS}주`} action={<ListTodo className="mt-1 size-4 text-muted" />} />
        <CardBody className="space-y-4 pt-4">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat
              label="그날 끝낸 비율"
              value={stats.kept.total ? `${percent(stats.kept)}%` : "-"}
              hint={stats.kept.total ? `${stats.kept.total}번 중 ${stats.kept.done}번` : "끝내면 보여요"}
            />
            <Stat label="끝낸 일" value={`${stats.completed}개`} hint={stats.completed ? `처음 정한 날까지 ${stats.onFirstDay}개` : undefined} />
            <Stat label="미룬 횟수" value={`${stats.postponed}번`} hint={stats.dropped ? `안 하기로 한 일 ${stats.dropped}개` : undefined} />
            <Stat label="하루 평균" value={stats.perDay != null ? `${stats.perDay}개` : "-"} hint={stats.perDay != null ? "할 일이 있던 날" : "내일부터 보여요"} />
          </dl>
          {findings.length > 0 ? (
            <ul className="space-y-1.5">
              {findings.map((f) => (
                <li key={f} className="flex gap-2 text-body leading-relaxed">
                  <Lightbulb aria-hidden className="mt-1 size-3.5 shrink-0 text-accent" />
                  {f}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-caption leading-relaxed text-muted">
              며칠 더 쌓이면 하루에 몇 개가 알맞은지, 어떤 요일과 분야에서 잘 끝내는지 알려 드려요.
            </p>
          )}
        </CardBody>
      </Card>

      <InsightCard today={today} />

      <DayChart days={stats.days.slice(-CHART_DAYS)} today={today} />

      {(loads.length >= 2 || showWeekdays) && (
        <div className={cn("grid gap-6", loads.length >= 2 && showWeekdays && "lg:grid-cols-2")}>
          {loads.length >= 2 && (
            <Card>
              <CardHeader title="하루 몇 개가 알맞을까" description="할 일 개수에 따라 그날 끝낸 비율" />
              <CardBody className="pt-4">
                <MeterList
                  rows={loads.map((l) => ({ name: `하루 ${l.label}`, value: ratio(l), figure: `${percent(l)}%`, hint: `${l.days}일` }))}
                />
              </CardBody>
            </Card>
          )}
          {showWeekdays && (
            <Card>
              <CardHeader title="요일별" description="그날 끝낸 비율" />
              <CardBody className="pt-4">
                <MeterList
                  rows={weekdays.map((d) => ({
                    name: `${WEEKDAY[d.day]}요일`,
                    value: ratio(d),
                    figure: `${percent(d)}%`,
                    hint: `${d.total}번 중 ${d.done}번`,
                  }))}
                />
              </CardBody>
            </Card>
          )}
        </div>
      )}

      {categories.length > 0 && (
        <Card>
          <CardHeader title="분야별" description="그날 끝낸 비율 · 분야는 AI가 붙이고, 할 일을 눌러 고칠 수 있어요" />
          <CardBody className="pt-4">
            <MeterList
              className="lg:grid lg:grid-cols-2 lg:gap-x-10 lg:gap-y-3 lg:space-y-0"
              rows={categories.map((c) => ({
                name: c.name,
                value: ratio(c),
                figure: `${c.done}/${c.total}번`,
                hint: c.postponed ? `${c.postponed}번 미룸` : c.total < MIN_SLOTS ? "아직 적어요" : undefined,
              }))}
            />
          </CardBody>
        </Card>
      )}

      {(stuck.length > 0 || stats.reasons.length > 0) && <Postponed stuck={stuck} stats={stats} />}

      <DayMood stats={stats} entries={entries} today={today} activeDays={activeDays} />
    </div>
  );
}

/* ───────── 날짜별 ───────── */

/** 하루 막대 하나: 끝낸 일(아래) + 못 끝낸 일(위). 누르거나 올리면 그날 숫자 */
function DayChart({ days, today }: { days: TodoStats["days"]; today: string }) {
  const [picked, setPicked] = React.useState<string | null>(null);
  const max = Math.max(4, ...days.map((d) => d.done + d.missed));
  const at = days.find((d) => d.date === picked);
  const text = (d: TodoStats["days"][number]) =>
    d.done + d.missed ? `끝냄 ${d.done} · 못 끝냄 ${d.missed}` : "할 일 없음";

  return (
    <Card>
      <CardHeader
        title="날짜별"
        description={at ? `${formatDateKo(at.date)} · ${text(at)}` : "최근 4주 · 막대를 누르면 그날을 봐요"}
        action={<CalendarDays className="mt-1 size-4 text-muted" />}
      />
      <CardBody className="pt-4">
        <div className="flex h-28 items-stretch gap-0.5 border-b border-border" onMouseLeave={() => setPicked(null)}>
          {days.map((d) => (
            <button
              key={d.date}
              type="button"
              onMouseEnter={() => setPicked(d.date)}
              onFocus={() => setPicked(d.date)}
              onClick={() => setPicked(d.date)}
              aria-label={`${formatDateKo(d.date)} ${text(d)}`}
              className={cn(
                "flex min-w-0 flex-1 flex-col items-center justify-end gap-0.5 rounded-t-sm focus-visible:outline-none",
                picked === d.date && "bg-surface-2",
              )}
            >
              {d.missed > 0 && (
                <span className="w-full max-w-4 rounded-t-[4px] bg-border-strong" style={{ height: `${(d.missed / max) * 100}%` }} />
              )}
              {d.done > 0 && (
                <span
                  className={cn("w-full max-w-4 bg-accent", d.missed === 0 && "rounded-t-[4px]")}
                  style={{ height: `${(d.done / max) * 100}%` }}
                />
              )}
            </button>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-micro text-subtle tabular">
          <span>{formatDateKo(days[0].date, "M/d")}</span>
          <span>{formatDateKo(days[Math.floor(days.length / 2)].date, "M/d")}</span>
          <span>{days[days.length - 1].date === today ? "오늘" : formatDateKo(days[days.length - 1].date, "M/d")}</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-3.5 gap-y-1 text-micro text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px] bg-accent" /> 그날 끝냄
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px] bg-border-strong" /> 미루거나 못 끝냄
          </span>
        </div>
      </CardBody>
    </Card>
  );
}

/* ───────── 미룬 일 ───────── */

function Postponed({ stuck, stats }: { stuck: TodoRow[]; stats: TodoStats }) {
  const picked = stats.reasons.reduce((n, r) => n + r.count, 0);
  return (
    <Card>
      <CardHeader title="자꾸 미루는 일" description="두 번 이상 미루고 아직 남은 일과 미룬 이유" action={<Hourglass className="mt-1 size-4 text-muted" />} />
      <CardBody className="space-y-5 pt-4">
        {stuck.length > 0 ? (
          <ul className="space-y-2">
            {stuck.slice(0, 8).map((t) => {
              const reasons = [...new Set(t.moves.flatMap((m) => (m.reason ? [m.reason] : [])))];
              return (
                <li key={t.id} className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words text-body font-medium leading-snug">{t.title}</p>
                    <p className="mt-0.5 text-micro text-subtle">
                      {[`${formatDateKo(t.origin_date, "M/d")}에 처음 적음`, t.category, ...reasons].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-warning-soft px-2 py-0.5 text-micro font-medium text-warning tabular">
                    {postponeCount(t)}번
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-caption text-muted">두 번 이상 미룬 일은 없어요.</p>
        )}
        {stats.reasons.length > 0 && (
          <div>
            <p className="mb-2 text-caption font-semibold text-muted">미룬 이유</p>
            <MeterList
              className="lg:grid lg:grid-cols-2 lg:gap-x-10 lg:gap-y-3 lg:space-y-0"
              rows={stats.reasons.map((r) => ({ name: r.name, value: r.count / picked, figure: `${r.count}번`, tone: "warning" as const }))}
            />
          </div>
        )}
      </CardBody>
    </Card>
  );
}

/* ───────── 잘 끝낸 날의 기분 ───────── */

function DayMood({
  stats,
  entries,
  today,
  activeDays,
}: {
  stats: TodoStats;
  entries: EntryWithTags[];
  today: string;
  /** 할 일이 있던 지난 날 수 */
  activeDays: number;
}) {
  const byDate = React.useMemo(() => entriesByDate(entries), [entries]);
  const days = stats.days.filter((d) => d.date < today && d.done + d.missed > 0 && byDate.has(d.date));
  const isGood = (d: TodoStats["days"][number]) => d.done / (d.done + d.missed) >= GOOD_DAY;
  const good = moodSide(days.filter(isGood).map((d) => d.date), byDate);
  const rest = moodSide(days.filter((d) => !isGood(d)).map((d) => d.date), byDate);
  if (!activeDays) return null;

  const enough = good.days >= MOOD_MIN_DAYS && rest.days >= MOOD_MIN_DAYS;
  const part = (name: string, a: number | null, z: number | null) => {
    const d = a == null || z == null ? 0 : Math.round((a - z) * 10) / 10;
    return Math.abs(d) < MOOD_MIN_DIFF ? null : `${name} ${Math.abs(d)} ${d > 0 ? "높" : "낮"}`;
  };
  const parts = [part("에너지가", good.energy, rest.energy), part("스트레스가", good.stress, rest.stress)].filter(Boolean);

  return (
    <Card>
      <CardHeader title="잘 끝낸 날의 기분" description={`할 일을 ${GOOD_DAY * 100}% 이상 끝낸 날과 아닌 날의 기록`} action={<Scale className="mt-1 size-4 text-muted" />} />
      <CardBody className="pt-4">
        {enough ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <MoodBox title="잘 끝낸 날" side={good} tone="accent" />
              <MoodBox title="많이 남은 날" side={rest} tone="muted" />
            </div>
            <p className="mt-2.5 text-micro text-subtle">
              {parts.length ? `잘 끝낸 날 ${parts.join("고 ")}았어요.` : "두 날의 에너지·스트레스가 비슷했어요."} 함께 나타난 경향이지,
              원인이라고 단정하지는 않아요.
            </p>
          </>
        ) : (
          <p className="text-caption leading-relaxed text-muted">
            잘 끝낸 날 {good.days}일 · 많이 남은 날 {rest.days}일에 기록이 있어요. 각각 {MOOD_MIN_DAYS}일 이상이면 그날들의 기분을 비교해 드려요.
          </p>
        )}
      </CardBody>
    </Card>
  );
}

/* ───────── 돌아보기 (AI) ───────── */

function InsightCard({ today }: { today: string }) {
  const query = useTodoInsight(today);
  const generate = useGenerateTodoInsight();
  const data = query.data;
  const write = () => generate.mutate(today);
  if (query.isError || data?.status === "no_ai") return null;

  const head = (
    <CardHeader
      title="할 일이 말해 주는 것"
      description="바로 끝내는 일과 미루는 일은 무엇이 다른지"
      action={<Sparkles className="mt-1 size-4 text-accent" />}
    />
  );

  if (!data || generate.isPending) {
    return (
      <Card>
        {head}
        <CardBody className="space-y-2.5 pt-4">
          {generate.isPending && <p className="text-caption text-muted">할 일을 읽고 정리하는 중이에요…</p>}
          <Skeleton className="h-4 w-11/12" />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-4 w-2/3" />
        </CardBody>
      </Card>
    );
  }

  if (data.status !== "ok") {
    return (
      <Card>
        {head}
        <CardBody className="pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-dashed border-border px-3.5 py-3">
            <p className="text-caption leading-relaxed text-muted">
              {generate.isError
                ? `정리하지 못했어요. ${generate.error.message}`
                : data.status === "few"
                  ? `끝내거나 미룬 일이 ${data.min}개 모이면 정리해 드려요. 지금 ${data.count}개예요.`
                  : `할 일 ${data.count}개가 모였어요. 어떤 일을 잘 끝내고 무엇을 미루는지 정리해 볼까요?`}
            </p>
            {data.status === "none" && (
              <Button variant="accent" size="sm" onClick={write}>
                <Sparkles className="size-3.5" /> {generate.isError ? "다시 시도" : "돌아보기"}
              </Button>
            )}
          </div>
        </CardBody>
      </Card>
    );
  }

  const { insight, stale } = data;
  const c = insight.content_json;
  return (
    <Card>
      {head}
      <CardBody className="space-y-5 pt-4">
        <p className="text-body leading-relaxed">{c.headline}</p>
        {c.patterns.length > 0 && (
          <ul className="space-y-3">
            {c.patterns.map((p, i) => (
              <li key={i} className="text-caption leading-relaxed">
                <p>{p.text}</p>
                {p.todos.length > 0 && <p className="mt-0.5 text-micro text-subtle">{p.todos.map((t) => `“${t}”`).join(" · ")}</p>}
              </li>
            ))}
          </ul>
        )}
        {c.try_next && (
          <div className="rounded-md bg-accent-soft px-3.5 py-3">
            <p className="text-micro font-semibold text-accent">다음 주에 해 볼 것</p>
            <p className="mt-1 text-caption leading-relaxed">{c.try_next}</p>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <p className="text-micro text-subtle">
            할 일 {insight.todo_count}개를 읽고 {formatDateKo(insight.created_at, "M월 d일")}에 정리했어요
            {stale && " · 그 뒤로 할 일이 바뀌었어요"}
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

"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ChevronDown, PenLine } from "lucide-react";
import { useEntries } from "@/lib/query/hooks";
import { CELL_KIND_LABEL, catColor, fmtNum, pct } from "@/lib/dream";
import {
  categoryMoveDates,
  categoryStats,
  cellProgress,
  kstDate,
  monthStartKey,
  numberValue,
  shiftMonth,
  weeklyMoves,
} from "@/lib/dream-progress";
import { addDaysKey, cn, formatDateKo, isHabitDay, truncate, weekStartKey } from "@/lib/utils";
import { countBetween, isCountHabit } from "@/lib/habit-goal";
import { WEEKDAY_LABEL } from "@/lib/constants";
import type { DreamCategoryRow, DreamCellRow } from "@/lib/types";
import { EmptyState } from "@/components/ui/empty-state";
import { Button, ButtonLink } from "@/components/ui/button";
import { PageSkeleton, QueryError } from "@/components/ui/query-state";
import { SectionTitle } from "@/components/ui/page-header";
import { Bar, MovedLabel, Rings, WeekStrip } from "./parts";
import { KIND_ICON } from "./tiles";
import { CellSheet, type CellTarget } from "./cell-sheet";
import { CategorySheet, type CategoryTarget } from "./category-sheet";
import { NoBoard } from "./progress-view";
import { useDreamModel, type DreamModel } from "./model";
import { ArchivedBanner, withBoard } from "./board-link";
import { RestoreCategoryButton } from "./restore";

export function CategoryDetailView({ id }: { id: string }) {
  const boardId = useSearchParams().get("board");
  const { model, error, retry } = useDreamModel(boardId);
  if (error && !model) return <QueryError error={error} onRetry={retry} />;
  if (!model) return <PageSkeleton />;
  if (!model.data.board) return <NoBoard archived={!!boardId} />;
  const cat = model.data.categories.find((c) => c.id === id);
  if (!cat) {
    return (
      <EmptyState
        title="이 카테고리를 찾을 수 없어요"
        description={model.readOnly ? undefined : "보관한 판의 카테고리라면 만다라트의 보관함 → 보관한 판에서 볼 수 있어요."}
        action={
          <ButtonLink href={withBoard(model, "/dream")} size="sm">
            만다라트로
          </ButtonLink>
        }
      />
    );
  }
  return <Detail key={cat.id} model={model} cat={cat} />;
}

function Detail({ model, cat }: { model: DreamModel; cat: DreamCategoryRow }) {
  const [cellTarget, setCellTarget] = React.useState<CellTarget | null>(null);
  const [catTarget, setCatTarget] = React.useState<CategoryTarget | null>(null);
  const [showArchived, setShowArchived] = React.useState(false);
  const ro = model.readOnly;
  const color = catColor(cat);
  // 보관한 카테고리는 보관하기 전날까지로 센다. 같이 보관한 칸이 그 카테고리의 칸
  const archivedOn = cat.archived_at ? kstDate(cat.archived_at) : null;
  const made = kstDate(cat.created_at);
  const asOf = archivedOn ? (addDaysKey(archivedOn, -1) < made ? made : addDaysKey(archivedOn, -1)) : model.today;
  const stats = archivedOn ? categoryStats(cat, model.data.cells, model.ctx, asOf) : (model.stats.get(cat.id) ?? categoryStats(cat, model.data.cells, model.ctx));
  const moveDates = React.useMemo(() => categoryMoveDates(cat.id, model.data.cells, model.ctx), [cat.id, model]);
  const weeks = React.useMemo(() => weeklyMoves(moveDates, archivedOn ?? model.today, 12), [moveDates, archivedOn, model.today]);
  const together = (c: DreamCellRow) => (cat.archived_at ? c.archived_at === cat.archived_at : !c.archived_at);
  const live = model.data.cells.filter((c) => c.category_id === cat.id && together(c)).sort((a, b) => a.position - b.position);
  const archived = model.data.cells
    .filter((c) => c.category_id === cat.id && c.archived_at && !together(c))
    .sort((a, b) => (a.archived_at! < b.archived_at! ? 1 : -1));

  return (
    <div className="space-y-6">
      <ArchivedBanner model={model} />
      <div>
        <Link href={withBoard(model, cat.archived_at ? "/dream" : `/dream?c=${cat.id}`)} className="mb-3 inline-flex items-center gap-1 text-caption text-muted hover:text-foreground">
          <ArrowLeft className="size-3.5" /> 만다라트
        </Link>
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <Rings consistency={stats.consistency} reach={stats.reach} color={color} size={64} />
            <div className="min-w-0">
              <h1 className="text-title font-semibold sm:text-display">
                {cat.emoji} {cat.name}
              </h1>
              {cat.vision && <p className="mt-1 text-body text-muted">{cat.vision}</p>}
              {cat.archived_at && <p className="mt-1 text-caption text-subtle">{formatDateKo(kstDate(cat.archived_at), "yyyy.M.d")}에 보관한 카테고리</p>}
            </div>
          </div>
          {!ro && !cat.archived_at && (
            <Button variant="secondary" size="sm" onClick={() => setCatTarget({ mode: "edit", id: cat.id })}>
              <PenLine className="size-3.5" /> 이름·색 고치기
            </Button>
          )}
          {!ro && cat.archived_at && <RestoreCategoryButton category={cat} />}
        </header>
      </div>

      <section className="surface-card grid gap-4 p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end sm:p-5">
        <Figure label="꾸준함" hint={archivedOn ? "반복 칸 · 보관 전 4주" : "반복 칸 · 최근 4주"} v={stats.consistency} color={color} />
        <Figure label="도달" hint="한 번 · 숫자 칸" v={stats.reach} color={color} />
        <div>
          <p className="mb-1.5 flex items-baseline justify-between gap-3 text-micro text-subtle">
            <span>{archivedOn ? "보관 전 12주 움직인 날" : "최근 12주 움직인 날"}</span>
            <MovedLabel stats={stats} today={asOf} />
          </p>
          <WeekStrip weeks={weeks} color={color} />
        </div>
      </section>

      <ScoreHistory model={model} cat={cat} color={color} />

      <section className="space-y-3">
        <SectionTitle>{cat.archived_at ? "같이 보관한 실천 칸" : "실천 칸"}</SectionTitle>
        {live.length === 0 ? (
          ro || cat.archived_at ? (
            <p className="text-caption text-subtle">칸이 없어요.</p>
          ) : (
            <p className="text-caption text-subtle">
              아직 칸이 없어요.{" "}
              <Link href={`/dream?c=${cat.id}`} className="text-foreground underline-offset-2 hover:underline">
                만다라트에서 채우기
              </Link>
            </p>
          )
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {live.map((cell) => (
              <CellHistory key={cell.id} model={model} cell={cell} color={color} asOf={asOf} onOpen={() => setCellTarget({ mode: "view", cellId: cell.id })} />
            ))}
          </div>
        )}
        {archived.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className="inline-flex items-center gap-1 text-caption text-muted hover:text-foreground"
              aria-expanded={showArchived}
            >
              <ChevronDown className={cn("size-3.5 transition-transform", showArchived && "rotate-180")} />{" "}
              {cat.archived_at ? "그 전에 보관한 칸" : "보관한 칸"} {archived.length}
            </button>
            {showArchived && (
              <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
                {archived.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => setCellTarget({ mode: "view", cellId: c.id })}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-caption hover:bg-surface-2"
                    >
                      <span className="truncate text-muted">{c.title}</span>
                      <span className="shrink-0 text-subtle">
                        {CELL_KIND_LABEL[c.kind]} · {formatDateKo(kstDate(c.archived_at!), "yy.M.d")} 보관
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <MoveDayEntries moveDates={moveDates} today={model.today} />

      <CellSheet model={model} target={cellTarget} onClose={() => setCellTarget(null)} readOnly={!!cat.archived_at} />
      {!ro && <CategorySheet boardId={cat.board_id} categories={model.data.categories} target={catTarget} onClose={() => setCatTarget(null)} />}
    </div>
  );
}

function Figure({ label, hint, v, color }: { label: string; hint: string; v: number | null; color: string }) {
  return (
    <div>
      <p className="flex items-baseline gap-1.5 text-caption">
        <span className="font-medium text-muted">{label}</span>
        <span className="text-micro text-subtle">{hint}</span>
      </p>
      <p className="mt-1 text-title font-semibold tabular">{v === null ? <span className="text-body font-normal text-subtle">칸 없음</span> : pct(v)}</p>
      <Bar value={v} color={color} className="mt-2" />
    </div>
  );
}

/** 월 돌아보기에서 매긴 점수 (최근 12달) */
function ScoreHistory({ model, cat, color }: { model: DreamModel; cat: DreamCategoryRow; color: string }) {
  const current = monthStartKey(model.today);
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(current, i - 11)).filter((m) => m >= monthStartKey(kstDate(cat.created_at)));
  const byMonth = new Map(model.data.reviews.filter((r) => r.period === "month").map((r) => [r.period_start, r]));
  const scored = months.filter((m) => byMonth.get(m)?.scores?.[cat.id] != null);
  if (scored.length === 0) return null;
  const notes = months
    .map((m) => ({ m, note: byMonth.get(m)?.notes?.[cat.id] }))
    .filter((x): x is { m: string; note: string } => !!x.note)
    .reverse()
    .slice(0, 4);
  return (
    <section className="space-y-3">
      <SectionTitle>내 점수</SectionTitle>
      <div className="surface-card p-4">
        <div className="flex h-28 items-end gap-1.5" role="img" aria-label={`달마다 매긴 점수: ${scored.map((m) => `${Number(m.slice(5, 7))}월 ${byMonth.get(m)!.scores[cat.id]}`).join(", ")}`}>
          {months.map((m) => {
            const s = byMonth.get(m)?.scores?.[cat.id];
            return (
              <div key={m} className="flex h-full min-w-0 max-w-12 flex-1 flex-col items-center justify-end gap-1" title={s != null ? `${Number(m.slice(5, 7))}월 · ${s}점` : undefined}>
                {s != null && <span className="text-micro tabular text-muted">{s}</span>}
                <div
                  className="w-full max-w-6 rounded-t-[4px]"
                  style={{ height: s != null ? `${s * 8}%` : 2, background: s != null ? color : "var(--surface-3)" }}
                />
                <span className="text-[10px] text-subtle">{Number(m.slice(5, 7))}월</span>
              </div>
            );
          })}
        </div>
        {notes.length > 0 && (
          <ul className="mt-4 space-y-1 border-t border-border pt-3">
            {notes.map((n) => (
              <li key={n.m} className="flex gap-2 text-caption">
                <span className="w-9 shrink-0 text-subtle">{Number(n.m.slice(5, 7))}월</span>
                <span className="text-muted">{n.note}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** 칸 하나의 흐름: 반복 = 12주 잔디, 숫자 = 선, 한 번 = 끝낸 날, 방향 = 메모 */
function CellHistory({
  model,
  cell,
  color,
  asOf,
  onOpen,
}: {
  model: DreamModel;
  cell: DreamCellRow;
  color: string;
  asOf: string;
  onOpen: () => void;
}) {
  const p = cellProgress(cell, model.ctx, asOf);
  const Icon = KIND_ICON[cell.kind];
  const memos = (model.ctx.logs.get(cell.id) ?? []).filter((l) => l.note).slice(-2).reverse();
  return (
    <button type="button" onClick={onOpen} className="surface-card flex flex-col gap-3 p-4 text-left transition-shadow hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-body font-medium">{cell.title}</p>
          <p className="mt-0.5 inline-flex items-center gap-1 text-micro text-subtle">
            <Icon className="size-3" /> {CELL_KIND_LABEL[cell.kind]}
          </p>
        </div>
        {cell.kind !== "note" && <span className="shrink-0 text-caption font-semibold tabular">{p.label}</span>}
      </div>
      {cell.kind === "habit" && <HabitGrid model={model} cell={cell} color={color} />}
      {cell.kind === "number" && <NumberLine model={model} cell={cell} color={color} />}
      {cell.kind === "task" && (
        <p className="text-caption text-muted">
          {cell.done_on
            ? `${formatDateKo(cell.done_on, "yyyy.M.d")}에 끝냈어요`
            : cell.due_on
              ? `기한 ${formatDateKo(cell.due_on, "yyyy.M.d")}${p.overdue ? " · 지났어요" : ""}`
              : "아직 끝내지 않았어요"}
        </p>
      )}
      {cell.kind === "note" && cell.note && <p className="line-clamp-3 whitespace-pre-line text-caption text-muted">{cell.note}</p>}
      {p.sub && cell.kind !== "task" && <p className="text-micro text-subtle">{p.sub}</p>}
      {memos.length > 0 && (
        <ul className="space-y-0.5 border-t border-border pt-2">
          {memos.map((l) => (
            <li key={l.id} className="flex gap-2 text-micro">
              <span className="shrink-0 text-subtle">{formatDateKo(l.log_date, "M/d")}</span>
              <span className="truncate text-muted">{l.note}</span>
            </li>
          ))}
        </ul>
      )}
    </button>
  );
}

function HabitGrid({ model, cell, color }: { model: DreamModel; cell: DreamCellRow; color: string }) {
  const habit = cell.habit_id ? model.ctx.habits.get(cell.habit_id) : undefined;
  if (!habit) return <p className="text-caption text-warning">이어진 지속활동이 없어요. 고치기에서 다시 이어 주세요.</p>;
  const checks = model.ctx.checks.get(habit.id);
  const firstWeek = addDaysKey(weekStartKey(model.today), -77);
  const weeks = Array.from({ length: 12 }, (_, w) => Array.from({ length: 7 }, (_, d) => addDaysKey(firstWeek, w * 7 + d)));
  const from = habit.started_at > kstDate(cell.created_at) ? habit.started_at : kstDate(cell.created_at);
  // 횟수 활동은 정한 요일이 없어 못 한 날을 칠하지 않는다. 주 n회면 주마다 채웠는지 아래 줄로
  const counted = isCountHabit(habit) ? habit : null;
  const weekly = counted?.period === "week" ? counted.target : null;
  return (
    <div className="flex gap-1.5">
      <div className="flex flex-col gap-[3px] pt-px text-[9px] leading-[11px] text-subtle" aria-hidden>
        {weeks[0].map((d, i) => (
          <span key={d}>{i % 2 === 0 ? WEEKDAY_LABEL[(i + 1) % 7] : ""}</span>
        ))}
      </div>
      <div className="flex gap-[3px]" role="img" aria-label={`최근 12주 체크: ${[...(checks ?? [])].filter((d) => d >= firstWeek).length}일`}>
        {weeks.map((days) => (
          <div key={days[0]} className="flex flex-col gap-[3px]">
            {days.map((d) => {
              const done = checks?.has(d);
              const future = d > model.today;
              const due = !future && !counted && d >= from && isHabitDay(habit, d);
              return (
                <span
                  key={d}
                  title={`${formatDateKo(d, "M/d (EEE)")}${done ? " · 했어요" : due ? " · 못 했어요" : ""}`}
                  className={cn("size-[11px] rounded-[3px]", future && "opacity-0")}
                  style={{ background: done ? color : due ? `color-mix(in oklab, ${color} 14%, var(--surface-2))` : "var(--surface-2)" }}
                />
              );
            })}
            {weekly !== null && <WeekMark days={days} checks={checks} target={weekly} from={from} today={model.today} color={color} />}
          </div>
        ))}
      </div>
    </div>
  );
}

/** 주 n회 활동: 그 주를 채웠으면 진하게, 지난 주인데 못 채웠으면 옅게. 진행 중이고 아직이면 비운다 */
function WeekMark({
  days,
  checks,
  target,
  from,
  today,
  color,
}: {
  days: string[];
  checks: Set<string> | undefined;
  target: number;
  from: string;
  today: string;
  color: string;
}) {
  const end = days[6];
  const count = countBetween(checks, days[0], end);
  const met = count >= target;
  const missed = !met && end < today && end >= from;
  return (
    <span
      title={`${formatDateKo(days[0], "M/d")} 주 · ${count}/${target}${met ? " 채움" : ""}`}
      className="mt-0.5 h-[3px] w-[11px] rounded-full"
      style={{ background: met ? color : missed ? `color-mix(in oklab, ${color} 22%, var(--surface-2))` : "transparent" }}
    />
  );
}

function NumberLine({ model, cell, color }: { model: DreamModel; cell: DreamCellRow; color: string }) {
  const logs = (model.ctx.logs.get(cell.id) ?? []).filter((l) => l.value !== null);
  const created = kstDate(cell.created_at);
  const dates = [...new Set([created, ...logs.map((l) => l.log_date)])].sort();
  const points = dates.map((d) => ({ d, v: numberValue(cell, logs, d) })).filter((x): x is { d: string; v: number } => x.v !== null);
  const target = cell.target_value;
  if (points.length < 2) {
    return <p className="text-caption text-subtle">값을 두 번 넘게 적으면 흐름이 그려져요.</p>;
  }
  const vals = points.map((x) => x.v).concat(target !== null ? [target] : []);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const W = 240;
  const H = 56;
  const x = (i: number) => (points.length === 1 ? W / 2 : (i / (points.length - 1)) * (W - 8) + 4);
  const y = (v: number) => (hi === lo ? H / 2 : H - 4 - ((v - lo) / (hi - lo)) * (H - 8));
  const last = points[points.length - 1];
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full overflow-visible" role="img" aria-label={`처음 ${fmtNum(points[0].v)}에서 지금 ${fmtNum(last.v)}${target !== null ? `, 목표 ${fmtNum(target)}` : ""}`}>
        {target !== null && <line x1={0} x2={W} y1={y(target)} y2={y(target)} stroke="var(--border-strong)" strokeDasharray="3 3" strokeWidth={1} />}
        <polyline
          fill="none"
          stroke={color}
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          points={points.map((pt, i) => `${x(i)},${y(pt.v)}`).join(" ")}
        />
        {points.map((pt, i) => (
          <circle key={pt.d} cx={x(i)} cy={y(pt.v)} r={i === points.length - 1 ? 3.5 : 2} fill={color} stroke="var(--surface)" strokeWidth={1.5}>
            <title>{`${formatDateKo(pt.d, "M/d")} · ${fmtNum(pt.v)}${cell.unit ?? ""}`}</title>
          </circle>
        ))}
      </svg>
      <p className="mt-1 flex justify-between text-micro text-subtle">
        <span>{formatDateKo(points[0].d, "M/d")}</span>
        {target !== null && (
          <span>
            목표 {fmtNum(target)}
            {cell.unit ?? ""}
          </span>
        )}
      </p>
    </div>
  );
}

/** 이 카테고리가 움직인 날 쓴 기록 (최근 8주) */
function MoveDayEntries({ moveDates, today }: { moveDates: Set<string>; today: string }) {
  const entries = useEntries();
  const from = addDaysKey(today, -55);
  const list = (entries.data ?? [])
    .filter((e) => e.entry_date >= from && moveDates.has(e.entry_date))
    .sort((a, b) => (a.entry_date < b.entry_date ? 1 : -1))
    .slice(0, 6);
  if (list.length === 0) return null;
  return (
    <section className="space-y-3">
      <SectionTitle>움직인 날의 기록</SectionTitle>
      <ul className="surface-card divide-y divide-border">
        {list.map((e) => (
          <li key={e.id}>
            <Link href={`/entries/${e.id}`} className="flex gap-3 px-4 py-2.5 text-caption hover:bg-surface-2">
              <span className="w-14 shrink-0 text-subtle">{formatDateKo(e.entry_date, "M/d (EEE)")}</span>
              <span className="line-clamp-2 text-muted">{truncate(e.content, 120)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

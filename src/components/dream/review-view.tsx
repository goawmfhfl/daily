"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarCheck, Check, PauseCircle, RotateCw, Sparkles, Star } from "lucide-react";
import { useUpdateHabit } from "@/lib/query/hooks";
import { useDreamStory, useGenerateDreamStory, useSaveReview } from "@/lib/query/dream";
import { FOCUS_MAX, catColor, fmtNum, pct } from "@/lib/dream";
import {
  categoryMoveDates,
  cellsToTidy,
  daysBetween,
  habitWindow,
  numberValue,
  periodStart,
  periodSummary,
  reviewOf,
  shiftDreamPeriod,
  trendOf,
  type DreamPeriodSummary,
} from "@/lib/dream-progress";
import { periodLabel, relativePeriodName } from "@/lib/emotion-timeline";
import { addDaysKey, cn, formatDateKo } from "@/lib/utils";
import type { DreamCellRow, PeriodKind } from "@/lib/types";
import { PageHeader, SectionTitle } from "@/components/ui/page-header";
import { Segmented } from "@/components/ui/segmented";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { PageSkeleton, QueryError } from "@/components/ui/query-state";
import { useToast } from "@/components/ui/toast";
import { CatDot, PeriodStepper, Trend } from "./parts";
import { CellSheet, ArchiveCellDialog, type CellTarget } from "./cell-sheet";
import { NoBoard } from "./progress-view";
import { ArchivedBanner, withBoard } from "./board-link";
import { useDreamModel, type DreamModel } from "./model";

export function ReviewView() {
  const boardId = useSearchParams().get("board");
  const { model, error, retry } = useDreamModel(boardId);
  if (error && !model) return <QueryError error={error} onRetry={retry} />;
  if (!model) return <PageSkeleton />;
  if (!model.data.board) return <NoBoard archived={!!boardId} />;
  return <Review model={model} />;
}

function Review({ model }: { model: DreamModel }) {
  const router = useRouter();
  const params = useSearchParams();
  const kind: PeriodKind = params.get("p") === "month" ? "month" : "week";
  const current = periodStart(kind, model.today);
  const first = periodStart(kind, model.data.board!.started_on);
  const s = params.get("s");
  const start = s && /^\d{4}-\d{2}-\d{2}$/.test(s) && periodStart(kind, s) === s && s <= current && s >= first ? s : current;
  const [cellTarget, setCellTarget] = React.useState<CellTarget | null>(null);
  const ro = model.readOnly;

  function setParams(next: { p?: PeriodKind; s?: string | null }) {
    const sp = new URLSearchParams();
    const k = next.p ?? kind;
    if (k === "month") sp.set("p", "month");
    const st = next.s === undefined ? start : next.s;
    if (st && st !== periodStart(k, model.today)) sp.set("s", st);
    const q = sp.toString();
    router.replace(withBoard(model, `/dream/review${q ? `?${q}` : ""}`), { scroll: false });
  }

  return (
    <div className="space-y-6">
      <ArchivedBanner model={model} current="review" />
      <PageHeader
        title="돌아보기"
        description={
          ro
            ? "이 판에서 주마다·달마다 어땠는지 다시 봐요."
            : kind === "week"
              ? "이번 주 어디가 움직였는지 보고, 다음 주에 집중할 칸을 골라요."
              : "한 달을 카테고리마다 1~10으로 매기고 칸을 정리해요."
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Segmented<PeriodKind>
              size="sm"
              value={kind}
              onChange={(k) => setParams({ p: k, s: null })}
              options={[
                { value: "week", label: "주" },
                { value: "month", label: "월" },
              ]}
            />
            <PeriodStepper
              label={(!ro && relativePeriodName(start, kind, model.today)) || periodLabel(start, kind)}
              sub={
                start === current
                  ? ro
                    ? "판을 닫은 날까지"
                    : "오늘까지"
                  : !ro && relativePeriodName(start, kind, model.today)
                    ? periodLabel(start, kind)
                    : undefined
              }
              onPrev={() => setParams({ s: shiftDreamPeriod(kind, start, -1) })}
              onNext={() => setParams({ s: shiftDreamPeriod(kind, start, 1) })}
              canPrev={start > first}
              canNext={start < current}
            />
          </div>
        }
      />
      {kind === "week" ? (
        <WeekReview key={start} model={model} start={start} onOpenCell={(id) => setCellTarget({ mode: "view", cellId: id })} />
      ) : (
        <MonthReview key={start} model={model} start={start} onOpenCell={(id) => setCellTarget({ mode: "view", cellId: id })} />
      )}
      <CellSheet model={model} target={cellTarget} onClose={() => setCellTarget(null)} />
    </div>
  );
}

/* ───────── 함께 쓰는 조각 ───────── */

function Summary({ sum, isCurrent, readOnly }: { sum: DreamPeriodSummary; isCurrent: boolean; readOnly: boolean }) {
  const unit = sum.kind === "week" ? "주" : "달";
  return (
    <section className="surface-card space-y-3 p-4 sm:p-5">
      <p className="text-heading font-semibold">
        {sum.categories.length === 0
          ? "이 기간에 쓰던 카테고리가 없어요"
          : sum.movedCategories === 0
            ? readOnly
              ? `이 ${unit}엔 움직인 카테고리가 없었어요`
              : `이번 ${unit}엔 아직 움직인 카테고리가 없어요`
            : `${sum.categories.length}개 카테고리 중 ${sum.movedCategories}개가 움직였어요`}
        {isCurrent && <span className="ml-2 text-caption font-normal text-subtle">{readOnly ? "판을 닫은 날까지" : "오늘까지"}</span>}
      </p>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-caption text-muted">
        <span>
          반복 칸 <b className="font-semibold text-foreground tabular">{sum.habitHit}</b>/{sum.habitDue}일
        </span>
        <span>
          끝낸 한 번 칸 <b className="font-semibold text-foreground tabular">{sum.tasksDone.length}</b>개
        </span>
        <span>
          움직인 날 <b className="font-semibold text-foreground tabular">{sum.activeDays}</b>일
        </span>
      </div>
      {(sum.numbers.length > 0 || sum.tasksDone.length > 0) && (
        <ul className="space-y-1 border-t border-border pt-3 text-caption">
          {sum.numbers.map((n) => (
            <li key={n.cell.id} className="flex items-baseline justify-between gap-3">
              <span className="truncate">{n.cell.title}</span>
              <span className="shrink-0 tabular text-muted">
                {fmtNum(n.before)} → <b className="font-semibold text-foreground">{fmtNum(n.after)}</b>
                {n.cell.unit ? ` ${n.cell.unit}` : ""}
                {n.cell.target_value !== null && <span className="text-subtle"> / {fmtNum(n.cell.target_value)}</span>}
              </span>
            </li>
          ))}
          {sum.tasksDone.map((c) => (
            <li key={c.id} className="flex items-baseline justify-between gap-3">
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <Check className="size-3.5 shrink-0 text-success" strokeWidth={3} />
                <span className="truncate">{c.title}</span>
              </span>
              <span className="shrink-0 text-subtle">{formatDateKo(c.done_on!, "M/d")} 끝냄</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Stalled({ model, sum }: { model: DreamModel; sum: DreamPeriodSummary }) {
  if (sum.stalled.length === 0) return null;
  return (
    <div className="flex gap-2.5 rounded-lg border border-border bg-surface-2 px-4 py-3 text-caption">
      <PauseCircle className="mt-0.5 size-4 shrink-0 text-muted" />
      <div className="space-y-1">
        <p>
          {sum.stalled.map((r, i) => (
            <React.Fragment key={r.category.id}>
              {i > 0 && " · "}
              <Link href={withBoard(model, `/dream?c=${r.category.id}`)} className="font-medium underline-offset-2 hover:underline">
                {r.category.emoji} {r.category.name}
              </Link>{" "}
              <span className="text-muted">{r.stats.stalledDays}일째 멈춤</span>
            </React.Fragment>
          ))}
        </p>
        {!model.readOnly && (
          <p className="text-muted">멈춘 곳의 가장 작은 칸 하나를 다음 집중으로 골라 보거나, 칸을 더 작게 고쳐 보세요.</p>
        )}
      </div>
    </div>
  );
}

/** 한 줄 남기기 (저장 버튼) */
function NoteBox({
  label,
  initial,
  multiline,
  placeholder,
  onSave,
  saving,
  readOnly,
}: {
  label: string;
  initial: string;
  multiline?: boolean;
  placeholder: string;
  onSave: (v: string) => void;
  saving: boolean;
  readOnly?: boolean;
}) {
  const [v, setV] = React.useState(initial);
  const dirty = v.trim() !== initial.trim();
  if (readOnly) {
    return (
      <section className="space-y-2">
        <SectionTitle>{label}</SectionTitle>
        {initial ? (
          <p className="whitespace-pre-wrap rounded-lg border border-border bg-surface px-3 py-2.5 text-body">{initial}</p>
        ) : (
          <p className="text-caption text-subtle">남긴 말이 없어요.</p>
        )}
      </section>
    );
  }
  return (
    <section className="space-y-2">
      <SectionTitle>{label}</SectionTitle>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave(v.trim());
        }}
        className={cn("flex gap-2", multiline && "flex-col items-end")}
      >
        {multiline ? (
          <Textarea
            value={v}
            onChange={(e) => setV(e.target.value)}
            rows={3}
            maxLength={500}
            autoResize
            placeholder={placeholder}
            className="min-h-24"
          />
        ) : (
          <Input value={v} onChange={(e) => setV(e.target.value)} maxLength={500} placeholder={placeholder} />
        )}
        <Button type="submit" variant="secondary" disabled={!dirty} loading={saving}>
          저장
        </Button>
      </form>
    </section>
  );
}

/* ───────── 주 돌아보기 ───────── */

function WeekReview({ model, start, onOpenCell }: { model: DreamModel; start: string; onOpenCell: (id: string) => void }) {
  const toast = useToast();
  const save = useSaveReview();
  const sum = React.useMemo(() => periodSummary(model.data, model.ctx, "week", start), [model, start]);
  const review = reviewOf(model.data.reviews, "week", start);
  const curWeek = periodStart("week", model.today);
  const next = shiftDreamPeriod("week", start, 1);
  const nextReview = reviewOf(model.data.reviews, "week", next);
  const days = Array.from({ length: 7 }, (_, i) => addDaysKey(start, i));
  const boardId = model.data.board!.id;
  const ro = model.readOnly;

  function saveReview(body: { period_start: string; focus_cell_ids?: string[]; note?: string | null }, ok?: string) {
    save.mutate(
      { board_id: boardId, period: "week", ...body },
      {
        onSuccess: () => ok && toast.push({ tone: "success", title: ok }),
        onError: (e) => toast.push({ tone: "error", title: "저장하지 못했습니다", description: e.message }),
      },
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <div className="space-y-6 lg:col-span-3">
        <Summary sum={sum} isCurrent={start === curWeek} readOnly={ro} />
        <Stalled model={model} sum={sum} />
        {sum.categories.length > 0 && (
          <section className="space-y-2">
            <SectionTitle>카테고리마다</SectionTitle>
            <ul className="surface-card divide-y divide-border">
              {sum.categories.map((r) => {
                const color = catColor(r.category);
                const moved = categoryMoveDates(r.category.id, model.data.cells, model.ctx);
                return (
                  <li key={r.category.id} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="min-w-0 flex-1 truncate text-body">
                      {r.category.emoji} {r.category.name}
                    </span>
                    <span className="flex gap-1" role="img" aria-label={`움직인 날 ${r.moveDays}일`}>
                      {days.map((d) => (
                        <span
                          key={d}
                          title={formatDateKo(d, "M/d (EEE)")}
                          className={cn("size-2.5 rounded-full", d > model.today && "opacity-30")}
                          style={{ background: moved.has(d) ? color : "var(--surface-3)" }}
                        />
                      ))}
                    </span>
                    <span
                      className="inline-flex w-14 items-center justify-end gap-0.5 text-caption tabular text-muted"
                      title="꾸준함 (최근 4주)"
                    >
                      {pct(r.stats.consistency ?? r.stats.reach)}
                      <Trend dir={trendOf(r.stats.consistency ?? r.stats.reach, r.prev.consistency ?? r.prev.reach)} />
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>

      <div className="space-y-6 lg:col-span-2">
        <FocusBlock
          model={model}
          weekStart={start}
          title={start === curWeek && !ro ? "이번 주 집중" : `${periodLabel(start, "week")} 집중`}
          ids={review?.focus_cell_ids ?? []}
          editable={start === curWeek && !ro}
          showResults
          saving={save.isPending}
          onSave={(ids) => saveReview({ period_start: start, focus_cell_ids: ids }, "집중 칸을 저장했어요")}
          onOpenCell={onOpenCell}
        />
        {!ro && start >= shiftDreamPeriod("week", curWeek, -1) && (
          <FocusBlock
            model={model}
            weekStart={next}
            title={next === curWeek ? "이번 주 집중" : "다음 주 집중"}
            ids={nextReview?.focus_cell_ids ?? []}
            editable
            saving={save.isPending}
            onSave={(ids) => saveReview({ period_start: next, focus_cell_ids: ids }, "집중 칸을 저장했어요")}
            onOpenCell={onOpenCell}
          />
        )}
        <NoteBox
          label={ro ? "이 주 한 줄" : "이번 주 한 줄"}
          readOnly={ro}
          initial={review?.note ?? ""}
          placeholder="이번 주 꿈 쪽으로 어땠는지 한 줄"
          saving={save.isPending}
          onSave={(note) => saveReview({ period_start: start, note: note || null }, "저장했어요")}
        />
      </div>
    </div>
  );
}

/** 이 주의 집중 칸: 결과 보기 + 고르기 (최대 3) */
function FocusBlock({
  model,
  weekStart,
  title,
  ids,
  editable,
  showResults,
  saving,
  onSave,
  onOpenCell,
}: {
  model: DreamModel;
  weekStart: string;
  title: string;
  ids: string[];
  editable: boolean;
  showResults?: boolean;
  saving: boolean;
  onSave: (ids: string[]) => void;
  onOpenCell: (id: string) => void;
}) {
  const [picking, setPicking] = React.useState(false);
  const cells = ids.map((id) => model.data.cells.find((c) => c.id === id)).filter((c): c is DreamCellRow => !!c);
  return (
    <section className="space-y-2">
      <SectionTitle
        action={
          editable && !picking ? (
            <Button variant="ghost" size="sm" onClick={() => setPicking(true)}>
              {cells.length ? "바꾸기" : "고르기"}
            </Button>
          ) : undefined
        }
      >
        <span className="inline-flex items-center gap-1">
          <Star className="size-3" /> {title}
        </span>
      </SectionTitle>
      {picking ? (
        <FocusPicker
          model={model}
          initial={ids}
          saving={saving}
          onCancel={() => setPicking(false)}
          onSave={(next) => {
            onSave(next);
            setPicking(false);
          }}
        />
      ) : cells.length === 0 ? (
        <p className="text-caption text-subtle">
          {editable ? "이 주에 특히 챙길 칸을 1~3개 골라요. 만다라트에서 별과 테두리로 보여요." : "고른 집중 칸이 없었어요."}
        </p>
      ) : (
        <ul className="surface-card divide-y divide-border">
          {cells.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onOpenCell(c.id)}
                className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left hover:bg-surface-2"
              >
                <CatDot color={catColor(model.data.categories.find((x) => x.id === c.category_id))} />
                <span className="min-w-0 flex-1 truncate text-body">{c.title}</span>
                {showResults && <span className="shrink-0 text-caption tabular text-muted">{weekResult(model, c, weekStart)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** 그 주에 집중 칸이 얼마나 움직였는지 한 마디 */
function weekResult(model: DreamModel, cell: DreamCellRow, start: string) {
  const end = addDaysKey(start, 6);
  const asOf = end < model.today ? end : model.today;
  if (asOf < start) return "";
  if (cell.kind === "habit" && cell.habit_id) {
    const habit = model.ctx.habits.get(cell.habit_id);
    if (!habit) return "";
    const w = habitWindow(habit, model.ctx.checks.get(habit.id), asOf, model.today, daysBetween(start, asOf) + 1);
    return w.due ? `${w.hit}/${w.due}일` : "쉬는 주";
  }
  if (cell.kind === "task") return cell.done_on && cell.done_on <= asOf ? "끝냄" : "아직";
  if (cell.kind === "number") {
    const logs = model.ctx.logs.get(cell.id);
    const before = numberValue(cell, logs, addDaysKey(start, -1));
    const after = numberValue(cell, logs, asOf);
    return before === after ? `${fmtNum(after)}${cell.unit ?? ""}` : `${fmtNum(before)} → ${fmtNum(after)}${cell.unit ?? ""}`;
  }
  const memo = (model.ctx.logs.get(cell.id) ?? []).filter((l) => l.log_date >= start && l.log_date <= asOf).length;
  return memo ? `메모 ${memo}` : "";
}

function FocusPicker({
  model,
  initial,
  saving,
  onCancel,
  onSave,
}: {
  model: DreamModel;
  initial: string[];
  saving: boolean;
  onCancel: () => void;
  onSave: (ids: string[]) => void;
}) {
  const [picked, setPicked] = React.useState<string[]>(initial.filter((id) => model.data.cells.some((c) => c.id === id && !c.archived_at)));
  function toggle(id: string) {
    setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : l.length >= FOCUS_MAX ? l : [...l, id]));
  }
  return (
    <div className="space-y-3 rounded-lg border border-border bg-surface p-3">
      <p className="text-micro text-subtle">
        {picked.length}/{FOCUS_MAX} · 멈춘 카테고리의 작은 칸을 하나 넣으면 다시 움직이기 쉬워요.
      </p>
      <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
        {model.categories.map((cat) => {
          const cells = [...(model.cellSlots.get(cat.id)?.values() ?? [])]
            .filter((c) => c.kind !== "note" && !(c.kind === "task" && c.done_on))
            .sort((a, b) => a.position - b.position);
          if (cells.length === 0) return null;
          const stalled = model.stats.get(cat.id)?.stalledDays;
          return (
            <div key={cat.id} className="space-y-1.5">
              <p className="flex items-center gap-1.5 text-micro font-medium text-muted">
                <CatDot color={catColor(cat)} /> {cat.emoji} {cat.name}
                {stalled != null && <span className="font-normal text-subtle">· {stalled}일째 멈춤</span>}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {cells.map((c) => {
                  const on = picked.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(c.id)}
                      disabled={!on && picked.length >= FOCUS_MAX}
                      className={cn(
                        "inline-flex h-8 max-w-full items-center gap-1 rounded-full border px-3 text-caption transition-colors disabled:opacity-40",
                        on ? "border-transparent bg-accent text-accent-foreground" : "border-border text-muted hover:text-foreground",
                      )}
                    >
                      {on && <Star className="size-3 fill-current" />}
                      <span className="truncate">{c.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          취소
        </Button>
        <Button size="sm" loading={saving} onClick={() => onSave(picked)}>
          저장
        </Button>
      </div>
    </div>
  );
}

/* ───────── 월 돌아보기 ───────── */

function MonthReview({ model, start, onOpenCell }: { model: DreamModel; start: string; onOpenCell: (id: string) => void }) {
  const toast = useToast();
  const save = useSaveReview();
  const sum = React.useMemo(() => periodSummary(model.data, model.ctx, "month", start), [model, start]);
  const review = reviewOf(model.data.reviews, "month", start);
  const curMonth = periodStart("month", model.today);
  const boardId = model.data.board!.id;
  const recent = start >= shiftDreamPeriod("month", curMonth, -1);
  const ro = model.readOnly;

  function saveReview(body: { scores?: Record<string, number | null>; notes?: Record<string, string>; note?: string | null }, ok?: string) {
    save.mutate(
      { board_id: boardId, period: "month", period_start: start, ...body },
      {
        onSuccess: () => ok && toast.push({ tone: "success", title: ok }),
        onError: (e) => toast.push({ tone: "error", title: "저장하지 못했습니다", description: e.message }),
      },
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <div className="space-y-6 lg:col-span-3">
        <Summary sum={sum} isCurrent={start === curMonth} readOnly={ro} />
        <Stalled model={model} sum={sum} />
        {sum.categories.length > 0 && (
          <section className="space-y-2">
            <SectionTitle>{ro ? "카테고리마다 매긴 점수" : "카테고리마다 매기기"}</SectionTitle>
            <ul className="surface-card divide-y divide-border">
              {sum.categories.map((r) => (
                <ScoreRow
                  key={r.category.id}
                  row={r}
                  score={review?.scores?.[r.category.id] ?? null}
                  note={review?.notes?.[r.category.id] ?? ""}
                  readOnly={ro}
                  onScore={(n) => saveReview({ scores: { [r.category.id]: n } })}
                  onNote={(v) => saveReview({ notes: { [r.category.id]: v } })}
                />
              ))}
            </ul>
            {!ro && (
              <p className="text-micro text-subtle">
                점수는 느낌대로 매겨요. 숫자(꾸준함·도달)와 달라도 괜찮아요. 같은 점수를 다시 누르면 지워져요.
              </p>
            )}
          </section>
        )}
        <NoteBox
          label="이달 한마디"
          multiline
          readOnly={ro}
          initial={review?.note ?? ""}
          placeholder="이달 꿈 쪽으로 어떤 한 달이었는지"
          saving={save.isPending}
          onSave={(note) => saveReview({ note: note || null }, "저장했어요")}
        />
      </div>
      <div className="space-y-6 lg:col-span-2">
        <MonthStory model={model} start={start} isPast={start < curMonth} />
        {recent && !ro && <Tidy model={model} onOpenCell={onOpenCell} />}
      </div>
    </div>
  );
}

function ScoreRow({
  row,
  score,
  note,
  onScore,
  onNote,
  readOnly,
}: {
  row: DreamPeriodSummary["categories"][number];
  score: number | null;
  note: string;
  readOnly: boolean;
  onScore: (n: number | null) => void;
  onNote: (v: string) => void;
}) {
  const { category: cat, stats, prev } = row;
  const color = catColor(cat);
  const [v, setV] = React.useState(note);
  const delta = (cur: number | null, before: number | null) => {
    if (cur === null) return null;
    if (before === null) return pct(cur);
    const d = Math.round((cur - before) * 100);
    return `${pct(cur)} (${d >= 0 ? "+" : ""}${d}%p)`;
  };
  const parts = [
    stats.consistency !== null && `꾸준함 ${delta(stats.consistency, prev.consistency)}`,
    stats.reach !== null && `도달 ${delta(stats.reach, prev.reach)}`,
    `움직인 날 ${row.moveDays}일`,
  ].filter(Boolean);
  return (
    <li className="space-y-2.5 px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-body font-medium">
          {cat.emoji} {cat.name}
        </span>
        <span className="text-micro tabular text-subtle">{parts.join(" · ")}</span>
      </div>
      <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={`${cat.name} 점수`}>
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
          const on = score === n;
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={readOnly}
              onClick={() => onScore(on ? null : n)}
              className={cn(
                "size-7 rounded-md text-caption tabular transition-colors disabled:cursor-default",
                on
                  ? "font-semibold text-white"
                  : score !== null && n < score
                    ? "text-foreground"
                    : cn("bg-surface-2 text-muted", !readOnly && "hover:bg-surface-3"),
              )}
              style={
                on
                  ? { background: color }
                  : score !== null && n < score
                    ? { background: `color-mix(in oklab, ${color} 22%, var(--surface))` }
                    : undefined
              }
            >
              {n}
            </button>
          );
        })}
      </div>
      {readOnly ? (
        note && <p className="text-caption text-muted">{note}</p>
      ) : (
        <Input
          value={v}
          onChange={(e) => setV(e.target.value)}
          onBlur={() => v.trim() !== note && onNote(v.trim())}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
          maxLength={120}
          placeholder="한 줄 (선택): 왜 이 점수인지"
          className="h-9 text-caption"
        />
      )}
    </li>
  );
}

/** 칸 정리: 3주 넘게 0% 인 반복 칸, 기한 지난 칸 → 계속 / 고치기 / 쉬기 / 그만 */
function Tidy({ model, onOpenCell }: { model: DreamModel; onOpenCell: (id: string) => void }) {
  const toast = useToast();
  const updateHabit = useUpdateHabit();
  const [kept, setKept] = React.useState<Set<string>>(new Set());
  const [archiving, setArchiving] = React.useState<DreamCellRow | null>(null);
  const items = cellsToTidy(model.data, model.ctx).filter((x) => !kept.has(x.cell.id));
  if (items.length === 0) {
    return (
      <section className="space-y-2">
        <SectionTitle>칸 정리</SectionTitle>
        <p className="text-caption text-subtle">정리할 칸이 없어요. 오래 멈춘 반복 칸이나 기한 지난 칸이 생기면 여기에 모여요.</p>
      </section>
    );
  }
  return (
    <section className="space-y-2">
      <SectionTitle>칸 정리</SectionTitle>
      <ul className="surface-card divide-y divide-border">
        {items.map(({ cell, reason }) => {
          const cat = model.data.categories.find((c) => c.id === cell.category_id);
          const habit = cell.habit_id ? model.ctx.habits.get(cell.habit_id) : undefined;
          return (
            <li key={cell.id} className="space-y-2 px-4 py-3">
              <div className="flex items-start gap-2">
                <CatDot color={catColor(cat)} className="mt-1.5" />
                <div className="min-w-0">
                  <p className="text-body">{cell.title}</p>
                  <p className="text-micro text-subtle">{reason}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                <Button variant="soft" size="sm" onClick={() => setKept((s) => new Set(s).add(cell.id))}>
                  계속
                </Button>
                <Button variant="ghost" size="sm" onClick={() => onOpenCell(cell.id)}>
                  고치기
                </Button>
                {habit && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={updateHabit.isPending}
                    onClick={() =>
                      updateHabit.mutate(
                        { id: habit.id, active: false },
                        {
                          onSuccess: () =>
                            toast.push({
                              tone: "success",
                              title: "지속활동을 쉬게 했어요",
                              description: "설정 → 지속활동에서 다시 켤 수 있어요.",
                            }),
                          onError: (e) => toast.push({ tone: "error", title: "바꾸지 못했습니다", description: e.message }),
                        },
                      )
                    }
                  >
                    쉬기
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={() => setArchiving(cell)}>
                  그만
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      {archiving && (
        <ArchiveCellDialog
          open
          cell={archiving}
          habitName={archiving.habit_id ? model.ctx.habits.get(archiving.habit_id)?.name : undefined}
          onClose={() => setArchiving(null)}
        />
      )}
    </section>
  );
}

/** 이달 이야기 (AI): 끝난 달은 자동으로, 진행 중인 달은 버튼으로 */
function MonthStory({ model, start, isPast }: { model: DreamModel; start: string; isPast: boolean }) {
  const toast = useToast();
  const boardId = model.data.board!.id;
  const q = useDreamStory(boardId, start, true);
  const gen = useGenerateDreamStory();
  const generate = gen.mutate;
  const tried = React.useRef(false);
  const status = q.data?.status;

  React.useEffect(() => {
    if (!isPast || status !== "none" || tried.current || model.readOnly) return;
    tried.current = true;
    generate({ board_id: boardId, month: start });
  }, [isPast, status, boardId, start, generate, model.readOnly]);

  const run = () =>
    gen.mutate(
      { board_id: boardId, month: start },
      { onError: (e) => toast.push({ tone: "error", title: "이야기를 만들지 못했습니다", description: e.message }) },
    );

  if (status === "no_ai") return null;
  const data = q.data;
  return (
    <section className="space-y-2">
      <SectionTitle>
        <span className="inline-flex items-center gap-1">
          <Sparkles className="size-3" /> 이달 이야기
        </span>
      </SectionTitle>
      <div className="surface-card space-y-3 p-4">
        {q.isPending || (gen.isPending && data?.status !== "ok") ? (
          <p className="animate-pulse-soft text-caption text-muted">이달 움직임을 읽고 있어요…</p>
        ) : data?.status === "ok" && data.review.story ? (
          <>
            <p className="text-body leading-relaxed">{data.review.story.overview}</p>
            {data.review.story.highlights.length > 0 && (
              <ul className="space-y-2.5">
                {data.review.story.highlights.map((h, i) => (
                  <li key={i} className="space-y-1">
                    <p className="text-caption">{h.text}</p>
                    {h.evidence.map((e) => (
                      <Link
                        key={e.entry_id + e.quote}
                        href={`/entries/${e.entry_id}`}
                        className="block rounded-md border-l-2 border-border pl-2.5 text-micro text-muted hover:border-accent hover:text-foreground"
                      >
                        “{e.quote}” <span className="text-subtle">{formatDateKo(e.date, "M/d")}</span>
                      </Link>
                    ))}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
              <span className="text-micro text-subtle">숫자와 점수, 이어진 감정 요인만 읽고 써요.</span>
              {(data.stale || !isPast) && !model.readOnly && (
                <Button variant="ghost" size="sm" onClick={run} loading={gen.isPending}>
                  <RotateCw className="size-3.5" /> {data.stale ? "새로 반영" : "다시 쓰기"}
                </Button>
              )}
            </div>
          </>
        ) : data?.status === "few" ? (
          <p className="text-caption text-subtle">
            이달 움직인 날이 {data.min}일보다 적어서 이야기를 쓰지 않았어요 (지금 {data.count}일).
          </p>
        ) : (
          <div className="space-y-2">
            <p className="text-caption text-muted">
              {model.readOnly
                ? "이 달엔 이야기를 쓰지 않았어요."
                : "카테고리마다 얼마나 움직였는지, 매긴 점수와 한 줄, 실천과 이어진 기록의 감정을 모아 이달을 짧게 돌아봐요."}
            </p>
            {!model.readOnly && (
              <Button variant="secondary" size="sm" onClick={run} loading={gen.isPending}>
                <CalendarCheck className="size-3.5" /> {isPast ? "이야기 쓰기" : "지금까지로 이야기 쓰기"}
              </Button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

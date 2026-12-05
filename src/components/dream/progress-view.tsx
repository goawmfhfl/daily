"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Gauge, PauseCircle } from "lucide-react";
import { catColor, pct } from "@/lib/dream";
import {
  categoryMoveDates,
  monthStartKey,
  periodSummary,
  reviewOf,
  shiftMonth,
  trendOf,
  weeklyMoves,
  type PeriodCategoryRow,
} from "@/lib/dream-progress";
import { periodLabel, relativePeriodName } from "@/lib/emotion-timeline";
import { PageHeader } from "@/components/ui/page-header";
import { StatTile } from "@/components/ui/stat-tile";
import { EmptyState } from "@/components/ui/empty-state";
import { ButtonLink } from "@/components/ui/button";
import { PageSkeleton, QueryError } from "@/components/ui/query-state";
import { Bar, MovedLabel, PeriodStepper, Rings, Trend, WeekStrip } from "./parts";
import { useDreamModel, type DreamModel } from "./model";
import { ArchivedBanner, withBoard } from "./board-link";

export function ProgressView() {
  const boardId = useSearchParams().get("board");
  const { model, error, retry } = useDreamModel(boardId);
  if (error && !model) return <QueryError error={error} onRetry={retry} />;
  if (!model) return <PageSkeleton />;
  if (!model.data.board) return <NoBoard archived={!!boardId} />;
  return <Progress model={model} />;
}

export function NoBoard({ archived }: { archived?: boolean }) {
  if (archived) {
    return (
      <EmptyState
        icon={<Gauge className="size-5" />}
        title="이 판을 찾을 수 없어요"
        action={
          <ButtonLink href="/dream" size="sm">
            지금 판으로
          </ButtonLink>
        }
      />
    );
  }
  return (
    <EmptyState
      icon={<Gauge className="size-5" />}
      title="아직 만다라트가 없어요"
      description="가운데에 꿈을 쓰고 카테고리를 고르면, 카테고리마다 얼마나 움직였는지 여기서 볼 수 있어요."
      action={
        <ButtonLink href="/dream" variant="primary">
          만다라트 만들기
        </ButtonLink>
      }
    />
  );
}

function Progress({ model }: { model: DreamModel }) {
  const router = useRouter();
  const params = useSearchParams();
  const current = monthStartKey(model.today);
  const first = monthStartKey(model.data.board!.started_on);
  const m = params.get("m");
  const start = m && /^\d{4}-\d{2}-01$/.test(m) && m <= current && m >= first ? m : current;
  const setMonth = (s: string) =>
    router.replace(withBoard(model, s === current ? "/dream/progress" : `/dream/progress?m=${s}`), { scroll: false });
  const ro = model.readOnly;

  const sum = React.useMemo(() => periodSummary(model.data, model.ctx, "month", start), [model, start]);
  const review = reviewOf(model.data.reviews, "month", start);
  const rows = [...sum.categories].sort(
    (a, b) => Number(b.stats.stalledDays !== null) - Number(a.stats.stalledDays !== null) || a.category.position - b.category.position,
  );

  return (
    <div className="space-y-6">
      <ArchivedBanner model={model} current="progress" />
      <PageHeader
        title="진척"
        description="카테고리마다 꾸준함(반복 칸)과 도달(한 번·숫자 칸)을 봐요."
        action={
          <PeriodStepper
            label={(!ro && relativePeriodName(start, "month", model.today)) || periodLabel(start, "month")}
            sub={start === current ? (ro ? "판을 닫은 날까지" : "오늘까지") : !ro ? periodLabel(start, "month") : undefined}
            onPrev={() => setMonth(shiftMonth(start, -1))}
            onNext={() => setMonth(shiftMonth(start, 1))}
            canPrev={start > first}
            canNext={start < current}
          />
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="움직인 카테고리" value={sum.movedCategories} unit={`/ ${sum.categories.length}`} />
        <StatTile
          label="반복 칸 지킨 날"
          value={sum.habitDue ? Math.round((sum.habitHit / sum.habitDue) * 100) : "–"}
          unit={sum.habitDue ? "%" : undefined}
          hint={sum.habitDue ? `해야 한 ${sum.habitDue}일 중 ${sum.habitHit}일` : "반복 칸이 없어요"}
        />
        <StatTile label="끝낸 한 번 칸" value={sum.tasksDone.length} unit="개" />
        <StatTile label="움직인 날" value={sum.activeDays} unit="일" hint="어느 카테고리든 체크·끝냄·값을 적은 날" />
      </div>

      {sum.stalled.length > 0 && (
        <div className="flex gap-2.5 rounded-lg border border-border bg-surface-2 px-4 py-3 text-caption">
          <PauseCircle className="mt-0.5 size-4 shrink-0 text-muted" />
          <div className="space-y-1">
            <p className="text-foreground">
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
            {!ro && <p className="text-muted">칸이 너무 크면 더 작게 고치거나, 지금은 쉬어 가도 괜찮아요. 월 돌아보기에서 칸을 정리할 수 있어요.</p>}
          </div>
        </div>
      )}

      <section className="surface-card overflow-hidden">
        <div className="hidden border-b border-border px-4 py-2 text-micro text-subtle sm:grid sm:grid-cols-[minmax(0,12rem)_1fr_1fr_4rem_auto] sm:gap-x-5">
          <span>카테고리</span>
          <span>꾸준함</span>
          <span>도달</span>
          <span className="text-right">내 점수</span>
          <span className="w-[9.5rem]">최근 12주</span>
        </div>
        {rows.length === 0 ? (
          <p className="px-4 py-8 text-center text-caption text-subtle">이 달에 쓰던 카테고리가 없어요.</p>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <CategoryRow key={r.category.id} model={model} row={r} asOf={sum.asOf} score={review?.scores?.[r.category.id] ?? null} />
            ))}
          </ul>
        )}
      </section>

      <p className="text-micro leading-relaxed text-subtle">
        꾸준함: 반복 칸에서 해야 한 날 중 한 날 (그날까지 최근 4주) · 도달: 한 번 칸은 끝냈는지, 숫자 칸은 목표까지 온 만큼 · 내 점수: 월
        돌아보기에서 매긴 1~10 · ↑↓ 지난달 말보다 15%p 넘게 바뀜. 메모 칸(방향)은 세지 않아요.
      </p>
    </div>
  );
}

function CategoryRow({ model, row, asOf, score }: { model: DreamModel; row: PeriodCategoryRow; asOf: string; score: number | null }) {
  const { category: cat, stats, prev } = row;
  const color = catColor(cat);
  const weeks = React.useMemo(() => weeklyMoves(categoryMoveDates(cat.id, model.data.cells, model.ctx), asOf, 12), [cat.id, model, asOf]);
  return (
    <li>
      <Link
        href={withBoard(model, `/dream/c/${cat.id}`)}
        className="grid grid-cols-2 items-center gap-x-5 gap-y-2.5 px-4 py-3 transition-colors hover:bg-surface-2 sm:grid-cols-[minmax(0,12rem)_1fr_1fr_4rem_auto]"
      >
        <div className="col-span-2 flex min-w-0 items-center gap-2.5 sm:col-span-1">
          <Rings consistency={stats.consistency} reach={stats.reach} color={color} size={32} />
          <div className="min-w-0">
            <p className="truncate text-body font-medium">
              {cat.emoji} {cat.name}
            </p>
            <MovedLabel stats={stats} today={asOf} className="block truncate text-micro" />
          </div>
        </div>
        <Meter label="꾸준함" v={stats.consistency} prev={prev.consistency} color={color} />
        <Meter label="도달" v={stats.reach} prev={prev.reach} color={color} />
        <p className="text-caption sm:text-right">
          <span className="text-micro text-subtle sm:hidden">내 점수 </span>
          <span className="tabular font-semibold">{score ?? "–"}</span>
          {score !== null && <span className="text-micro text-subtle">/10</span>}
        </p>
        <WeekStrip weeks={weeks} color={color} className="justify-self-end sm:justify-self-start" />
      </Link>
    </li>
  );
}

function Meter({ label, v, prev, color }: { label: string; v: number | null; prev: number | null; color: string }) {
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2 text-micro">
        <span className="text-subtle sm:sr-only">{label}</span>
        <span className="inline-flex items-center gap-0.5 font-medium tabular text-foreground">
          {v === null ? <span className="text-subtle">칸 없음</span> : pct(v)}
          <Trend dir={trendOf(v, prev)} />
        </span>
      </div>
      <Bar value={v} color={color} className="mt-1" />
    </div>
  );
}

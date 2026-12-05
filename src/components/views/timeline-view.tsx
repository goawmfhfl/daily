"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Activity, ChevronDown, Flag, Zap } from "lucide-react";
import { cn, formatDateKo, truncate } from "@/lib/utils";
import { EMOTION_META, type Emotion } from "@/lib/constants";
import type { EntryFactorsResponse, EntryWithTags, PeriodKind, ReportRow } from "@/lib/types";
import { useBackfillState, useEntries, useEntryFactors, useReports, useToday } from "@/lib/query/hooks";
import {
  aggregatePeriod,
  buildFactorIndex,
  emotionDeltas,
  factorFlow,
  periodLabel,
  periodStartOf,
  periodStrip,
  prevEmotionCounts,
  relativePeriodName,
  shiftPeriod,
} from "@/lib/emotion-timeline";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ButtonLink } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageSkeleton, QueryError } from "@/components/ui/query-state";
import { TimelineCharts, type TimelineEntry, type ChangePoint } from "@/components/charts/timeline-chart";
import { PeriodNav } from "@/components/timeline/period-nav";
import { PeriodOverview } from "@/components/timeline/period-overview";
import { EmotionFactors, type FactorsState } from "@/components/timeline/emotion-factors";
import { FactorFlow } from "@/components/timeline/factor-flow";
import { PeriodEntries } from "@/components/timeline/period-entries";
import { BackfillBar } from "@/components/timeline/backfill-bar";

const STRIP = { week: 12, month: 12 } as const;
const FLOW = { week: 8, month: 6 } as const;

export function TimelineView() {
  const today = useToday();
  const entries = useEntries();
  const reports = useReports();
  const factors = useEntryFactors();

  const failed = [entries, reports].find((q) => q.isError);
  if (failed) return <QueryError error={failed.error} onRetry={() => { void entries.refetch(); void reports.refetch(); }} />;
  if (!today || !entries.data || !reports.data) return <PageSkeleton />;

  return (
    <Timeline
      today={today}
      entries={entries.data}
      reports={reports.data.slice(0, 20)}
      factors={factors.data}
      factorsStatus={factors.isError && !factors.data ? "error" : factors.data ? "ready" : "loading"}
    />
  );
}

function Timeline({
  today,
  entries,
  reports,
  factors,
  factorsStatus,
}: {
  today: string;
  entries: EntryWithTags[];
  reports: ReportRow[];
  factors: EntryFactorsResponse | undefined;
  factorsStatus: "loading" | "error" | "ready";
}) {
  const sp = useSearchParams();
  const kind: PeriodKind = sp.get("p") === "month" ? "month" : "week";
  const current = periodStartOf(today, kind);
  const rawStart = sp.get("s");
  const start = rawStart && /^\d{4}-\d{2}-\d{2}$/.test(rawStart) && rawStart <= today ? periodStartOf(rawStart, kind) : current;
  const emotionParam = sp.get("e");
  const factorParam = sp.get("f");
  const unit = kind === "week" ? "주" : "달";

  /** 주소에 기간·거르기를 남긴다 → 기록을 보고 뒤로 와도 그대로 */
  const setParams = React.useCallback((patch: Record<string, string | null>) => {
    const params = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) {
      if (v) params.set(k, v);
      else params.delete(k);
    }
    const q = params.toString();
    window.history.replaceState(null, "", q ? `?${q}` : window.location.pathname);
  }, []);

  const index = React.useMemo(() => buildFactorIndex(factors?.factors ?? [], factors?.entities ?? []), [factors]);
  const stats = React.useMemo(() => aggregatePeriod(entries, index, kind, start), [entries, index, kind, start]);
  const deltas = React.useMemo(() => emotionDeltas(stats, prevEmotionCounts(entries, kind, start)), [stats, entries, kind, start]);

  // 기록이 있는 첫 기간부터 지금까지 (최대 12칸)
  const firstDate = entries.length ? entries[entries.length - 1].entry_date : today;
  const strip = React.useMemo(() => {
    const first = periodStartOf(firstDate, kind);
    let n = 1;
    while (n < STRIP[kind] && shiftPeriod(current, kind, -n) >= first) n++;
    return periodStrip(entries, kind, current, n);
  }, [entries, kind, current, firstDate]);

  // 칩: 고른 감정이 이 기간에 없으면 가장 많은 감정
  const emotion =
    emotionParam && stats.emotions.some((e) => e.emotion === emotionParam) ? emotionParam : (stats.emotions[0]?.emotion ?? null);
  const flow = React.useMemo(
    () => (emotion ? factorFlow(entries, index, emotion, kind, start, FLOW[kind]) : { cols: [], rows: [] }),
    [entries, index, emotion, kind, start],
  );

  // 리포트가 찾은 변화 구간 (중복 날짜는 최신 리포트 우선)
  const changePoints = React.useMemo(() => {
    const m = new Map<string, ChangePoint & { reportId: string }>();
    for (const r of reports) for (const cp of r.content_json.change_points) if (!m.has(cp.date)) m.set(cp.date, { ...cp, reportId: r.id });
    return [...m.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [reports]);
  const flagged = React.useMemo(() => new Set(changePoints.map((c) => periodStartOf(c.date, kind))), [changePoints, kind]);

  const backfill = useBackfillState();
  const reading = backfill?.status === "pending" || (factors?.pending ?? 0) > 0;
  const factorsState: FactorsState =
    factorsStatus !== "ready" ? factorsStatus : !factors?.aiAvailable ? "no_ai" : reading ? "reading" : "ready";

  if (entries.length === 0) {
    return (
      <div className="space-y-8">
        <PageHeader title="시간에 따른 나" />
        <EmptyState
          icon={<Activity className="size-5" />}
          title="아직 그릴 수 있는 시간이 없습니다"
          description="기록이 쌓이면 주·월마다 어떤 일에서 어떤 감정을 느꼈는지 보여 드려요."
          action={<ButtonLink href="/" variant="primary">기록 쓰기</ButtonLink>}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="시간에 따른 나" description="주·월마다 어떤 사람·상황·활동에서 어떤 감정을 느꼈는지 보여 줘요." />

      <BackfillBar data={factors} />

      <PeriodNav
        kind={kind}
        start={start}
        current={current}
        today={today}
        strip={strip}
        flagged={flagged}
        onKind={(k) => setParams({ p: k === "week" ? null : k, s: null, f: null })}
        onPick={(s) => setParams({ s: s === current ? null : s, f: null })}
      />

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <PeriodOverview
            stats={stats}
            title={relativePeriodName(start, kind, today) ?? periodLabel(start, kind)}
            unit={unit}
            isCurrent={start === current}
            deltas={deltas}
            canWrite={factorsState === "ready"}
            onEmotion={(e) => setParams({ e })}
          />
          {stats.emotions.length > 0 && (
            <EmotionFactors
              stats={stats}
              emotion={emotion}
              onEmotion={(e) => setParams({ e, f: null })}
              activeFactor={factorParam}
              onFilterFactor={(f) => setParams({ f })}
              state={factorsState}
              unit={unit}
            />
          )}
          {emotion && <FactorFlow emotion={emotion} kind={kind} cols={flow.cols} rows={flow.rows} selected={start} onPick={(s) => setParams({ s: s === current ? null : s, f: null })} />}
        </div>
        <div className="lg:col-span-2">
          <PeriodEntries
            key={`${kind}:${start}:${emotionParam ?? ""}:${factorParam ?? ""}`}
            entries={stats.entries}
            index={index}
            unit={unit}
            emotionFilter={emotionParam && stats.emotions.some((e) => e.emotion === emotionParam) ? emotionParam : null}
            factorFilter={factorParam}
            onClearEmotion={() => setParams({ e: null })}
            onClearFactor={() => setParams({ f: null })}
          />
        </div>
      </div>

      <RecordFlow entries={entries} changePoints={changePoints} />
    </div>
  );
}

/** 예전 타임라인: 감정 구성·강도 곡선, 변화 구간, 주요 사건 (접어 둔다) */
function RecordFlow({ entries: latestFirst, changePoints }: { entries: EntryWithTags[]; changePoints: (ChangePoint & { reportId: string })[] }) {
  const [open, setOpen] = React.useState(false);
  const data: TimelineEntry[] = React.useMemo(
    () =>
      [...latestFirst]
        .reverse()
        .filter((e) => !e.risk_flag)
        .map((e) => {
          const tags = e.entry_tags;
          const intensity = tags.find((t) => t.kind === "intensity")?.value;
          return {
            id: e.id,
            date: e.entry_date,
            emotions: tags.filter((t) => t.kind === "emotion").map((t) => t.value),
            intensity: intensity ? Number(intensity) : null,
            events: tags.filter((t) => t.kind === "event").map((t) => t.value),
            stressor: tags.find((t) => t.kind === "stressor")?.value ?? null,
            snippet: truncate(e.content, 100),
          };
        }),
    [latestFirst],
  );
  const major = data.filter((d) => (d.intensity ?? 0) >= 4).slice(-12).reverse();

  return (
    <section className="space-y-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between rounded-lg border border-border bg-surface px-4 py-3 text-left transition-colors hover:bg-surface-2/60"
      >
        <span>
          <span className="block text-heading font-semibold">기록 흐름</span>
          <span className="text-caption text-muted">감정 구성·강도 곡선, 리포트가 찾은 변화 구간, 강도 높았던 날</span>
        </span>
        <ChevronDown className={cn("size-5 text-subtle transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="grid gap-6 lg:grid-cols-5">
          <Card className="lg:col-span-3">
            <CardBody>
              <TimelineCharts entries={data} changePoints={changePoints} />
            </CardBody>
          </Card>

          <div className="space-y-6 lg:col-span-2">
            <Card>
              <CardHeader title="변화 구간" description="리포트가 찾은 전환점" />
              <CardBody className="pt-3">
                {changePoints.length === 0 ? (
                  <p className="text-caption text-muted">
                    리포트를 생성하면 변화 구간이 여기에 표시됩니다.{" "}
                    <Link href="/reports" className="text-accent underline-offset-2 hover:underline">리포트로</Link>
                  </p>
                ) : (
                  <ol className="relative space-y-4 border-l border-border pl-5">
                    {changePoints.map((cp) => (
                      <li key={cp.date} className="relative">
                        <span className="absolute -left-[26px] top-1.5 flex size-3 items-center justify-center rounded-full bg-accent ring-4 ring-surface">
                          <Flag className="size-2 text-accent-foreground" />
                        </span>
                        <Link href={`/reports/${cp.reportId}`} className="block">
                          <p className="text-caption font-semibold text-accent">{formatDateKo(cp.date, "yyyy년 M월 d일")}</p>
                          <p className="text-body text-foreground/90">{cp.description}</p>
                        </Link>
                      </li>
                    ))}
                  </ol>
                )}
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="주요 사건" description="감정 강도 4 이상이었던 날" />
              <CardBody className="pt-3">
                {major.length === 0 ? (
                  <p className="text-caption text-muted">강도 높은 기록이 아직 없습니다.</p>
                ) : (
                  <ul className="space-y-1">
                    {major.map((d) => {
                      const dominant = d.emotions[0] as Emotion | undefined;
                      return (
                        <li key={d.id}>
                          <Link href={`/entries/${d.id}`} className="flex gap-3 rounded-md px-2 py-2 transition-colors hover:bg-surface-2">
                            <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: dominant ? EMOTION_META[dominant].color : "var(--border-strong)" }} />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5 text-caption">
                                <span className="font-medium">{formatDateKo(d.date, "M월 d일")}</span>
                                <span className="inline-flex items-center gap-0.5 text-subtle"><Zap className="size-3" />{d.intensity}</span>
                                {d.events.map((ev) => <Badge key={ev}>{ev}</Badge>)}
                              </div>
                              <p className="mt-0.5 line-clamp-2 text-caption text-muted">{d.snippet}</p>
                            </div>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardBody>
            </Card>
          </div>
        </div>
      )}
    </section>
  );
}

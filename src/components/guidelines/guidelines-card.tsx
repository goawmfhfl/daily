"use client";

import * as React from "react";
import Link from "next/link";
import { Check, X, Sparkles, RefreshCw, ArrowRight, Plus, AlertTriangle, Minus, ChevronDown } from "lucide-react";
import { PERIODS } from "@/lib/constants";
import { cn, formatDateKo } from "@/lib/utils";
import {
  CHANGE_LABEL,
  KIND_LABEL,
  LEVEL_LABEL,
  deriveGuidelines,
  latestChanges,
  orderRuns,
  type GuidelineEventRow,
  type GuidelineKind,
  type GuidelineView,
  type GuidelinesData,
} from "@/lib/guidelines";
import type { ReportRow } from "@/lib/types";
import { useGuidelines, useRebuildGuidelines } from "@/lib/query/hooks";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";

/** 최근 리포트 몇 개까지 점으로 보여 줄지 */
const TRAIL = 6;

/** "12월 6일~12일", 달이 다르면 "11월 30일~12월 6일" */
export function rangeKo(start: string, end: string) {
  if (start === end) return formatDateKo(start, "M월 d일");
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  return `${formatDateKo(start, "M월 d일")}~${formatDateKo(end, sameMonth ? "d일" : "M월 d일")}`;
}

const periodLabel = (r: ReportRow | undefined) => (r ? (PERIODS.find((p) => p.key === r.period_key)?.label ?? "") : "");

/**
 * 대시보드 "나에게 맞는 행동 지침": 리포트를 만들 때마다 고쳐 쓰는 권하는/피해야 할 행동 (docs/behavior-guidelines.md)
 */
export function GuidelinesCard({ reports }: { reports: ReportRow[] }) {
  const q = useGuidelines();
  if (q.isError) {
    return (
      <Card>
        <CardHeader title="나에게 맞는 행동 지침" />
        <CardBody className="pt-3">
          <p className="text-caption text-muted">
            지침을 불러오지 못했습니다.{" "}
            <button type="button" className="font-medium text-accent hover:underline" onClick={() => void q.refetch()}>
              다시 시도
            </button>
          </p>
        </CardBody>
      </Card>
    );
  }
  if (!q.data) {
    return (
      <Card>
        <CardHeader title="나에게 맞는 행동 지침" />
        <CardBody className="grid gap-3 pt-4 sm:grid-cols-2">
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
        </CardBody>
      </Card>
    );
  }
  return <Guidelines data={q.data} reports={reports} />;
}

function Guidelines({ data, reports }: { data: GuidelinesData; reports: ReportRow[] }) {
  const toast = useToast();
  const rebuild = useRebuildGuidelines();
  const views = React.useMemo(() => deriveGuidelines(data), [data]);
  const runs = React.useMemo(() => orderRuns(data.runs), [data.runs]);
  const recent = React.useMemo(() => latestChanges(data, views), [data, views]);
  const reportById = React.useMemo(() => new Map(reports.map((r) => [r.id, r])), [reports]);

  const covered = new Set(data.runs.map((r) => r.report_id));
  const uncovered = reports.filter((r) => !covered.has(r.id)).length;
  const active = views.filter((v) => v.status === "active");
  const retired = views.filter((v) => v.status === "retired");
  const lastRuns = runs.slice(-TRAIL).map((r) => r.report_id);

  function run() {
    if (runs.length && !window.confirm("지금 지침을 지우고 지난 리포트 전부로 다시 묶을까요? 리포트별 점검 기록도 새로 만들어집니다.")) return;
    rebuild.mutate(undefined, {
      onSuccess: () => toast.push({ tone: "success", title: "행동 지침을 정리했습니다" }),
      onError: (e) =>
        toast.push({ tone: "error", title: "지침 정리 실패", description: e instanceof Error ? e.message : undefined }),
    });
  }

  return (
    <Card>
      <CardHeader
        title="나에게 맞는 행동 지침"
        description={
          runs.length
            ? `리포트를 만들 때마다 기록을 근거로 고쳐 씁니다 · 리포트 ${runs.length}개 반영`
            : "리포트를 만들 때마다 권하는 행동과 피해야 할 행동이 여기 쌓이고, 다음 리포트가 이 지침을 이어 다듬습니다."
        }
        action={
          runs.length > 0 && uncovered === 0 ? (
            <Button variant="ghost" size="sm" onClick={run} loading={rebuild.isPending} aria-label="지난 리포트로 다시 정리">
              {!rebuild.isPending && <RefreshCw className="size-3.5" />}
              <span className="hidden sm:inline">다시 정리</span>
            </Button>
          ) : null
        }
      />
      <CardBody className="space-y-5 pt-4">
        {uncovered > 0 && (
          <div className="flex flex-col gap-3 rounded-lg border border-accent/25 bg-accent-soft/60 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-caption leading-relaxed text-foreground/85">
              {runs.length
                ? `아직 지침에 넣지 않은 리포트가 ${uncovered}개 있어요. 지난 리포트 전부로 다시 묶습니다.`
                : `지난 리포트 ${uncovered}개의 권하는 행동과 피해야 할 행동을 같은 행동끼리 묶어 첫 지침을 만듭니다.`}
            </p>
            <Button variant="accent" size="sm" onClick={run} loading={rebuild.isPending} className="shrink-0">
              {!rebuild.isPending && <Sparkles className="size-3.5" />}
              지난 리포트로 지침 만들기
            </Button>
          </div>
        )}

        {reports.length === 0 && !active.length ? (
          <p className="text-caption text-muted">
            아직 리포트가 없습니다.{" "}
            <Link href="/reports" className="font-medium text-accent hover:underline">
              리포트를 만들면
            </Link>{" "}
            기록에서 도움이 된 행동과 피하면 좋을 행동이 쌓이기 시작합니다.
          </p>
        ) : null}

        {recent && recent.changes.length > 0 && <RecentChanges recent={recent} report={reportById.get(recent.run.report_id)} />}

        {active.length > 0 && (
          <div className="grid gap-3 lg:grid-cols-2">
            {(["do", "avoid"] as const).map((kind) => (
              <KindColumn
                key={kind}
                kind={kind}
                items={active.filter((v) => v.kind === kind)}
                lastRuns={lastRuns}
                reportById={reportById}
              />
            ))}
          </div>
        )}

        {retired.length > 0 && (
          <details className="group rounded-lg bg-surface-2/60 px-4 py-2.5">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 text-caption font-medium text-muted hover:text-foreground">
              <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" />
              정리한 지침 {retired.length}개
            </summary>
            <ul className="mt-2.5 space-y-2 pb-1">
              {retired.map((v) => (
                <li key={v.id} className="text-caption">
                  <span className={cn("mr-1.5 font-semibold", v.kind === "do" ? "text-success" : "text-danger")}>
                    {v.kind === "do" ? "계속" : "피함"}
                  </span>
                  <span className="text-foreground/80">{v.action}</span>
                  {v.retired_reason && <span className="text-subtle"> — {v.retired_reason}</span>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </CardBody>
    </Card>
  );
}

function RecentChanges({
  recent,
  report,
}: {
  recent: NonNullable<ReturnType<typeof latestChanges>>;
  report: ReportRow | undefined;
}) {
  const pick = (...changes: GuidelineEventRow["change"][]) => recent.changes.filter((c) => changes.includes(c.event.change));
  const added = pick("new", "revived");
  const again = pick("confirmed");
  const shaky = pick("contradicted");
  const gone = pick("retired");
  const label = periodLabel(report);
  const head = `${rangeKo(recent.run.period_start, recent.run.period_end)}${label ? ` · ${label}` : ""} 리포트에서`;

  return (
    <section className="rounded-lg border border-border px-4 py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-caption font-semibold text-foreground">최근 바뀐 점</h4>
        {report ? (
          <Link href={`/reports/${report.id}`} className="inline-flex items-center gap-1 text-micro text-muted hover:text-foreground">
            {head} <ArrowRight className="size-3" />
          </Link>
        ) : (
          <span className="text-micro text-muted">{head}</span>
        )}
      </div>
      <ul className="mt-2.5 space-y-1.5 text-caption">
        {added.map(({ event, guideline }) => (
          <ChangeLine key={event.id} icon={<Plus className="size-3" strokeWidth={3} />} tone="accent" kind={guideline.kind}>
            <span className="font-medium">{guideline.action}</span>
            <span className="text-subtle"> · {event.change === "revived" ? "다시 꺼냄" : "새 지침"}</span>
          </ChangeLine>
        ))}
        {again.length > 0 && (
          <ChangeLine icon={<Check className="size-3" strokeWidth={3} />} tone="success">
            <span className="font-medium">다시 확인 {again.length}개</span>
            <span className="text-muted">
              {" "}
              · {again.slice(0, 3).map((c) => c.guideline.action).join(" / ")}
              {again.length > 3 ? ` 외 ${again.length - 3}개` : ""}
            </span>
          </ChangeLine>
        )}
        {shaky.map(({ event, guideline }) => (
          <ChangeLine key={event.id} icon={<AlertTriangle className="size-3" />} tone="warning" kind={guideline.kind}>
            <span className="font-medium">{guideline.action}</span>
            <span className="text-muted"> · 반대 근거{event.note ? `: ${event.note}` : ""}</span>
          </ChangeLine>
        ))}
        {gone.map(({ event, guideline }) => (
          <ChangeLine key={event.id} icon={<Minus className="size-3" strokeWidth={3} />} tone="neutral" kind={guideline.kind}>
            <span className="text-foreground/75">{guideline.action}</span>
            <span className="text-subtle"> · 정리{event.note ? `: ${event.note}` : ""}</span>
          </ChangeLine>
        ))}
      </ul>
    </section>
  );
}

function ChangeLine({
  icon,
  tone,
  kind,
  children,
}: {
  icon: React.ReactNode;
  tone: "accent" | "success" | "warning" | "neutral";
  kind?: GuidelineKind;
  children: React.ReactNode;
}) {
  const toneCls = {
    accent: "bg-accent-soft text-accent",
    success: "bg-success-soft text-success",
    warning: "bg-warning-soft text-warning",
    neutral: "bg-surface-3 text-muted",
  }[tone];
  return (
    <li className="flex gap-2">
      <span className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full", toneCls)}>{icon}</span>
      <p className="min-w-0 leading-relaxed">
        {kind && (
          <span className={cn("mr-1 text-micro font-semibold", kind === "do" ? "text-success" : "text-danger")}>
            {kind === "do" ? "계속" : "피함"}
          </span>
        )}
        {children}
      </p>
    </li>
  );
}

function KindColumn({
  kind,
  items,
  lastRuns,
  reportById,
}: {
  kind: GuidelineKind;
  items: GuidelineView[];
  lastRuns: string[];
  reportById: Map<string, ReportRow>;
}) {
  const Icon = kind === "do" ? Check : X;
  return (
    <section className="rounded-lg border border-border px-4 py-3.5">
      <h4 className={cn("flex items-center gap-2 text-caption font-semibold", kind === "do" ? "text-success" : "text-danger")}>
        <span className={cn("flex size-5 items-center justify-center rounded-full", kind === "do" ? "bg-success-soft" : "bg-danger-soft")}>
          <Icon className="size-3" strokeWidth={3} />
        </span>
        {KIND_LABEL[kind]}
        <span className="font-normal text-subtle">{items.length}</span>
      </h4>
      {items.length === 0 ? (
        <p className="mt-2 text-caption text-subtle">아직 없습니다</p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {items.map((v) => (
            <GuidelineItem key={v.id} v={v} lastRuns={lastRuns} reportById={reportById} />
          ))}
        </ul>
      )}
    </section>
  );
}

const LEVEL_TONE = { settled: "accent", again: "neutral", new: "neutral" } as const;

function GuidelineItem({
  v,
  lastRuns,
  reportById,
}: {
  v: GuidelineView;
  lastRuns: string[];
  reportById: Map<string, ReportRow>;
}) {
  const byReport = new Map(v.events.map((e) => [e.report_id, e]));
  const trail = lastRuns.map((id) => byReport.get(id)?.change ?? null);
  const hits = trail.filter((c) => c === "new" || c === "confirmed" || c === "revived").length;

  return (
    <li>
      <details className="group py-2.5">
        <summary className="flex cursor-pointer list-none items-start gap-2.5">
          <div className="min-w-0 flex-1">
            <p className="text-body font-medium leading-snug">{v.action}</p>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-micro text-subtle">
              <Badge tone={LEVEL_TONE[v.level]}>{LEVEL_LABEL[v.level]}</Badge>
              {v.shaky && <Badge tone="warning">흔들림</Badge>}
              <span>
                확인 {v.supports}번{v.lastSupport ? ` · 최근 ${formatDateKo(v.lastSupport, "M월 d일")}` : ""}
              </span>
              {trail.length > 1 && (
                <span
                  className="inline-flex items-center gap-[3px]"
                  role="img"
                  aria-label={`최근 리포트 ${trail.length}개 중 ${hits}번 확인`}
                  title={`최근 리포트 ${trail.length}개 중 ${hits}번 확인`}
                >
                  {trail.map((c, i) => (
                    <span
                      key={i}
                      className={cn(
                        "size-1.5 rounded-full",
                        c === "new" || c === "confirmed" || c === "revived"
                          ? v.kind === "do"
                            ? "bg-success"
                            : "bg-danger"
                          : c === "contradicted"
                            ? "bg-warning"
                            : "bg-border-strong",
                      )}
                    />
                  ))}
                </span>
              )}
            </div>
          </div>
          <ChevronDown className="mt-1 size-3.5 shrink-0 text-subtle transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-2.5 space-y-2.5 pl-0.5">
          {v.why && <p className="text-caption leading-relaxed text-muted">{v.why}</p>}
          <ol className="space-y-1.5 border-l border-border pl-3">
            {[...v.events].reverse().map((e) => {
              const r = reportById.get(e.report_id);
              return (
                <li key={e.id} className="text-micro leading-relaxed">
                  <span className="font-semibold text-foreground/80">{rangeKo(e.period_start, e.period_end)}</span>
                  <span className={cn("ml-1.5", e.change === "contradicted" ? "text-warning" : e.change === "retired" ? "text-subtle" : "text-accent")}>
                    {CHANGE_LABEL[e.change]}
                  </span>
                  {e.note && <span className="text-muted"> · {e.note}</span>}
                  {e.action !== v.action && <span className="block text-subtle">그때 문구: {e.action}</span>}
                  {r && (
                    <Link href={`/reports/${r.id}`} className="ml-1 text-subtle underline-offset-2 hover:text-foreground hover:underline">
                      {periodLabel(r)} 리포트
                    </Link>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </details>
    </li>
  );
}

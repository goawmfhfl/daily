"use client";

import * as React from "react";
import { RefreshCw, Sparkles, X } from "lucide-react";
import type { EntrySummary, EntryWithTags } from "@/lib/types";
import {
  useBackfillSummaries,
  useMe,
  useSummarizeEntry,
  useSummaryBackfillState,
} from "@/lib/query/hooks";
import { usePrefRaw, writePref } from "@/lib/local-pref";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

/** 모눈종이 배경 (브랜드 '관찰 노트') */
const GRID: React.CSSProperties = {
  backgroundImage:
    "linear-gradient(var(--grid) 1px, transparent 1px), linear-gradient(90deg, var(--grid) 1px, transparent 1px)",
  backgroundSize: "18px 18px",
  backgroundPosition: "-1px -1px",
};

/** 형광펜으로 그은 듯 글자 아래쪽 절반에만 형광 배경 */
const HIGHLIGHT: React.CSSProperties = {
  backgroundImage: "linear-gradient(transparent 56%, var(--hi-soft) 56%)",
};

/** 제목 한 줄 + 번호 붙은 요점 */
export function SummaryView({ summary, size = "md" }: { summary: EntrySummary; size?: "sm" | "md" }) {
  const sm = size === "sm";
  return (
    <div>
      <p
        className={cn("font-serif font-semibold text-foreground", sm ? "text-[1.0625rem]" : "text-[1.25rem]")}
        style={{ lineHeight: 1.5 }}
      >
        <span className="px-0.5 [box-decoration-break:clone]" style={HIGHLIGHT}>
          {summary.title}
        </span>
      </p>
      {summary.points.length > 0 && (
        <ol className={cn(sm ? "mt-2 space-y-1" : "mt-3 space-y-1.5")}>
          {summary.points.map((p, i) => (
            <li
              key={i}
              className={cn("flex gap-3 text-foreground/85", sm ? "text-caption" : "text-body")}
              style={{ lineHeight: 1.65 }}
            >
              <span className="w-3.5 shrink-0 pt-px text-right font-num text-[0.8em] text-subtle" aria-hidden>
                {i + 1}
              </span>
              <span className="min-w-0">{p}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function SummaryLabel({ children }: { children?: React.ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-micro font-semibold text-muted">
      핵심 요약
      <span className="rounded-sm border border-border px-1 font-num text-[0.625rem] font-medium leading-4 text-subtle">
        AI
      </span>
      {children}
    </p>
  );
}

function SummarySkeleton() {
  return (
    <div className="space-y-2.5 pt-1" aria-hidden>
      <div className="h-5 w-3/5 animate-pulse-soft rounded bg-surface-3" />
      <div className="h-3.5 w-4/5 animate-pulse-soft rounded bg-surface-3" />
      <div className="h-3.5 w-2/3 animate-pulse-soft rounded bg-surface-3" />
    </div>
  );
}

/**
 * 기록 상세 위쪽의 핵심 요약.
 * 요약이 없으면 "요약 만들기", 있으면 "다시 요약". 본문을 고쳐 저장하는 동안(refreshing)은 다시 만드는 중으로 보인다.
 */
export function EntrySummaryPanel({ entry, refreshing }: { entry: EntryWithTags; refreshing?: boolean }) {
  const toast = useToast();
  const me = useMe();
  const summarize = useSummarizeEntry(entry.id);
  const summary = entry.summary ?? null;
  const aiAvailable = me.data?.aiAvailable ?? true;
  const busy = summarize.isPending || !!refreshing;

  // 분석에서 뺀 기록은 요약하지 않는다
  if (entry.risk_flag) return null;
  if (!summary && !busy && !aiAvailable) return null;

  function run() {
    summarize.mutate(undefined, {
      onError: (e) => toast.push({ tone: "error", title: "요약하지 못했어요", description: e.message }),
    });
  }

  if (!summary && !busy) {
    return (
      <section
        aria-label="핵심 요약"
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-border-strong px-4 py-3"
      >
        <p className="text-caption text-muted">
          아직 핵심 요약이 없어요. 요약해 두면 기록 목록에서도 무슨 내용인지 바로 보여요.
        </p>
        <Button size="sm" variant="secondary" onClick={run}>
          <Sparkles className="size-3.5" /> 요약 만들기
        </Button>
      </section>
    );
  }

  return (
    <section
      aria-label="핵심 요약"
      aria-busy={busy}
      className="surface-card relative overflow-hidden px-5 pb-5 pt-4"
      style={GRID}
    >
      <div className="flex items-center justify-between gap-3">
        <SummaryLabel>
          {busy && <span className="font-normal text-subtle">{summary ? "· 다시 요약하는 중…" : "· 요약하는 중…"}</span>}
        </SummaryLabel>
        {aiAvailable && (
          <Button
            variant="ghost"
            size="sm"
            onClick={run}
            disabled={busy}
            className="-mr-2 h-7 px-2 text-micro"
          >
            <RefreshCw className={cn("size-3", busy && "animate-spin")} /> 다시 요약
          </Button>
        )}
      </div>
      <div className={cn("mt-2 transition-opacity", busy && summary && "opacity-45")}>
        {summary ? <SummaryView summary={summary} /> : <SummarySkeleton />}
      </div>
    </section>
  );
}

const HIDE_KEY = "daily:summary-backfill-hidden";

/** 기록 목록 위: 요약이 없는 지난 기록을 한 번에 요약하기 (누를 때만 시작) */
export function SummaryBackfillBar({ entries }: { entries: EntryWithTags[] }) {
  const me = useMe();
  const backfill = useBackfillSummaries();
  const state = useSummaryBackfillState();
  const hidden = usePrefRaw(HIDE_KEY) === "1";
  const missing = React.useMemo(() => entries.filter((e) => !e.summary && !e.risk_flag).length, [entries]);
  const running = state?.status === "pending";

  if (!me.data?.aiAvailable) return null;
  if (!running && (missing === 0 || hidden)) return null;

  const total = Math.max(state?.total ?? missing, missing);
  const done = Math.max(0, total - missing);
  const stopped = !running && state?.status === "error";
  const start = () => backfill.mutate({ total: missing });

  return (
    <div className="rounded-lg border border-border bg-surface px-4 py-3" role="status" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <p className="flex min-w-0 items-start gap-2 text-caption">
          <Sparkles className="mt-0.5 size-3.5 shrink-0 text-accent" />
          <span>
            {running ? (
              <>
                지난 기록을 요약하고 있어요 · <span className="font-num">{done}/{total}</span>
              </>
            ) : stopped ? (
              `요약하다 멈췄어요 (${state?.error}). ${missing}개 남았어요.`
            ) : (
              <>
                요약이 없는 지난 기록이 <b className="font-semibold">{missing}개</b> 있어요. 한 번에 요약해 두면
                목록에서 무슨 내용인지 바로 보여요.
              </>
            )}
          </span>
        </p>
        {!running && (
          <div className="flex shrink-0 items-center gap-1">
            <Button size="sm" variant="secondary" onClick={start}>
              {stopped ? <RefreshCw className="size-3.5" /> : <Sparkles className="size-3.5" />}
              {stopped ? "다시 시도" : "요약 만들기"}
            </Button>
            <button
              type="button"
              onClick={() => writePref(HIDE_KEY, "1")}
              aria-label="이 안내 숨기기"
              title="숨기기 (기록 상세에서 하나씩 요약할 수 있어요)"
              className="inline-flex size-8 items-center justify-center rounded-full text-subtle hover:bg-surface-2 hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          </div>
        )}
      </div>
      {running && (
        <>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-500"
              style={{ width: `${total ? Math.max(4, (done / total) * 100) : 4}%` }}
            />
          </div>
          <p className="mt-1.5 text-micro text-subtle">다른 화면으로 가도 계속 요약해요.</p>
        </>
      )}
    </div>
  );
}

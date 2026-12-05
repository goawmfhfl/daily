"use client";

import * as React from "react";
import Link from "next/link";
import { RefreshCw, Sparkles } from "lucide-react";
import { formatDateKo } from "@/lib/utils";
import { emotionColor } from "@/components/charts/chart-shared";
import { useGeneratePeriodInsight, usePeriodInsight } from "@/lib/query/hooks";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { PeriodStats } from "@/lib/emotion-timeline";

/** 기간 한눈에: 감정 띠 + AI 이야기 + 지난 기간보다 달라진 감정 */
export function PeriodOverview({
  stats,
  title,
  unit,
  isCurrent,
  deltas,
  canWrite,
  onEmotion,
}: {
  stats: PeriodStats;
  title: string;
  unit: string;
  /** 진행 중인 기간이면 이야기는 버튼으로만 */
  isCurrent: boolean;
  deltas: { emotion: string; delta: number }[];
  /** 요인을 다 읽었는지 (아직 읽는 중이면 자동으로 쓰지 않는다) */
  canWrite: boolean;
  onEmotion: (e: string) => void;
}) {
  const sum = stats.emotions.reduce((a, e) => a + e.count, 0);

  return (
    <Card>
      <CardHeader title={title} description={`기록 ${stats.entries.length}개${stats.comparable ? ` · 지난${unit} ${stats.prevEntryCount}개` : ""}`} />
      <CardBody className="space-y-4 pt-4">
        {sum === 0 ? (
          <p className="text-caption text-muted">
            {stats.entries.length === 0 ? `이 ${unit}엔 기록이 없어요.` : `이 ${unit}엔 감정 태그가 붙은 기록이 없어요.`}
          </p>
        ) : (
          <div className="flex h-7 w-full gap-0.5 overflow-hidden rounded-md">
            {stats.emotions.map((e) => (
              <button
                key={e.emotion}
                type="button"
                className="h-full transition-opacity hover:opacity-80"
                style={{ width: `${(e.count / sum) * 100}%`, background: emotionColor(e.emotion) }}
                title={`${e.emotion} ${e.count}`}
                aria-label={`${e.emotion} ${e.count}번, 요인 보기`}
                onClick={() => onEmotion(e.emotion)}
              />
            ))}
          </div>
        )}

        {stats.entries.length > 0 && <PeriodStory stats={stats} unit={unit} isCurrent={isCurrent} canWrite={canWrite} />}

        {deltas.length > 0 && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-muted">
            <span>지난{unit}보다</span>
            {deltas.map((d) => (
              <span key={d.emotion} className="inline-flex items-center gap-1 tabular">
                <span className="size-2 rounded-full" style={{ background: emotionColor(d.emotion) }} />
                <span className="text-foreground">{d.emotion}</span> {d.delta > 0 ? `+${d.delta}` : `−${-d.delta}`}
              </span>
            ))}
          </p>
        )}
      </CardBody>
    </Card>
  );
}

function PeriodStory({ stats, unit, isCurrent, canWrite }: { stats: PeriodStats; unit: string; isCurrent: boolean; canWrite: boolean }) {
  const query = usePeriodInsight(stats.kind, stats.start, true);
  const generate = useGeneratePeriodInsight();
  const data = query.data;
  const writing = generate.isPending && generate.variables?.start === stats.start && generate.variables?.period === stats.kind;
  const failed = generate.isError && generate.variables?.start === stats.start;

  // 끝난 기간은 처음 열 때 한 번 자동으로 쓴다 (요인을 다 읽은 뒤에)
  const auto = React.useRef(new Set<string>());
  const key = `${stats.kind}:${stats.start}`;
  React.useEffect(() => {
    if (isCurrent || !canWrite || data?.status !== "none" || auto.current.has(key)) return;
    auto.current.add(key);
    generate.mutate({ period: stats.kind, start: stats.start });
  }, [isCurrent, canWrite, data?.status, key, generate, stats.kind, stats.start]);

  const write = () => generate.mutate({ period: stats.kind, start: stats.start });

  if (query.isPending) return <StoryShell><Skeleton /></StoryShell>;
  if (query.isError || !data || data.status === "no_ai") return null;

  if (writing) {
    return (
      <StoryShell>
        <p className="text-caption text-muted">이 {unit}의 요인을 읽고 이야기를 쓰는 중이에요…</p>
        <Skeleton />
      </StoryShell>
    );
  }

  if (data.status === "few") {
    return (
      <p className="text-caption text-muted">
        기록이 {data.min}개 넘으면 이 {unit} 이야기를 써 드려요. (지금 {data.count}개)
      </p>
    );
  }

  if (data.status === "none") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed border-border px-3 py-2.5">
        <p className="text-caption text-muted">
          {failed
            ? "이야기를 쓰지 못했어요."
            : isCurrent
              ? `아직 진행 중인 ${unit}이에요. 지금까지 기록으로 써 볼까요?`
              : canWrite
                ? `이 ${unit} 이야기를 준비하고 있어요.`
                : "기록을 다 읽고 나면 이야기를 써 드릴게요."}
        </p>
        {(isCurrent || failed) && (
          <Button variant="ghost" size="sm" onClick={write} disabled={!canWrite}>
            <Sparkles className="size-3.5" /> {failed ? "다시 시도" : "이야기 쓰기"}
          </Button>
        )}
      </div>
    );
  }

  const c = data.insight.content_json;
  return (
    <div className="space-y-3">
      <StoryShell>
        <p className="text-body leading-relaxed">{c.overview}</p>
        {c.emotions.length > 0 && (
          <ul className="mt-2 space-y-1">
            {c.emotions.map((e) => (
              <li key={e.emotion} className="flex gap-2 text-caption leading-relaxed text-muted">
                <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: emotionColor(e.emotion) }} />
                <span>{e.line}</span>
              </li>
            ))}
          </ul>
        )}
      </StoryShell>

      {c.findings.length > 0 && (
        <div>
          <p className="text-micro font-semibold text-subtle">이 {unit} 발견</p>
          <ul className="mt-1.5 space-y-2.5">
            {c.findings.map((f, i) => (
              <li key={i} className="text-caption leading-relaxed">
                <p>{f.text}</p>
                {f.evidence.map((ev) => (
                  <Link
                    key={ev.entry_id + ev.quote}
                    href={`/entries/${ev.entry_id}`}
                    className="mt-1 block border-l-2 border-border pl-3 text-muted hover:border-accent hover:text-foreground"
                  >
                    “{ev.quote}” <span className="text-subtle">· {formatDateKo(ev.date, "M/d")}</span>
                  </Link>
                ))}
              </li>
            ))}
          </ul>
        </div>
      )}

      {data.stale && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-caption text-muted">
          <span>이야기를 쓴 뒤로 기록이 바뀌었어요.</span>
          <Button variant="ghost" size="sm" onClick={write} disabled={!canWrite}>
            <RefreshCw className="size-3.5" /> 새 기록 반영해서 다시 쓰기
          </Button>
        </div>
      )}
    </div>
  );
}

function StoryShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2.5 rounded-md bg-surface-2/60 px-3 py-3">
      <Sparkles className="mt-1 size-3.5 shrink-0 text-accent" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="mt-1 space-y-2" aria-busy>
      <div className="h-3 w-4/5 animate-pulse-soft rounded bg-surface-3" />
      <div className="h-3 w-3/5 animate-pulse-soft rounded bg-surface-3" />
    </div>
  );
}

"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { emotionColor } from "@/components/charts/chart-shared";
import { Segmented } from "@/components/ui/segmented";
import { Button } from "@/components/ui/button";
import { periodLabel, relativePeriodName, shiftPeriod, type StripCell } from "@/lib/emotion-timeline";
import type { PeriodKind } from "@/lib/types";

/** 주/월 고르기 + 앞뒤 이동 + 최근 기간 띠 (칸마다 감정 비율) */
export function PeriodNav({
  kind,
  start,
  current,
  today,
  strip,
  flagged,
  onKind,
  onPick,
}: {
  kind: PeriodKind;
  start: string;
  current: string;
  today: string;
  strip: StripCell[];
  /** 리포트가 찾은 변화 구간이 들어 있는 기간 */
  flagged: Set<string>;
  onKind: (k: PeriodKind) => void;
  onPick: (start: string) => void;
}) {
  const rel = relativePeriodName(start, kind, today);
  const scroller = React.useRef<HTMLDivElement>(null);

  // 고른 칸이 보이게 (처음엔 맨 오른쪽 = 지금)
  React.useEffect(() => {
    const el = scroller.current?.querySelector<HTMLElement>(`[data-start="${start}"]`);
    el?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [start, kind]);

  const max = Math.max(1, ...strip.map((c) => c.emotions.reduce((a, e) => a + e.count, 0)));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Segmented<PeriodKind>
          size="sm"
          value={kind}
          onChange={onKind}
          options={[
            { value: "week", label: "주" },
            { value: "month", label: "월" },
          ]}
        />
        <div className="flex items-center gap-0.5">
          <Button variant="ghost" size="icon" aria-label={kind === "week" ? "이전 주" : "이전 달"} onClick={() => onPick(shiftPeriod(start, kind, -1))}>
            <ChevronLeft className="size-4" />
          </Button>
          <span className="min-w-[7.5rem] text-center text-caption tabular">
            {periodLabel(start, kind)}
            {rel && <span className="ml-1 font-medium text-foreground">· {rel}</span>}
          </span>
          <Button
            variant="ghost"
            size="icon"
            aria-label={kind === "week" ? "다음 주" : "다음 달"}
            onClick={() => onPick(shiftPeriod(start, kind, 1))}
            disabled={start >= current}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </div>

      {strip.length > 1 && (
        <div ref={scroller} className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
          {strip.map((c) => {
            const total = c.emotions.reduce((a, e) => a + e.count, 0);
            const selected = c.start === start;
            return (
              <button
                key={c.start}
                type="button"
                data-start={c.start}
                onClick={() => onPick(c.start)}
                aria-pressed={selected}
                aria-label={`${periodLabel(c.start, kind)} 기록 ${c.count}개`}
                className={cn(
                  "relative flex w-12 shrink-0 flex-col items-center gap-1 rounded-md border px-1 pb-1 pt-1.5 transition-colors",
                  selected ? "border-foreground/60 bg-surface-2" : "border-border hover:border-border-strong",
                )}
              >
                {flagged.has(c.start) && (
                  <span className="absolute right-1 top-1 size-1.5 rounded-full bg-accent" aria-label="변화 구간" />
                )}
                <span className="flex h-9 w-5 flex-col-reverse overflow-hidden rounded-sm bg-surface-2">
                  {total > 0 && (
                    <span className="flex flex-col-reverse" style={{ height: `${Math.max(18, (total / max) * 100)}%` }}>
                      {c.emotions.map((e) => (
                        <span key={e.emotion} style={{ height: `${(e.count / total) * 100}%`, background: emotionColor(e.emotion) }} />
                      ))}
                    </span>
                  )}
                </span>
                <span className={cn("text-micro tabular", selected ? "font-semibold text-foreground" : "text-muted")}>
                  {periodLabel(c.start, kind, true)}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

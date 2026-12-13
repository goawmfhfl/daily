"use client";

import * as React from "react";
import { ImageOff } from "lucide-react";
import type { HskSetRow } from "@/lib/types";
import { HSK_SPEAK_TYPES, hskSpeakPartMeta, speakFrame, speakTypeByLabel, spokenSec, SPEAK_CHARS_PER_SEC } from "@/lib/hsk-speaking";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { mmss } from "./hsk-solve";

/* ───────── 사진 세 장 ───────── */

/** 사진 가장자리(흰 줄)를 조금 잘라 낸다 (한 칸의 비율) */
const INSET = 0.02;

/** 위아래로 붙은 한 장에서 i번째 사진만 보이게 (CSS 배경 위치) */
function panelStyle(url: string, i: number): React.CSSProperties {
  const w = 1 - 2 * INSET;
  const h = w / 3;
  return {
    backgroundImage: `url("${url}")`,
    backgroundSize: `${100 / w}% ${100 / h}%`,
    backgroundPosition: `50% ${((i + INSET) / (2 + 2 * INSET)) * 100}%`,
    backgroundRepeat: "no-repeat",
  };
}

/** 본인 확인 뒤 API 가 Storage 에서 내려 주는 사진을 한 번 받아 세 칸에 나눠 쓴다 */
function usePanelsUrl(setId: string) {
  const [state, setState] = React.useState<{ url: string | null; error: boolean }>({ url: null, error: false });
  React.useEffect(() => {
    let alive = true;
    let url: string | null = null;
    fetch(`/api/hsk/sets/${setId}/image`)
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        url = URL.createObjectURL(await r.blob());
        if (alive) setState({ url, error: false });
        else URL.revokeObjectURL(url);
      })
      .catch(() => alive && setState({ url: null, error: true }));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [setId]);
  return state;
}

/**
 * 말하기 2부분 사진 세 장: 교재처럼 ①은 위 가운데, ②③은 아래 왼쪽 · 오른쪽 (좁은 화면은 위아래로).
 * 한 장에 위아래로 찍은 것을 셋으로 잘라 보인다.
 */
export function PhotoPanels({ setId, className, compact }: { setId: string; className?: string; compact?: boolean }) {
  const { url, error } = usePanelsUrl(setId);
  const cell = (i: number) => (
    <figure key={i} className="relative aspect-[2/1] w-full overflow-hidden rounded-lg border border-border bg-surface-2">
      {error ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-micro text-subtle">
          <ImageOff className="size-4" /> 사진을 불러오지 못했어요
        </div>
      ) : url ? (
        <div role="img" aria-label={`사진 ${i + 1}`} className="absolute inset-0 animate-fade-in" style={panelStyle(url, i)} />
      ) : (
        <Skeleton className="absolute inset-0 rounded-none" />
      )}
      <span
        aria-hidden
        className="absolute left-1.5 top-1.5 flex size-6 items-center justify-center rounded-full border border-neutral-800 bg-white text-[0.75rem] font-semibold text-neutral-900 shadow-sm"
      >
        {i + 1}
      </span>
    </figure>
  );
  return (
    <div className={cn("grid gap-2", compact ? "grid-cols-3" : "grid-cols-1 sm:grid-cols-2", className)}>
      {compact ? (
        [0, 1, 2].map(cell)
      ) : (
        <>
          <div className="sm:col-span-2 sm:mx-auto sm:w-[calc(50%-0.25rem)]">{cell(0)}</div>
          {cell(1)}
          {cell(2)}
        </>
      )}
    </div>
  );
}

/* ───────── 머리 ───────── */

/**
 * 말하기 문제 머리: 급수 · 부분. 제목은 두지 않는다 (실제 시험지처럼).
 * 유형(이야기 · 의견 주장 …)은 내용을 짐작하게 하므로 답하는 동안은 숨기고 채점 뒤에만 보인다.
 */
export function SpeakingHeader({
  set,
  right,
  badge,
  showType,
}: {
  set: HskSetRow;
  right?: React.ReactNode;
  badge?: React.ReactNode;
  showType?: boolean;
}) {
  const meta = hskSpeakPartMeta(set.part);
  const type = set.speaking?.type ?? speakTypeByLabel(set.topic, set.part);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="accent">HSK {set.level}급</Badge>
          {showType && <Badge title={type ? HSK_SPEAK_TYPES[type].book : undefined}>{set.topic}</Badge>}
          {badge}
        </div>
        <h2 className="mt-1.5 text-title font-semibold tracking-tight">
          말하기 {meta.short} · {meta.label}
        </h2>
      </div>
      {right}
    </div>
  );
}

/* ───────── 말로 하면 얼마나 ───────── */

/**
 * 타이핑한 답을 말로 하면 얼마나 걸릴지 (1초에 2자쯤). 막대 끝은 답변 시간, 눈금은 권장 분량.
 * 답변 시간을 넘길 만큼 길면 알려 준다.
 */
export function SpokenMeter({ chars, min, answerSec }: { chars: number; min: number; answerSec: number }) {
  const full = answerSec * SPEAK_CHARS_PER_SEC;
  const pct = Math.min(100, (chars / full) * 100);
  const minPct = Math.min(100, (min / full) * 100);
  const sec = spokenSec(chars);
  const enough = chars >= min;
  const over = sec > answerSec;
  return (
    <div className="space-y-1.5">
      <div className="relative h-2 rounded-full bg-surface-2">
        <div
          className={cn("h-full rounded-full transition-[width]", over ? "bg-warning" : enough ? "bg-success" : "bg-accent")}
          style={{ width: `${pct}%` }}
        />
        <span aria-hidden className="absolute -top-0.5 h-3 w-0.5 rounded-full bg-foreground/40" style={{ left: `${minPct}%` }} />
      </div>
      <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-caption">
        <span className={cn("font-semibold tabular", over ? "text-warning" : enough ? "text-success" : "text-foreground")}>{chars}자</span>
        <span className="tabular text-muted">
          말로 약 {mmss(sec)} / 답변 시간 {mmss(answerSec)}
        </span>
        <span className="text-subtle">
          {over ? "· 시간 안에 다 말하기 어려울 수 있어요" : enough ? "· 권장 분량을 채웠어요" : `· 권장 ${min}자까지 ${min - chars}자 더`}
        </span>
      </p>
    </div>
  );
}

/* ───────── 답변 틀 ───────── */

/** 교재 STEP 2 답변 템플릿 + 전략 (부분 · 유형마다). 보는 것은 기록하지 않는다 */
export function FramePanel({ part, set }: { part: number; set: HskSetRow }) {
  const type = set.speaking?.type ?? speakTypeByLabel(set.topic, part);
  const frame = speakFrame(part, type);
  return (
    <div className="space-y-3 animate-fade-in">
      <ol className="divide-y divide-border overflow-hidden rounded-xl border border-border">
        {frame.lines.map((l) => (
          <li key={l.label} className="grid gap-x-3 gap-y-0.5 px-3 py-2.5 sm:grid-cols-[5.5rem_minmax(0,1fr)]">
            <span className="text-caption font-semibold text-accent">{l.label}</span>
            <div className="min-w-0">
              <p lang="zh-CN" className="text-body">
                {l.zh}
              </p>
              <p className="text-micro text-subtle">{l.ko}</p>
            </div>
          </li>
        ))}
      </ol>
      <ul className="space-y-1 text-caption text-muted">
        {frame.tips.map((t) => (
          <li key={t} className="flex gap-1.5">
            <span className="text-accent">·</span> {t}
          </li>
        ))}
      </ul>
    </div>
  );
}

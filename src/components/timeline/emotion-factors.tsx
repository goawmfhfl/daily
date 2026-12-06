"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, ListFilter, Sparkles } from "lucide-react";
import { FACTOR_KINDS, FACTOR_KIND_LABEL } from "@/lib/constants";
import { cn, formatDateKo, josa } from "@/lib/utils";
import { emotionColor } from "@/components/charts/chart-shared";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import type { EmotionStat, FactorStat, PeriodStats, Trend } from "@/lib/emotion-timeline";

export type FactorsState = "loading" | "error" | "no_ai" | "reading" | "ready";

/** 감정 칩 + "평온을 느낀 곳": 종류별 요인, 눌러서 근거 인용 → 기록 */
export function EmotionFactors({
  stats,
  emotion,
  onEmotion,
  activeFactor,
  onFilterFactor,
  state,
  unit,
}: {
  stats: PeriodStats;
  emotion: string | null;
  onEmotion: (e: string) => void;
  activeFactor: string | null;
  onFilterFactor: (entityId: string | null) => void;
  state: FactorsState;
  /** "주" / "달" */
  unit: string;
}) {
  const stat = stats.emotions.find((e) => e.emotion === emotion) ?? null;

  return (
    <Card>
      <CardHeader
        title={stat ? `${josa(stat.emotion, "을/를")} 느낀 곳` : "감정별 요인"}
        description="어떤 사람·상황·활동에서 그 감정을 느꼈는지, 기록 수로 셌어요"
      />
      <CardBody className="space-y-4 pt-4">
        <div className="flex flex-wrap gap-1.5">
          {stats.emotions.map((e) => (
            <Chip key={e.emotion} size="sm" color={emotionColor(e.emotion)} selected={e.emotion === emotion} onClick={() => onEmotion(e.emotion)}>
              {e.emotion} <span className="tabular text-subtle">{e.count}</span>
            </Chip>
          ))}
        </div>

        {!stat ? (
          <p className="text-caption text-muted">이 {unit}에는 감정 태그가 붙은 기록이 없어요.</p>
        ) : state === "loading" ? (
          <div className="space-y-2" aria-busy>
            <div className="h-3 w-3/5 animate-pulse-soft rounded bg-surface-3" />
            <div className="h-3 w-2/5 animate-pulse-soft rounded bg-surface-3" />
          </div>
        ) : state === "error" ? (
          <p className="text-caption text-muted">요인을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>
        ) : state === "no_ai" && stat.factors.length === 0 ? (
          <p className="text-caption text-muted">OPENAI_API_KEY 가 없어 요인을 찾을 수 없어요.</p>
        ) : (
          <FactorList key={`${stats.start}:${stat.emotion}`} stat={stat} unit={unit} reading={state === "reading"} activeFactor={activeFactor} onFilterFactor={onFilterFactor} />
        )}
      </CardBody>
    </Card>
  );
}

function FactorList({
  stat,
  unit,
  reading,
  activeFactor,
  onFilterFactor,
}: {
  stat: EmotionStat;
  unit: string;
  reading: boolean;
  activeFactor: string | null;
  onFilterFactor: (entityId: string | null) => void;
}) {
  // 감정을 바꾸면 부모가 key 로 새로 그려 펼침 상태가 처음으로 돌아간다
  const [open, setOpen] = React.useState<string | null>(null);
  const [showOnce, setShowOnce] = React.useState(false);

  const patterns = stat.factors.filter((f) => f.count >= 2);
  const once = stat.factors.filter((f) => f.count < 2);
  const max = Math.max(1, ...stat.factors.map((f) => f.count));
  // 감정이 적게 나온 기간은 패턴 대신 그 순간들을 그대로 보여 준다
  const few = stat.count <= 2;
  const onceOpen = showOnce || patterns.length === 0;

  const row = (f: FactorStat) => (
    <FactorRow
      key={f.entity.id}
      f={f}
      max={max}
      emotion={stat.emotion}
      open={open === f.entity.id}
      onToggle={() => setOpen((o) => (o === f.entity.id ? null : f.entity.id))}
      filtered={activeFactor === f.entity.id}
      onFilter={() => onFilterFactor(activeFactor === f.entity.id ? null : f.entity.id)}
    />
  );

  if (stat.factors.length === 0) {
    return (
      <p className="text-caption text-muted">
        {reading ? "기록을 읽고 요인을 찾는 중이에요…" : `이 ${unit}의 ${josa(stat.emotion, "은/는")} 기록에서 뚜렷한 이유를 찾지 못했어요.`}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {few && (
        <p className="rounded-md bg-surface-2/60 px-3 py-2 text-caption text-muted">
          이 {unit} {josa(stat.emotion, "은/는")} {stat.count}번이라 패턴이라 하긴 일러요. 그 순간들을 그대로 보여 드릴게요.
        </p>
      )}

      {patterns.length > 0 &&
        FACTOR_KINDS.map((k) => {
          const list = patterns.filter((f) => f.entity.kind === k);
          if (!list.length) return null;
          return (
            <section key={k}>
              <p className="mb-1 text-micro font-semibold text-subtle">{FACTOR_KIND_LABEL[k]}</p>
              <ul className="space-y-0.5">{list.map(row)}</ul>
            </section>
          );
        })}

      {once.length > 0 && (
        <section>
          {patterns.length > 0 && (
            <button
              type="button"
              onClick={() => setShowOnce((v) => !v)}
              aria-expanded={onceOpen}
              className="flex items-center gap-1 text-micro font-semibold text-subtle hover:text-foreground"
            >
              한 번 있었던 일 {once.length}
              <ChevronDown className={cn("size-3.5 transition-transform", onceOpen && "rotate-180")} />
            </button>
          )}
          {onceOpen && <ul className="mt-1 space-y-0.5">{once.map(row)}</ul>}
        </section>
      )}

      {reading && <p className="text-micro text-subtle">아직 읽는 중인 기록이 있어 숫자가 늘 수 있어요.</p>}
    </div>
  );
}

const TREND_LABEL: Record<Exclude<Trend, null>, string> = { new: "새로", up: "늘었어요", down: "줄었어요" };

function FactorRow({
  f,
  max,
  emotion,
  open,
  onToggle,
  filtered,
  onFilter,
}: {
  f: FactorStat;
  max: number;
  emotion: string;
  open: boolean;
  onToggle: () => void;
  filtered: boolean;
  onFilter: () => void;
}) {
  const color = emotionColor(emotion);
  return (
    <li className={cn("rounded-md", open && "bg-surface-2/50")}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-surface-2/60"
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-body font-medium">{f.entity.name}</span>
            {f.trend && (
              <span
                className={cn(
                  "shrink-0 rounded-full px-1.5 text-micro font-semibold",
                  f.trend === "down" ? "bg-surface-2 text-muted" : "text-foreground",
                )}
                style={f.trend === "down" ? undefined : { background: `color-mix(in oklab, ${color} 22%, transparent)` }}
              >
                {TREND_LABEL[f.trend]}
              </span>
            )}
          </span>
          <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface-2">
            <span className="block h-full rounded-full" style={{ width: `${(f.count / max) * 100}%`, background: color }} />
          </span>
        </span>
        <span className="shrink-0 text-caption tabular text-muted">{f.count}번</span>
        <ChevronDown className={cn("size-4 shrink-0 text-subtle transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="space-y-2 px-2 pb-3 pt-1">
          <ul className="space-y-1.5">
            {f.mentions.map((m) => (
              <li key={m.entryId + m.quote}>
                <Link
                  href={`/entries/${m.entryId}`}
                  className="block border-l-2 pl-3 text-caption text-muted transition-colors hover:text-foreground"
                  style={{ borderColor: color }}
                >
                  <span className="text-foreground/90">“{m.quote}”</span>
                  <span className="ml-1 whitespace-nowrap text-subtle">· {formatDateKo(m.date, "M/d (EEE)")}</span>
                  {m.label && <span className="mt-0.5 block text-micro text-subtle">{m.label}</span>}
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
            <button
              type="button"
              onClick={onFilter}
              className={cn("inline-flex items-center gap-1 text-caption hover:text-foreground", filtered ? "font-medium text-foreground" : "text-muted")}
            >
              <ListFilter className="size-3.5" /> {filtered ? "거르기 풀기" : "이 요인 기록만 보기"}
            </button>
            <Link href={`/dashboard/factors/${f.entity.id}`} className="inline-flex items-center gap-1 text-caption text-accent hover:underline">
              <Sparkles className="size-3.5" /> {f.entity.name} 전체 보기 <ArrowRight className="size-3" />
            </Link>
          </div>
        </div>
      )}
    </li>
  );
}

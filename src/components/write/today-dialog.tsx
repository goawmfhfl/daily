"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, CalendarClock, CornerDownRight, HeartHandshake, RefreshCw, Sparkles } from "lucide-react";
import type { UseQueryResult } from "@tanstack/react-query";
import { formatDateKo } from "@/lib/utils";
import { WEEKDAY_KO } from "@/lib/report-metrics";
import { TODAY_WINDOW_DAYS } from "@/lib/today-patterns";
import type { TodayContent, TodayItem, TodayResponse } from "@/lib/types";
import { useRegenerateToday } from "@/lib/query/hooks";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";

/**
 * "오늘의 나": 쌓인 기록에서 오늘(요일·시간대)에 반복되던 패턴과, 오늘 주의할 것 · 해 볼 것 (docs/today-message.md)
 */
export function TodayDialog({
  open,
  onClose,
  today,
  query,
}: {
  open: boolean;
  onClose: () => void;
  today: string;
  query: UseQueryResult<TodayResponse, Error>;
}) {
  const toast = useToast();
  const regenerate = useRegenerateToday();
  const data = query.data;

  function again() {
    regenerate.mutate(today, {
      onError: (e) => toast.push({ tone: "error", title: "다시 분석하지 못했습니다", description: e.message }),
    });
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="오늘의 나"
      description={`${formatDateKo(today, "M월 d일 EEEE")} · 쌓인 기록에서 찾은 오늘의 패턴`}
      className="max-h-[88vh] w-[min(94vw,34rem)] overflow-y-auto"
      footer={
        <>
          {data?.status === "ok" && (
            <Button variant="ghost" size="sm" onClick={again} loading={regenerate.isPending}>
              {!regenerate.isPending && <RefreshCw className="size-3.5" />}
              다시 분석
            </Button>
          )}
          <Button size="sm" onClick={onClose}>
            오늘 기록하러 가기
          </Button>
        </>
      }
    >
      {query.isPending || regenerate.isPending ? (
        <TodaySkeleton />
      ) : query.isError ? (
        <div className="space-y-3">
          <p className="text-body text-muted">오늘의 나를 만들지 못했습니다.</p>
          <p className="text-caption text-subtle">{query.error.message}</p>
          <Button variant="secondary" size="sm" onClick={() => void query.refetch()}>
            다시 시도
          </Button>
        </div>
      ) : data?.status === "few" ? (
        <p className="text-body text-muted">
          최근 {TODAY_WINDOW_DAYS / 7}주 기록이 {data.count}건이라 아직 패턴을 말하기 어려워요. {data.min}건부터 오늘 주의할 것과 해 볼 것을 찾아 드려요.
        </p>
      ) : data?.status === "no_ai" ? (
        <p className="text-body text-muted">OPENAI_API_KEY 가 설정되지 않아 오늘의 나를 만들 수 없어요.</p>
      ) : data?.status === "care" ? (
        <div className="space-y-4">
          <div className="flex gap-3 rounded-lg bg-accent-soft/50 p-4">
            <HeartHandshake className="mt-0.5 size-5 shrink-0 text-accent" />
            <p className="text-body leading-relaxed">
              최근에 마음이 많이 힘들었던 것 같아요. 오늘은 할 일 대신 안부만 전할게요. 지금은 좀 어떠세요?
            </p>
          </div>
          <Link
            href={`/safety?entry=${data.entry_id}`}
            onClick={onClose}
            className="inline-block text-caption font-medium text-accent hover:underline"
          >
            이야기할 수 있는 곳 보기 →
          </Link>
        </div>
      ) : data?.status === "ok" ? (
        <TodayBody content={data.message.content_json} onNavigate={onClose} />
      ) : null}
    </Dialog>
  );
}

function TodayBody({ content: c, onNavigate }: { content: TodayContent; onNavigate: () => void }) {
  return (
    <div className="space-y-6">
      <p className="text-[1.0625rem] font-semibold leading-relaxed">{c.headline}</p>

      {c.pattern && (
        <div className="flex gap-3 rounded-lg bg-surface-2/70 px-4 py-3">
          <CalendarClock className="mt-0.5 size-4 shrink-0 text-muted" />
          <div>
            <p className="text-micro font-semibold text-muted">{WEEKDAY_KO[c.weekday]}요일 · 지금까지의 패턴</p>
            <p className="mt-1 text-caption leading-relaxed text-foreground/90">{c.pattern}</p>
          </div>
        </div>
      )}

      {c.follow_up && (
        <p className="flex gap-2 text-caption leading-relaxed text-muted">
          <CornerDownRight className="mt-0.5 size-3.5 shrink-0 text-accent" />
          {c.follow_up}
        </p>
      )}

      <ItemSection
        title="오늘 주의할 것"
        icon={<AlertTriangle className="size-3.5" />}
        tone="warning"
        items={c.cautions}
        empty="오늘 따로 주의할 만한 패턴은 보이지 않았어요."
        onNavigate={onNavigate}
      />
      <ItemSection
        title="오늘 해 볼 것"
        icon={<Sparkles className="size-3.5" />}
        tone="success"
        items={c.recommendations}
        empty="기록에서 확인된 도움이 된 행동이 아직 없어요."
        onNavigate={onNavigate}
      />

      <p className="text-micro text-subtle">
        {formatDateKo(c.basis.from, "M월 d일")}~{formatDateKo(c.basis.to, "M월 d일")} 기록 {c.basis.entries}건
        {c.basis.same_weekday ? ` · 그중 ${WEEKDAY_KO[c.weekday]}요일 ${c.basis.same_weekday}건` : ""}을 읽었어요. 기록이 쌓일수록 매일
        새로 고쳐 씁니다.
      </p>
    </div>
  );
}

function ItemSection({
  title,
  icon,
  tone,
  items,
  empty,
  onNavigate,
}: {
  title: string;
  icon: React.ReactNode;
  tone: "warning" | "success";
  items: TodayItem[];
  empty: string;
  onNavigate: () => void;
}) {
  return (
    <section>
      <h3 className={`flex items-center gap-2 text-caption font-semibold ${tone === "warning" ? "text-warning" : "text-success"}`}>
        <span
          className={`flex size-5 items-center justify-center rounded-full ${tone === "warning" ? "bg-warning-soft" : "bg-success-soft"}`}
        >
          {icon}
        </span>
        <span className="text-foreground">{title}</span>
      </h3>
      {items.length === 0 ? (
        <p className="mt-2 text-caption text-subtle">{empty}</p>
      ) : (
        <ul className="mt-3 space-y-4">
          {items.map((it, i) => (
            <li key={i}>
              <div className="flex flex-wrap items-center gap-1.5">
                {it.when && <Badge>{it.when}</Badge>}
                {it.guideline_id && (
                  <Link href="/dashboard" onClick={onNavigate}>
                    <Badge tone="accent">쌓인 지침</Badge>
                  </Link>
                )}
              </div>
              <p className="mt-1.5 text-body font-medium leading-snug">{it.action}</p>
              {it.why && <p className="mt-1 text-caption leading-relaxed text-muted">{it.why}</p>}
              {it.evidence.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {it.evidence.map((ev) => (
                    <li key={ev.entry_id}>
                      <Link
                        href={`/entries/${ev.entry_id}`}
                        onClick={onNavigate}
                        className="block border-l-2 border-border pl-3 text-caption text-muted hover:border-accent hover:text-foreground"
                      >
                        “{ev.quote}” <span className="text-subtle">· {formatDateKo(ev.date, "M월 d일 (EEE)")}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function TodaySkeleton() {
  return (
    <div className="space-y-5" aria-busy>
      <p className="text-caption text-muted">쌓인 기록에서 오늘의 패턴을 찾는 중…</p>
      <div className="space-y-2">
        <div className="h-4 w-11/12 animate-pulse-soft rounded bg-surface-3" />
        <div className="h-4 w-3/5 animate-pulse-soft rounded bg-surface-3" />
      </div>
      <div className="h-16 animate-pulse-soft rounded-lg bg-surface-3" />
      {[0, 1].map((i) => (
        <div key={i} className="space-y-2">
          <div className="h-3 w-24 animate-pulse-soft rounded bg-surface-3" />
          <div className="h-3 w-4/5 animate-pulse-soft rounded bg-surface-3" />
          <div className="h-3 w-3/5 animate-pulse-soft rounded bg-surface-3" />
        </div>
      ))}
    </div>
  );
}

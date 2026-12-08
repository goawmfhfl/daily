"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Compass, History, RotateCcw, X } from "lucide-react";
import { format, parseISO } from "date-fns";
import { cn } from "@/lib/utils";
import { useCreateTalk } from "@/lib/query/hooks";
import { talkStats } from "@/lib/talk";
import type { TalkCorrectionKind, TalkSessionRow } from "@/lib/types";
import { Card, CardBody } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { AddToVocab, ExpressionRow, PlayButtons, ScoreDots, SpokenText } from "./talk-bits";

const SCORES = [
  { key: "task", label: "미션 달성" },
  { key: "accuracy", label: "정확성" },
  { key: "fluency", label: "자연스러움" },
] as const;

const KIND: Record<TalkCorrectionKind, { label: string; tone: "neutral" | "accent" | "warning" | "danger" }> = {
  grammar: { label: "문법", tone: "danger" },
  word: { label: "단어", tone: "accent" },
  natural: { label: "자연스러움", tone: "neutral" },
  pronunciation: { label: "발음", tone: "warning" },
};

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardBody className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h3 className="text-heading font-semibold">{title}</h3>
          {hint && <span className="text-micro text-subtle">{hint}</span>}
        </div>
        {children}
      </CardBody>
    </Card>
  );
}

/** 대화를 마친 뒤의 피드백 */
export function TalkFeedbackView({ s }: { s: TalkSessionRow }) {
  const f = s.feedback;
  const router = useRouter();
  const toast = useToast();
  const create = useCreateTalk();
  if (!f) return null;
  const stats = talkStats(s);
  const mine = s.messages.filter((m) => m.role === "user");

  function retry() {
    create.mutate(
      { level: s.level, from: s.id },
      {
        onSuccess: (n) => router.push(`/chinese/talk/${n.id}`),
        onError: (e) => toast.push({ tone: "error", title: "다시 시작하지 못했어요", description: e.message }),
      },
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className="space-y-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-heading font-semibold">피드백</h2>
            <span className="text-micro text-subtle">{format(parseISO(f.created_at), "M월 d일 HH:mm")}</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {SCORES.map(({ key, label }) => (
              <div key={key} className="rounded-lg bg-surface-2 px-2 py-3 text-center">
                <p className="text-micro text-subtle">{label}</p>
                <p className="mt-1 text-title font-semibold tabular-nums">
                  {f.scores[key]}
                  <span className="text-caption font-normal text-subtle">/5</span>
                </p>
                <ScoreDots value={f.scores[key]} className="mt-1.5 justify-center" />
              </div>
            ))}
          </div>
          <p className="text-body leading-relaxed text-foreground">{f.summary}</p>
          <p className="text-caption text-subtle">
            내 말 {stats.turns}번{stats.voice ? ` (말로 ${stats.voice}번)` : ""} · 평균 {stats.avgChars}자 · 힌트{" "}
            {stats.hints}번{stats.minutes ? ` · ${stats.minutes}분` : ""}
          </p>
          {s.scenario.target_words.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-micro font-medium text-subtle">써 본 단어</span>
              {s.scenario.target_words.map((w) => {
                const used = stats.usedWords.includes(w.hanzi);
                return (
                  <span
                    key={w.hanzi}
                    lang="zh-CN"
                    title={w.meaning}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-caption",
                      used ? "bg-success-soft text-success" : "bg-surface-2 text-subtle",
                    )}
                  >
                    {used ? <Check className="size-3" /> : <X className="size-3" />}
                    {w.hanzi}
                  </span>
                );
              })}
            </div>
          )}
        </CardBody>
      </Card>

      <Section title="미션">
        <ul className="space-y-2">
          {s.scenario.goals.map((g, i) => {
            const r = f.goals[i];
            return (
              <li key={i} className="flex gap-2.5">
                <span
                  className={cn(
                    "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full",
                    r?.done ? "bg-success-soft text-success" : "bg-surface-2 text-subtle",
                  )}
                >
                  {r?.done ? <Check className="size-3.5" /> : <X className="size-3.5" />}
                </span>
                <span className="min-w-0">
                  <span className="block text-body">{g}</span>
                  {r?.note && <span className="block text-caption text-muted">{r.note}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      </Section>

      {f.strengths.length > 0 && (
        <Section title="잘한 점">
          <ul className="list-disc space-y-1.5 pl-5 text-body marker:text-accent">
            {f.strengths.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </Section>
      )}

      {f.corrections.length > 0 && (
        <Section title="고쳐 말하기" hint="듣고 소리 내어 따라 말해 보세요">
          <ul className="divide-y divide-border">
            {f.corrections.map((c, i) => (
              <li key={i} className="py-3 first:pt-1">
                <div className="flex items-center gap-2">
                  <Badge tone={KIND[c.kind].tone}>{KIND[c.kind].label}</Badge>
                  <span className="text-micro text-subtle">내 말 {c.turn + 1}</span>
                </div>
                <p className="mt-1.5 text-caption text-muted">
                  <SpokenText
                    text={c.original}
                    unclear={mine[c.turn]?.unclear ?? []}
                    className="line-through decoration-danger/40"
                  />
                </p>
                <div className="mt-1 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p lang="zh-CN" className="text-[1.0625rem] font-medium leading-snug">{c.hanzi}</p>
                    <p className="text-micro text-subtle">{c.pinyin}</p>
                  </div>
                  <span className="-mr-1 flex shrink-0 items-center">
                    <PlayButtons id={`${s.id}:fb:${i}`} text={c.hanzi} gender="female" />
                    <AddToVocab hanzi={c.hanzi} />
                  </span>
                </div>
                <p className="mt-1 text-caption text-muted">{c.why}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {f.expressions.length > 0 && (
        <Section title="이 상황에서 쓰면 좋은 표현">
          <div className="divide-y divide-border">
            {f.expressions.map((e, i) => (
              <ExpressionRow key={i} id={`${s.id}:fx:${i}`} e={e} note={e.when} />
            ))}
          </div>
        </Section>
      )}

      {(f.since_last || f.next_focus) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {f.since_last && (
            <div className="rounded-lg border border-border bg-surface px-4 py-3">
              <p className="flex items-center gap-1.5 text-caption font-semibold text-muted">
                <History className="size-4" /> 지난번과 비교
              </p>
              <p className="mt-1 text-body">{f.since_last}</p>
            </div>
          )}
          {f.next_focus && (
            <div className={cn("rounded-lg bg-accent-soft px-4 py-3", !f.since_last && "sm:col-span-2")}>
              <p className="flex items-center gap-1.5 text-caption font-semibold text-accent">
                <Compass className="size-4" /> 다음에 집중할 것
              </p>
              <p className="mt-1 text-body text-foreground">{f.next_focus}</p>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2 pt-1">
        <Button onClick={retry} loading={create.isPending}>
          <RotateCcw className="size-4" /> 같은 상황 다시 하기
        </Button>
        <Link
          href="/chinese/talk"
          className="inline-flex h-10 items-center gap-2 rounded-md border border-border bg-surface px-4 text-body font-medium shadow-sm hover:bg-surface-2"
        >
          다른 상황 고르기 <ArrowRight className="size-4" />
        </Link>
      </div>
    </div>
  );
}

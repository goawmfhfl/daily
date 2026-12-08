"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bed,
  BookOpen,
  Briefcase,
  Calendar,
  Car,
  ChevronRight,
  Coffee,
  Hand,
  Map as MapIcon,
  MessagesSquare,
  Pill,
  Receipt,
  Shirt,
  ShoppingBasket,
  Sparkles,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import { format, parseISO } from "date-fns";
import { cn } from "@/lib/utils";
import { useLocalFlag, useLocalPref } from "@/lib/local-pref";
import { useCreateTalk, useMe, useTalkSessions, type CreateTalkVars } from "@/lib/query/hooks";
import { TALK_LEVELS, TALK_LEVEL_META, TALK_THEME_MAX, talkScore } from "@/lib/talk";
import { TALK_CATEGORY_LABEL, TALK_PRESETS, type TalkCategory } from "@/lib/talk-scenarios";
import type { TalkLevel, TalkSessionSummary } from "@/lib/types";
import { PageHeader, SectionTitle } from "@/components/ui/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Chip } from "@/components/ui/chip";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { PageSkeleton, QueryError } from "@/components/ui/query-state";
import { useToast } from "@/components/ui/toast";

/*
 * 회화 탭 첫 화면: 난이도 → 상황 고르기(준비된 상황 · AI에게 받기) → 이어서 하기 · 지난 연습.
 * 상황을 고르면 첫 말·표현을 만든 뒤(몇 초) 그 연습 화면으로 간다.
 */

export const TALK_LEVEL_KEY = "daily:talk-level";
const VOCAB_KEY = "daily:talk-vocab";

const ICONS: Record<string, LucideIcon> = {
  coffee: Coffee,
  utensils: Utensils,
  "shopping-basket": ShoppingBasket,
  car: Car,
  bed: Bed,
  map: MapIcon,
  shirt: Shirt,
  hand: Hand,
  calendar: Calendar,
  pill: Pill,
  receipt: Receipt,
  briefcase: Briefcase,
};

const CATEGORIES = Object.keys(TALK_CATEGORY_LABEL) as TalkCategory[];

export function TalkHome() {
  const me = useMe();
  const sessions = useTalkSessions();
  const router = useRouter();
  const toast = useToast();
  const create = useCreateTalk();
  const [level, setLevel] = useLocalPref<TalkLevel>(TALK_LEVEL_KEY, "beginner", TALK_LEVELS);
  const [vocab, toggleVocab] = useLocalFlag(VOCAB_KEY, false);
  const [theme, setTheme] = React.useState("");
  /** 지금 준비 중인 것: 준비된 상황 id 또는 "custom" */
  const [busy, setBusy] = React.useState<string | null>(null);
  const ai = me.data?.aiAvailable ?? true;

  function start(vars: CreateTalkVars, key: string) {
    if (busy) return;
    setBusy(key);
    create.mutate(vars, {
      onSuccess: (s) => router.push(`/chinese/talk/${s.id}`),
      onError: (e) => {
        setBusy(null);
        toast.push({ tone: "error", title: "연습을 시작하지 못했어요", description: e.message });
      },
    });
  }

  const active = sessions.data?.filter((s) => s.status === "active" && s.user_turns > 0) ?? [];
  const ended = sessions.data?.filter((s) => s.status === "ended") ?? [];

  return (
    <div className="space-y-8">
      <PageHeader
        title="상황 속에서 중국어로 대화하기"
        description="상황을 고르면 AI가 상대역이 되어 말을 걸어요. 중국어로 쳐서 대답하며 대화하고, 끝나면 피드백을 받아요."
      />

      <section className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
          <Segmented<TalkLevel>
            value={level}
            onChange={setLevel}
            options={TALK_LEVELS.map((l) => ({
              value: l,
              label: (
                <span>
                  {TALK_LEVEL_META[l].label}
                  <span className="ml-1 text-micro opacity-60">{TALK_LEVEL_META[l].hsk}</span>
                </span>
              ),
            }))}
          />
          <p className="text-caption text-subtle">{TALK_LEVEL_META[level].description}</p>
        </div>
        {!ai && (
          <p className="text-caption text-warning">OPENAI_API_KEY 가 설정되지 않아 회화 연습을 할 수 없어요.</p>
        )}
      </section>

      {active.length > 0 && (
        <section className="space-y-3">
          <SectionTitle>이어서 하기</SectionTitle>
          <ul className="space-y-2">
            {active.map((s) => (
              <li key={s.id}>
                <SessionLink s={s} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <Card>
        <CardBody className="space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-accent" />
            <h2 className="text-heading font-semibold">AI에게 상황 받기</h2>
          </div>
          <p className="text-caption text-muted">
            연습하고 싶은 장면을 한 줄로 쓰면 그 상황을 만들어 줘요. 비워 두면 AI가 새로운 상황을 골라요.
          </p>
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              start({ level, theme: theme.trim() || null, vocab }, "custom");
            }}
          >
            <Input
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              maxLength={TALK_THEME_MAX}
              placeholder="예: 회사 면접, 병원 예약 전화, 중고 거래"
              disabled={!!busy}
              className="flex-1"
            />
            <Button type="submit" disabled={!ai || (!!busy && busy !== "custom")} loading={busy === "custom"}>
              <Sparkles className="size-4" /> 상황 만들기
            </Button>
          </form>
          <div className="flex flex-wrap items-center gap-2">
            <Chip size="sm" selected={vocab} onClick={toggleVocab}>
              <BookOpen className="size-3.5" /> 외우는 단어 넣기
            </Chip>
            <span className="text-micro text-subtle">
              {vocab ? "단어장에서 외우는 중인 단어 몇 개를 써 볼 수 있는 상황으로 만들어요." : "단어장의 단어를 대화에서 직접 써 볼 수 있어요."}
            </span>
          </div>
        </CardBody>
      </Card>

      {CATEGORIES.map((cat) => (
        <section key={cat} className="space-y-3">
          <SectionTitle>{TALK_CATEGORY_LABEL[cat]}</SectionTitle>
          <ul className="grid gap-2 sm:grid-cols-2">
            {TALK_PRESETS.filter((p) => p.category === cat).map((p) => {
              const Icon = ICONS[p.icon] ?? MessagesSquare;
              const mine = busy === p.id;
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    disabled={!ai || !!busy}
                    onClick={() => start({ level, preset_id: p.id }, p.id)}
                    className={cn(
                      "group flex w-full items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3 text-left shadow-sm transition-[border-color,background-color]",
                      "hover:border-border-strong hover:bg-surface-2/60 disabled:cursor-default",
                      busy && !mine && "opacity-50",
                      mine && "border-accent/50 bg-accent-soft/40",
                    )}
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted group-hover:text-foreground">
                      {mine ? <Spinner className="size-4" /> : <Icon className="size-4" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-body font-medium text-foreground">{p.title}</span>
                      <span className="block truncate text-caption text-subtle">
                        {mine ? "첫 말과 표현을 준비하고 있어요…" : p.summary}
                      </span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-subtle" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <section className="space-y-3">
        <SectionTitle>{`지난 연습 ${ended.length || ""}`.trim()}</SectionTitle>
        {sessions.isError ? (
          <QueryError error={sessions.error} onRetry={() => void sessions.refetch()} />
        ) : !sessions.data ? (
          <PageSkeleton />
        ) : ended.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border-strong/70 px-4 py-8 text-center text-caption text-muted">
            아직 마친 연습이 없어요. 위에서 상황 하나를 골라 첫 대화를 해 보세요.
          </p>
        ) : (
          <ul className="space-y-2">
            {ended.map((s) => (
              <li key={s.id}>
                <SessionLink s={s} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function SessionLink({ s }: { s: TalkSessionSummary }) {
  const score = talkScore(s);
  // 마친 연습은 피드백이 판단한 미션 결과로 센다
  const done = s.feedback ? s.feedback.goals.filter((g) => g.done).length : s.goals_done.length;
  const when = format(parseISO(s.ended_at ?? s.updated_at), "M월 d일 HH:mm");
  return (
    <Link
      href={`/chinese/talk/${s.id}`}
      className="flex items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3 shadow-sm transition-colors hover:border-border-strong"
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-body font-medium text-foreground">{s.scenario.title}</span>
          <Badge>{TALK_LEVEL_META[s.level].label}</Badge>
          {s.source === "vocab" && <Badge tone="accent">단어장</Badge>}
        </span>
        <span className="mt-0.5 block text-caption text-subtle">
          {when} · 내 말 {s.user_turns}번 · 미션 {done}/{s.scenario.goals.length}
        </span>
      </span>
      {s.status === "active" ? (
        <span className="text-caption font-medium text-accent">이어서</span>
      ) : score !== null ? (
        <span className="text-right">
          <span className="block text-heading font-semibold tabular-nums">{score.toFixed(1)}</span>
          <span className="block text-micro text-subtle">/ 5</span>
        </span>
      ) : (
        <span className="text-micro text-subtle">피드백 없음</span>
      )}
    </Link>
  );
}

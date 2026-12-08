"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ChevronDown,
  Circle,
  CircleCheck,
  Flag,
  Lightbulb,
  MessagesSquare,
  RotateCcw,
  Send,
  Target,
  Trash2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/api";
import { useLocalFlag } from "@/lib/local-pref";
import {
  useDeleteTalk,
  useEndTalk,
  useEndingTalk,
  useTalkHint,
  useTalkSession,
  useTalkTurn,
} from "@/lib/query/hooks";
import { playSpeech, stopSpeech, unlockAudio } from "@/lib/talk-audio";
import {
  TALK_LEVEL_META,
  TALK_MAX_TURNS,
  TALK_MIN_TURNS_FOR_FEEDBACK,
  TALK_TEXT_MAX,
  talkStats,
} from "@/lib/talk";
import type { TalkExpression, TalkSessionRow } from "@/lib/types";
import { Card, CardBody } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Chip } from "@/components/ui/chip";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { EmptyState } from "@/components/ui/empty-state";
import { PageSkeleton, QueryError } from "@/components/ui/query-state";
import { useToast } from "@/components/ui/toast";
import { AiBubble, ExpressionRow, TypingBubble, UserBubble } from "./talk-bits";
import { TalkFeedbackView } from "./talk-feedback";

/*
 * 연습 하나 (/chinese/talk/<id>): 브리핑 → 대화 → 마치기 → 피드백.
 * 마친 연습은 피드백과 대화 다시 보기를 보여 준다.
 */

const SOURCE_LABEL = { preset: "준비된 상황", custom: "AI가 만든 상황", vocab: "단어장 상황" } as const;

function useTalkPrefs() {
  // 병음은 중국어 공간의 다른 탭과 함께 쓴다
  const [pinyin, togglePinyin] = useLocalFlag("daily:zh-pinyin", true);
  const [ko, toggleKo] = useLocalFlag("daily:talk-ko", false);
  const [listen, toggleListen] = useLocalFlag("daily:talk-listen", false);
  const [autoplay, toggleAutoplay] = useLocalFlag("daily:talk-autoplay", true);
  return { pinyin, togglePinyin, ko, toggleKo, listen, toggleListen, autoplay, toggleAutoplay };
}
type Prefs = ReturnType<typeof useTalkPrefs>;

function BackLink() {
  return (
    <Link
      href="/chinese/talk"
      className="inline-flex items-center gap-1 text-caption font-medium text-muted transition-colors hover:text-foreground"
    >
      <ArrowLeft className="size-4" /> 회화
    </Link>
  );
}

export function TalkSessionView({ id }: { id: string }) {
  const q = useTalkSession(id);
  if (q.isError) {
    const missing = q.error instanceof ApiError && q.error.status === 404;
    return (
      <div className="space-y-6">
        <BackLink />
        {missing ? (
          <EmptyState title="연습을 찾지 못했어요" description="지워졌거나 다른 계정의 연습이에요." />
        ) : (
          <QueryError error={q.error} onRetry={() => void q.refetch()} />
        )}
      </div>
    );
  }
  if (!q.data) return <PageSkeleton />;
  return <TalkSession key={id} s={q.data} />;
}

function TalkSession({ s }: { s: TalkSessionRow }) {
  const router = useRouter();
  const toast = useToast();
  const prefs = useTalkPrefs();
  const end = useEndTalk(s.id);
  const ending = useEndingTalk(s.id);
  const del = useDeleteTalk();
  const [started, setStarted] = React.useState(s.user_turns > 0 || s.status === "ended");
  const [briefOpen, setBriefOpen] = React.useState(false);
  const [confirmEnd, setConfirmEnd] = React.useState(false);
  const [confirmDel, setConfirmDel] = React.useState(false);
  const finished = s.status === "ended" || ending;
  const enough = s.user_turns >= TALK_MIN_TURNS_FOR_FEEDBACK;

  React.useEffect(() => () => stopSpeech(), []);

  function begin() {
    unlockAudio();
    setStarted(true);
    const first = s.messages[0];
    if (first?.role === "ai" && prefs.autoplay) {
      void playSpeech({ key: `${s.id}:0`, text: first.hanzi, gender: s.scenario.ai_gender });
    }
  }

  function finish() {
    setConfirmEnd(false);
    stopSpeech();
    end.mutate(undefined, {
      onError: (e) => toast.push({ tone: "error", title: "피드백을 만들지 못했어요", description: e.message }),
    });
  }

  function remove() {
    del.mutate(s.id, {
      onSuccess: () => router.replace("/chinese/talk"),
      onError: (e) => toast.push({ tone: "error", title: "지우지 못했어요", description: e.message }),
    });
  }

  return (
    <div className="space-y-5">
      <BackLink />
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-center gap-1.5">
            <Badge tone="accent">
              {TALK_LEVEL_META[s.level].label} · {TALK_LEVEL_META[s.level].hsk}
            </Badge>
            <Badge>{SOURCE_LABEL[s.source]}</Badge>
          </div>
          <h1 className="text-title font-semibold text-foreground sm:text-display">{s.scenario.title}</h1>
          <p className="mt-1 text-caption text-muted">
            상대: {s.scenario.ai_role} · 나: {s.scenario.user_role}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {started && !finished && (
            <Button size="sm" variant="secondary" onClick={() => setConfirmEnd(true)}>
              <Flag className="size-4" /> 마치기
            </Button>
          )}
          <Button size="icon" variant="ghost" aria-label="연습 지우기" onClick={() => setConfirmDel(true)}>
            <Trash2 className="size-4" />
          </Button>
        </div>
      </header>

      {finished ? (
        <>
          {ending ? (
            <Card>
              <CardBody className="flex items-center gap-3">
                <Spinner className="size-5" />
                <div>
                  <p className="text-body font-medium">대화를 다시 읽고 피드백을 정리하고 있어요</p>
                  <p className="text-caption text-muted">30초~1분쯤 걸려요. 다른 화면에 다녀와도 이어서 만들어요.</p>
                </div>
              </CardBody>
            </Card>
          ) : s.feedback ? (
            <TalkFeedbackView s={s} />
          ) : (
            <Card>
              <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-body">피드백을 만들지 못했어요. 대화는 저장되어 있어요.</p>
                <Button onClick={finish} loading={end.isPending}>
                  <RotateCcw className="size-4" /> 피드백 다시 만들기
                </Button>
              </CardBody>
            </Card>
          )}
          <Transcript s={s} prefs={prefs} />
        </>
      ) : !started ? (
        <Briefing s={s} onStart={begin} />
      ) : (
        <>
          <MissionBar s={s} open={briefOpen} onToggle={() => setBriefOpen((v) => !v)} />
          {briefOpen && <Briefing s={s} />}
          <Conversation s={s} prefs={prefs} onEnd={() => setConfirmEnd(true)} />
        </>
      )}

      <Dialog
        open={confirmEnd}
        onClose={() => setConfirmEnd(false)}
        title={enough ? "대화를 마칠까요?" : "조금 더 이어 가 볼까요?"}
        description={
          enough
            ? "마치면 이 대화는 더 이어 갈 수 없고, 지금까지의 대화로 피드백을 만들어요."
            : `피드백을 받으려면 적어도 ${TALK_MIN_TURNS_FOR_FEEDBACK}번은 주고받아야 해요. 지금은 ${s.user_turns}번 했어요.`
        }
        footer={
          enough ? (
            <>
              <Button variant="ghost" onClick={() => setConfirmEnd(false)}>
                계속 대화하기
              </Button>
              <Button onClick={finish}>
                <Flag className="size-4" /> 마치고 피드백 받기
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={remove} loading={del.isPending}>
                연습 지우기
              </Button>
              <Button onClick={() => setConfirmEnd(false)}>계속 대화하기</Button>
            </>
          )
        }
      />
      <Dialog
        open={confirmDel}
        onClose={() => setConfirmDel(false)}
        title="이 연습을 지울까요?"
        description="대화와 피드백이 모두 지워지고 되돌릴 수 없어요."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDel(false)}>
              취소
            </Button>
            <Button variant="danger" onClick={remove} loading={del.isPending}>
              <Trash2 className="size-4" /> 지우기
            </Button>
          </>
        }
      />
    </div>
  );
}

/* ───────────────────────── 브리핑 ───────────────────────── */

function Briefing({ s, onStart }: { s: TalkSessionRow; onStart?: () => void }) {
  const sc = s.scenario;
  return (
    <Card className={cn(!onStart && "animate-fade-in")}>
      <CardBody className="space-y-5">
        <p className="text-body leading-relaxed text-foreground">{sc.setting}</p>

        <div className="space-y-2">
          <h2 className="flex items-center gap-1.5 text-caption font-semibold text-muted">
            <Target className="size-4" /> 미션
          </h2>
          <ol className="space-y-1.5">
            {sc.goals.map((g, i) => (
              <li key={i} className="flex gap-2.5 text-body">
                <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-micro font-semibold text-accent">
                  {i + 1}
                </span>
                {g}
              </li>
            ))}
          </ol>
        </div>

        {sc.target_words.length > 0 && (
          <div className="space-y-2">
            <h2 className="text-caption font-semibold text-muted">대화에서 써 볼 단어</h2>
            <ul className="flex flex-wrap gap-1.5">
              {sc.target_words.map((w) => (
                <li key={w.hanzi} className="rounded-lg bg-surface-2 px-2.5 py-1.5">
                  <span lang="zh-CN" className="text-body font-medium">{w.hanzi}</span>
                  <span className="ml-1.5 text-micro text-subtle">{w.pinyin}</span>
                  <span className="block text-micro text-muted">{w.meaning}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {s.expressions.length > 0 && (
          <div>
            <h2 className="text-caption font-semibold text-muted">미리 보는 표현</h2>
            <p className="text-micro text-subtle">눌러서 소리로도 들어 볼 수 있어요.</p>
            <div className="divide-y divide-border">
              {s.expressions.map((e, i) => (
                <ExpressionRow key={i} id={`${s.id}:ex:${i}`} e={e} />
              ))}
            </div>
          </div>
        )}

        {onStart && (
          <div className="space-y-2 pt-1">
            <Button size="lg" className="w-full" onClick={onStart}>
              <MessagesSquare className="size-4" /> 대화 시작
            </Button>
            <p className="text-center text-micro text-subtle">
              시작하면 {sc.ai_role}이(가) 먼저 말을 걸어요. 소리가 나니 볼륨을 확인해 주세요.
            </p>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function MissionBar({ s, open, onToggle }: { s: TalkSessionRow; open: boolean; onToggle: () => void }) {
  const goals = s.scenario.goals;
  const used = talkStats(s).usedWords;
  return (
    <div className="rounded-lg border border-border bg-surface px-4 py-3 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-1.5 text-caption font-semibold text-foreground">
          <Target className="size-4 text-accent" /> 미션 {s.goals_done.length}/{goals.length}
        </span>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="inline-flex items-center gap-0.5 text-micro font-medium text-subtle hover:text-foreground"
        >
          상황 · 표현 {open ? "접기" : "보기"}
          <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
        </button>
      </div>
      <ul className="mt-2 space-y-1">
        {goals.map((g, i) => {
          const done = s.goals_done.includes(i);
          return (
            <li key={i} className={cn("flex items-start gap-2 text-caption", done ? "text-muted" : "text-foreground")}>
              {done ? (
                <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" />
              ) : (
                <Circle className="mt-0.5 size-4 shrink-0 text-subtle" />
              )}
              <span className={cn(done && "line-through decoration-subtle/60")}>{g}</span>
            </li>
          );
        })}
      </ul>
      {s.scenario.target_words.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          <span className="text-micro text-subtle">써 볼 단어</span>
          {s.scenario.target_words.map((w) => (
            <span
              key={w.hanzi}
              lang="zh-CN"
              title={`${w.pinyin} · ${w.meaning}`}
              className={cn(
                "rounded-full px-2 py-0.5 text-micro",
                used.includes(w.hanzi) ? "bg-success-soft text-success" : "bg-surface-2 text-muted",
              )}
            >
              {w.hanzi}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function PrefChips({ prefs, live }: { prefs: Prefs; live?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Chip size="sm" selected={prefs.pinyin} onClick={prefs.togglePinyin}>
        병음
      </Chip>
      <Chip size="sm" selected={prefs.ko} onClick={prefs.toggleKo}>
        해석
      </Chip>
      {live && (
        <>
          <Chip size="sm" selected={prefs.listen} onClick={prefs.toggleListen} title="상대의 말을 글자 없이 소리로만 듣기">
            듣기 모드
          </Chip>
          <Chip size="sm" selected={prefs.autoplay} onClick={prefs.toggleAutoplay}>
            자동 재생
          </Chip>
        </>
      )}
    </div>
  );
}

/* ───────────────────────── 대화 ───────────────────────── */

function Conversation({ s, prefs, onEnd }: { s: TalkSessionRow; prefs: Prefs; onEnd: () => void }) {
  const toast = useToast();
  const turn = useTalkTurn(s.id);
  const hint = useTalkHint(s.id);
  const [draft, setDraft] = React.useState("");
  const [hints, setHints] = React.useState<TalkExpression[] | null>(null);
  const [sceneEnded, setSceneEnded] = React.useState(false);
  const endRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLTextAreaElement>(null);
  const seen = React.useRef(s.messages.length);
  const gender = s.scenario.ai_gender;

  const limit = s.user_turns >= TALK_MAX_TURNS;
  const allDone = s.goals_done.length >= s.scenario.goals.length;

  // 이어서 하는 대화면 처음 열 때 마지막 말로. 키보드가 있는 기기면 바로 칠 수 있게
  const resumed = React.useRef(s.messages.length > 1);
  React.useEffect(() => {
    if (resumed.current) endRef.current?.scrollIntoView({ block: "end" });
    if (window.matchMedia("(pointer: fine)").matches) inputRef.current?.focus({ preventScroll: true });
  }, []);

  // 새 말이 붙으면 아래로, 상대의 새 말이면 소리 내기
  React.useEffect(() => {
    const n = s.messages.length;
    if (n > seen.current) {
      const m = s.messages[n - 1];
      if (m.role === "ai" && prefs.autoplay) void playSpeech({ key: `${s.id}:${n - 1}`, text: m.hanzi, gender });
      requestAnimationFrame(() => endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" }));
    }
    seen.current = n;
  }, [s.messages, s.id, gender, prefs.autoplay]);

  function send() {
    const t = draft.trim().slice(0, TALK_TEXT_MAX);
    if (!t || turn.isPending || limit) return;
    stopSpeech();
    unlockAudio();
    setHints(null);
    setDraft("");
    inputRef.current?.focus({ preventScroll: true });
    turn.mutate(
      { text: t },
      {
        onSuccess: (r) => {
          if (r.ended) setSceneEnded(true);
        },
        onError: (e) => {
          setDraft(t);
          toast.push({ tone: "error", title: "보내지 못했어요", description: e.message });
        },
      },
    );
  }

  function askHint() {
    if (hint.isPending) return;
    hint.mutate(undefined, {
      onSuccess: (r) => setHints(r.hints),
      onError: (e) => toast.push({ tone: "error", title: "힌트를 받지 못했어요", description: e.message }),
    });
  }

  return (
    <div className="space-y-4">
      <PrefChips prefs={prefs} live />

      <ol className="space-y-4">
        {s.messages.map((m, i) => (
          <li key={i} className="flex">
            {m.role === "ai" ? (
              <AiBubble
                id={`${s.id}:${i}`}
                msg={m}
                gender={gender}
                role={s.scenario.ai_role}
                showPinyin={prefs.pinyin}
                showKo={prefs.ko}
                listen={prefs.listen && i === s.messages.length - 1}
              />
            ) : (
              <UserBubble id={`${s.id}:${i}`} msg={m} pending={turn.isPending && i === s.messages.length - 1} />
            )}
          </li>
        ))}
        {turn.isPending && (
          <li>
            <TypingBubble role={s.scenario.ai_role} />
          </li>
        )}
      </ol>
      <div ref={endRef} className="scroll-mb-64" />

      <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] z-20 md:bottom-6">
        <div className="space-y-3 rounded-2xl border border-border bg-surface/95 p-3 shadow-lg backdrop-blur">
          {hints && (
            <div className="max-h-[38vh] overflow-y-auto rounded-lg border border-border bg-surface px-3 animate-fade-in">
              <div className="flex items-center justify-between pt-2">
                <span className="text-micro font-semibold text-subtle">이렇게 말해 볼 수 있어요</span>
                <button
                  type="button"
                  onClick={() => setHints(null)}
                  aria-label="힌트 닫기"
                  className="-mr-1 rounded-full p-1 text-subtle hover:bg-surface-2 hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              </div>
              <div className="divide-y divide-border">
                {hints.map((h, i) => (
                  <ExpressionRow key={i} id={`${s.id}:hint:${s.messages.length}:${i}`} e={h} vocab={false} />
                ))}
              </div>
            </div>
          )}

          {(allDone || sceneEnded || limit) && !turn.isPending && (
            <div className="flex flex-col gap-2 rounded-lg bg-accent-soft px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-caption text-foreground">
                {limit
                  ? `${TALK_MAX_TURNS}번을 다 주고받았어요. 마치고 피드백을 받아 보세요.`
                  : allDone
                    ? "미션을 모두 이뤘어요. 더 이어 가도 되고, 마치고 피드백을 받아도 좋아요."
                    : "대화가 자연스럽게 끝났어요. 마치고 피드백을 받아 볼까요?"}
              </p>
              <Button size="sm" onClick={onEnd} className="shrink-0">
                <Flag className="size-4" /> 마치고 피드백
              </Button>
            </div>
          )}

          <div className="flex items-end gap-1.5">
            <Button size="icon" variant="ghost" aria-label="힌트" title="힌트" onClick={askHint} disabled={limit}>
              {hint.isPending ? <Spinner className="size-4" /> : <Lightbulb className="size-4" />}
            </Button>
            <Textarea
              ref={inputRef}
              autoResize
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send();
                }
              }}
              maxLength={TALK_TEXT_MAX}
              disabled={limit}
              placeholder="중국어로 써 보세요 (막히면 한국어도 괜찮아요)"
              className="min-h-10 flex-1 py-2"
            />
            <Button size="icon" aria-label="보내기" onClick={send} disabled={!draft.trim() || turn.isPending || limit}>
              {turn.isPending ? <Spinner className="size-4" /> : <Send className="size-4" />}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── 마친 대화 다시 보기 ───────────────────────── */

function Transcript({ s, prefs }: { s: TalkSessionRow; prefs: Prefs }) {
  const [open, setOpen] = React.useState(!s.feedback);
  return (
    <section className="space-y-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between rounded-lg border border-border bg-surface px-4 py-3 text-left shadow-sm hover:border-border-strong"
      >
        <span className="text-body font-medium">대화 다시 보기</span>
        <span className="flex items-center gap-1 text-caption text-subtle">
          메시지 {s.messages.length}개
          <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
        </span>
      </button>
      {open && (
        <div className="space-y-4 animate-fade-in">
          <PrefChips prefs={prefs} />
          <ol className="space-y-4">
            {s.messages.map((m, i) => (
              <li key={i} className="flex">
                {m.role === "ai" ? (
                  <AiBubble
                    id={`${s.id}:${i}`}
                    msg={m}
                    gender={s.scenario.ai_gender}
                    role={s.scenario.ai_role}
                    showPinyin={prefs.pinyin}
                    showKo={prefs.ko}
                    listen={false}
                  />
                ) : (
                  <UserBubble id={`${s.id}:${i}`} msg={m} />
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}

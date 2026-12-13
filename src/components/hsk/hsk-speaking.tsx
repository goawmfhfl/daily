"use client";

import * as React from "react";
import {
  ChevronRight,
  Headphones,
  Keyboard,
  Languages,
  Lightbulb,
  ListTree,
  LogOut,
  Mic,
  NotebookPen,
  Play,
  RotateCcw,
  Send,
  Shuffle,
  SkipForward,
  Sparkles,
  Timer,
} from "lucide-react";
import type { HskEssayRow, HskEssayWithSet, HskSetRow, HskSpeakingType } from "@/lib/types";
import { HSK_LEVELS, HSK_POOL_TARGET } from "@/lib/hsk";
import { CLIP_ID, groupSequence } from "@/lib/hsk-listening";
import {
  HSK_SPEAK_LEVELS,
  HSK_SPEAK_PART_LIST,
  HSK_SPEAK_TYPES,
  hskSpeakPartMeta,
  speakDraftKey,
  speakTypesOf,
  type HskSpeakPart,
} from "@/lib/hsk-speaking";
import { countChars, countHan, scoreBand } from "@/lib/hsk-writing";
import { cn, relativeDayLabel, todayKey } from "@/lib/utils";
import {
  HSK_SPEAK_LEVEL,
  returnHskToPool,
  useGenerateHsk,
  useHskComposeSummary,
  useHskRefilling,
  useSubmitEssay,
  useTakeHskSet,
  useToday,
} from "@/lib/query/hooks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Textarea } from "@/components/ui/input";
import { SectionTitle } from "@/components/ui/page-header";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { StatTile } from "@/components/ui/stat-tile";
import { useToast } from "@/components/ui/toast";
import { HskGenerating } from "./hsk-generating";
import { PlayerBar, Wave, useListenPlayer } from "./hsk-listening";
import { mmss } from "./hsk-solve";
import { FramePanel, PhotoPanels, SpeakingHeader, SpokenMeter } from "./hsk-speaking-bits";
import { SpeakingResult } from "./hsk-speaking-result";

/*
 * HSK 말하기 탭 (5급, HSK 3.0). 녹음 대신 말할 내용을 타이핑해서 낸다.
 *   1부분 듣고 나의 말로 설명하기: 음성을 한 번 듣고(글은 안 보인다) 바로 1분 30초 답변
 *   2부분 사진 보고 말하기: 준비 3분(메모) → 답변 2분
 *   3부분 질문에 대답하기: 준비 3분 30초(메모) → 답변 2분 30초
 * 시간은 시험처럼 재되 답변 시간이 끝나도 막지 않는다 (넘긴 만큼 보여 준다). 타이핑한 길이로 말했을 때의 길이를 어림한다.
 * 답하는 중인 것은 기기에 임시 저장한다 (그만두면 문제를 풀로 돌려놓아 다음에 이어 한다).
 */

type View =
  | { kind: "home" }
  | { kind: "generating"; part: HskSpeakPart }
  | { kind: "solve"; set: HskSetRow; mode: "first" | "retry" }
  | { kind: "result"; set: HskSetRow; essay: HskEssayRow; review?: boolean };

const PART_KEY = "daily:hsk-speak-part";

/** 오래된 임시 저장 답은 치운다 (2주) */
function sweepDrafts() {
  try {
    const cutoff = Date.now() - 14 * 86_400_000;
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (!k?.startsWith("daily:hsk-speak:")) continue;
      const at = Number(JSON.parse(localStorage.getItem(k) ?? "{}").at ?? 0);
      if (at < cutoff) localStorage.removeItem(k);
    }
  } catch {}
}

export function HskSpeakingPanel({ aiAvailable }: { aiAvailable: boolean }) {
  const level = HSK_SPEAK_LEVEL;
  const toast = useToast();
  const summary = useHskComposeSummary("speaking", level);
  const take = useTakeHskSet();
  const generate = useGenerateHsk();
  const refill = useGenerateHsk();
  const [part, setPart] = React.useState<HskSpeakPart>(1);
  const refilling = useHskRefilling(level, part, "speaking");
  const [type, setType] = React.useState<HskSpeakingType | null>(null);
  const [view, setView] = React.useState<View>({ kind: "home" });
  const topRef = React.useRef<HTMLDivElement>(null);
  const waiting = React.useRef(0);

  React.useEffect(() => {
    try {
      const v = Number(localStorage.getItem(PART_KEY));
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (v === 1 || v === 2 || v === 3) setPart(v);
    } catch {}
    sweepDrafts();
  }, []);
  function changePart(p: HskSpeakPart) {
    setPart(p);
    setType(null);
    try {
      localStorage.setItem(PART_KEY, String(p));
    } catch {}
  }

  const go = (v: View) => {
    setView(v);
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  /** 풀이 모자라면 백그라운드로 하나씩 채운다 (유형은 랜덤) */
  const pool = summary.data ? (summary.data.pools[part] ?? 0) : undefined;
  React.useEffect(() => {
    if (!aiAvailable || pool === undefined || refill.isError) return;
    if (pool + refilling < HSK_POOL_TARGET && refilling === 0) {
      refill.mutate({ section: "speaking", level, part, serve: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiAvailable, pool, level, part, refilling, refill.isError]);

  async function start() {
    let ticket = -1;
    const topic = type ? HSK_SPEAK_TYPES[type].label : null;
    try {
      const set = await take.mutateAsync({ section: "speaking", level, part, topic });
      if (set) return go({ kind: "solve", set, mode: "first" });
      go({ kind: "generating", part });
      ticket = ++waiting.current;
      const fresh = await generate.mutateAsync({ section: "speaking", level, part, topic, serve: true });
      if (ticket !== waiting.current) return void returnHskToPool(fresh.id).then(() => summary.refetch());
      go({ kind: "solve", set: fresh, mode: "first" });
    } catch (e) {
      if (ticket !== -1 && ticket !== waiting.current) return;
      go({ kind: "home" });
      toast.push({ tone: "error", title: "문제를 준비하지 못했습니다", description: e instanceof Error ? e.message : undefined });
    }
  }

  return (
    <div ref={topRef} className="scroll-mt-6">
      {view.kind === "generating" ? (
        <HskGenerating
          similar={false}
          speaking={view.part}
          onCancel={() => {
            waiting.current++;
            go({ kind: "home" });
          }}
        />
      ) : view.kind === "solve" ? (
        <SpeakingSolve
          key={`${view.set.id}:${view.mode}`}
          set={view.set}
          mode={view.mode}
          onQuit={(returned) => {
            go({ kind: "home" });
            if (returned) void returnHskToPool(view.set.id).then(() => summary.refetch());
          }}
          onDone={(essay) => go({ kind: "result", set: view.set, essay })}
        />
      ) : view.kind === "result" ? (
        <SpeakingResult
          set={view.set}
          essay={view.essay}
          onHome={() => go({ kind: "home" })}
          onRetry={() => go({ kind: "solve", set: view.set, mode: "retry" })}
          onNext={view.review ? undefined : start}
        />
      ) : (
        <Home
          level={level}
          part={part}
          onPart={changePart}
          type={type}
          onType={setType}
          loading={summary.isPending}
          data={summary.data}
          onStart={start}
          starting={take.isPending}
          refilling={refilling > 0}
          aiAvailable={aiAvailable}
          onOpen={(e) => go({ kind: "result", set: e.hsk_sets, essay: e, review: true })}
        />
      )}
    </div>
  );
}

/* ───────── 첫 화면 ───────── */

function Home({
  level,
  part,
  onPart,
  type,
  onType,
  loading,
  data,
  onStart,
  starting,
  refilling,
  aiAvailable,
  onOpen,
}: {
  level: number;
  part: HskSpeakPart;
  onPart: (p: HskSpeakPart) => void;
  type: HskSpeakingType | null;
  onType: (t: HskSpeakingType | null) => void;
  loading: boolean;
  data: ReturnType<typeof useHskComposeSummary>["data"];
  onStart: () => void;
  starting: boolean;
  refilling: boolean;
  aiAvailable: boolean;
  onOpen: (e: HskEssayWithSet) => void;
}) {
  const today = useToday() ?? todayKey();
  const meta = hskSpeakPartMeta(part);

  return (
    <div className="space-y-8">
      <Card className="overflow-hidden">
        <CardBody className="space-y-5">
          <div className="flex flex-wrap items-start gap-4">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <Mic className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-heading font-semibold">
                HSK {level}급 말하기 · {meta.label}
                <Badge tone="accent" className="ml-2 align-middle">HSK 3.0</Badge>
              </p>
              <p className="text-caption text-muted">
                {meta.desc}. 시험처럼 준비 · 답변 시간을 재며 말할 내용을 중국어로 타이핑하면, AI가 점수와 고칠 곳, 모범답변을 보여 줘요.
              </p>
            </div>
          </div>

          <Segmented<string>
            value={String(part)}
            onChange={(v) => onPart(Number(v) as HskSpeakPart)}
            fullWidth
            options={HSK_SPEAK_PART_LIST.map((p) => ({
              value: String(p),
              label: (
                <span className="flex flex-col items-center leading-tight sm:flex-row sm:gap-1">
                  <span className="text-micro opacity-70 sm:text-caption sm:opacity-100">{hskSpeakPartMeta(p).short}</span>
                  <span className="hidden sm:inline">·</span>
                  <span className="sm:hidden">{hskSpeakPartMeta(p).tab}</span>
                  <span className="hidden sm:inline">{hskSpeakPartMeta(p).label}</span>
                </span>
              ),
            }))}
          />

          <ul className="grid grid-cols-3 gap-2 text-center">
            <li className="rounded-lg bg-surface-2/70 px-2 py-2">
              <p className="text-micro text-subtle">준비 시간</p>
              <p className="text-body font-semibold tabular">{meta.prepSec ? mmss(meta.prepSec) : "없음"}</p>
              <p className="text-micro text-subtle">{meta.prepSec ? "메모할 수 있어요" : "듣고 바로 답해요"}</p>
            </li>
            <li className="rounded-lg bg-surface-2/70 px-2 py-2">
              <p className="text-micro text-subtle">답변 시간</p>
              <p className="text-body font-semibold tabular">{mmss(meta.answerSec)}</p>
              <p className="text-micro text-subtle">권장 {meta.minChars}자 이상</p>
            </li>
            <li className="rounded-lg bg-surface-2/70 px-2 py-2">
              <p className="text-micro text-subtle">실제 시험</p>
              <p className="text-body font-semibold tabular">{meta.perExam}문제</p>
              <p className="text-micro text-subtle">{part === 1 ? "음성은 한 번만" : part === 2 ? "사진 세 장" : "질문은 글로만"}</p>
            </li>
          </ul>

          <div className="space-y-2">
            <p className="text-caption font-medium text-muted">급수</p>
            <div className="flex flex-wrap gap-1.5">
              {HSK_LEVELS.map((l) => {
                const open = HSK_SPEAK_LEVELS.includes(l);
                return (
                  <Chip
                    key={l}
                    size="sm"
                    selected={l === level}
                    disabled={!open}
                    title={open ? "새 HSK(HSK 3.0) 5급 형식" : "준비 중"}
                    className={cn(!open && "opacity-40")}
                  >
                    {l}급{l === 5 && <span className="text-micro opacity-70">3.0</span>}
                  </Chip>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-caption font-medium text-muted">유형</p>
            <div className="flex flex-wrap gap-1.5">
              <Chip size="sm" selected={type === null} onClick={() => onType(null)}>
                <Shuffle className="size-3.5" /> 랜덤
              </Chip>
              {speakTypesOf(part).map((t) => (
                <Chip key={t} size="sm" selected={type === t} onClick={() => onType(type === t ? null : t)} title={HSK_SPEAK_TYPES[t].book}>
                  {HSK_SPEAK_TYPES[t].label}
                </Chip>
              ))}
            </div>
            <p className="text-micro text-subtle">
              {type ? HSK_SPEAK_TYPES[type].book : speakTypesOf(part).map((t) => HSK_SPEAK_TYPES[t].book).join(" · ")}
            </p>
          </div>

          <p className="flex gap-2 rounded-lg bg-surface-2/70 px-3 py-2.5 text-caption leading-relaxed text-muted">
            <Keyboard className="mt-0.5 size-4 shrink-0 text-accent" />
            <span>
              녹음 대신 <b className="text-foreground">말할 내용을 그대로 타이핑</b>해요. 말하듯 짧고 분명한 문장으로 쓰면 되고, 문장부호는 채점하지
              않아요. 말로 하면 얼마나 걸릴지는 1초에 2자쯤으로 어림해 보여 줘요.
            </span>
          </p>

          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
            <p className="flex-1 text-caption text-subtle">
              {loading ? (
                "준비된 문제 확인 중…"
              ) : (
                <>
                  준비된 문제 <b className="tabular text-foreground">{data?.pools[part] ?? 0}</b>개
                  {refilling && <span className="ml-1.5 text-accent">· 하나 더 만드는 중</span>}
                  {type && <span className="ml-1.5">· {HSK_SPEAK_TYPES[type].label} 유형은 없으면 새로 만들어요</span>}
                </>
              )}
            </p>
            <Button onClick={onStart} loading={starting} disabled={!aiAvailable && !data?.pools[part]} size="lg">
              <Sparkles className="size-4" /> 말하기 시작
            </Button>
          </div>
          {!aiAvailable && <p className="text-caption text-warning">OPENAI_API_KEY 가 설정되지 않아 새 문제를 만들거나 채점할 수 없습니다.</p>}
        </CardBody>
      </Card>

      <div className="grid grid-cols-3 gap-3">
        <StatTile label="답한 문제" value={data?.stats.essays ?? 0} unit="개" />
        <StatTile label="평균 점수" value={data?.stats.average ?? "–"} unit={data?.stats.average == null ? undefined : "점"} />
        <StatTile label="최고 점수" value={data?.stats.best ?? "–"} unit={data?.stats.best == null ? undefined : "점"} />
      </div>

      <section className="space-y-3">
        <SectionTitle>최근에 답한 문제</SectionTitle>
        {loading ? (
          <Skeleton className="h-24" />
        ) : !data?.recent.length ? (
          <EmptyState
            icon={<Mic className="size-5" />}
            title="아직 답한 문제가 없어요"
            description="답을 내면 점수와 고칠 곳이 여기에 쌓여요. 같은 문제에 다시 답해서 점수를 올려 보세요."
          />
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
            {data.recent.map((e) => {
              const band = scoreBand(e.score);
              const pm = hskSpeakPartMeta(e.hsk_sets.part);
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(e)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2"
                  >
                    <span
                      className={cn(
                        "flex h-7 min-w-11 items-center justify-center rounded-full px-2 text-caption font-semibold tabular",
                        band.tone === "success" && "bg-success-soft text-success",
                        band.tone === "accent" && "bg-accent-soft text-accent",
                        band.tone === "warning" && "bg-warning-soft text-warning",
                        band.tone === "danger" && "bg-danger-soft text-danger",
                      )}
                    >
                      {e.score}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-body font-medium">{e.hsk_sets.speaking?.gist_ko || e.hsk_sets.passage}</p>
                      <p className="text-micro text-subtle">
                        {pm.short} · {pm.label} · {e.hsk_sets.topic} · {e.chars}자
                        {e.mode === "retry" && " · 다시 답하기"} · {relativeDayLabel(todayKey(new Date(e.created_at)), today)}
                      </p>
                    </div>
                    <ChevronRight className="size-4 text-subtle" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

/* ───────── 답하기 (시험 화면) ───────── */

/** ready: 1부분 듣기 전 · listen: 듣는 중 · prep: 2·3부분 준비 · answer: 답변 */
type Phase = "ready" | "listen" | "prep" | "answer";

interface Draft {
  phase: Exclude<Phase, "listen">;
  memo: string;
  text: string;
  hint: boolean;
  replays: number;
  prepSec: number;
  answerSec: number;
  at: number;
}

function readDraft(setId: string): Draft | null {
  try {
    const raw = localStorage.getItem(speakDraftKey(setId));
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}

/** 준비 · 답변에 쓴 시간: 단계가 바뀔 때 앞 단계 시간을 쌓는다 */
interface Clock {
  phase: Phase;
  since: number;
  prep: number;
  answer: number;
}

/** 채점을 기다리는 동안 (보통 15~30초) */
const GRADE_STEPS = ["말해야 할 내용을 빠짐없이 말했는지 보는 중", "문장마다 문법 · 단어를 고치는 중", "점수를 매기고 교정본을 만드는 중"];

/** 음수도 (초과 시간) */
const clockText = (sec: number) => (sec < 0 ? `+${mmss(-sec)}` : mmss(sec));

export function SpeakingSolve({
  set,
  mode,
  onDone,
  onQuit,
}: {
  set: HskSetRow;
  mode: "first" | "retry";
  onDone: (essay: HskEssayRow) => void;
  /** returned: 처음 답하기를 그만둬서 문제를 풀로 돌려놓을지 */
  onQuit: (returned: boolean) => void;
}) {
  const task = set.speaking!;
  const retell = task.kind === "retell";
  const toast = useToast();
  const submit = useSubmitEssay();
  const player = useListenPlayer(set);
  // 다시 답하기는 처음부터 (처음 답하기만 임시 저장을 이어 한다)
  const [restored] = React.useState(() => (mode === "first" ? readDraft(set.id) : null));
  const [clock, setClock] = React.useState<Clock>(() => ({
    phase: restored?.phase ?? (retell ? "ready" : "prep"),
    since: Date.now(),
    prep: restored?.prepSec ?? 0,
    answer: restored?.answerSec ?? 0,
  }));
  const [now, setNow] = React.useState(() => Date.now());
  const [memo, setMemo] = React.useState(restored?.memo ?? "");
  const [text, setText] = React.useState(restored?.text ?? "");
  const [hint, setHint] = React.useState(restored?.hint ?? false);
  const [replays, setReplays] = React.useState(restored?.replays ?? 0);
  const [showHint, setShowHint] = React.useState(false);
  const [showFrame, setShowFrame] = React.useState(false);
  const [showKo, setShowKo] = React.useState(false);
  const [heard, setHeard] = React.useState(0);
  const [confirmShort, setConfirmShort] = React.useState(false);
  const [gradeStep, setGradeStep] = React.useState(0);
  const answerRef = React.useRef<HTMLTextAreaElement>(null);

  const phase = clock.phase;
  // 0.5초마다 시계를 다시 그리고, 준비 시간이 끝나면 답변으로 넘긴다 (시험처럼)
  const clockRef = React.useRef(clock);
  const memoRef = React.useRef(memo);
  React.useEffect(() => {
    clockRef.current = clock;
    memoRef.current = memo;
  }, [clock, memo]);
  React.useEffect(() => {
    const t = setInterval(() => {
      const at = Date.now();
      setNow(at);
      const c = clockRef.current;
      if (c.phase === "prep" && c.prep + Math.floor((at - c.since) / 1000) >= task.prep_sec) {
        // 답변 시간은 준비 시간이 끝난 그 순간부터 흐른다 (시험처럼. 탭을 떠나 있어 늦게 알아채도)
        const next: Clock = { phase: "answer", since: c.since + (task.prep_sec - c.prep) * 1000, prep: task.prep_sec, answer: c.answer };
        clockRef.current = next;
        setClock(next);
        requestAnimationFrame(() => answerRef.current?.focus({ preventScroll: true }));
        toast.push({
          tone: "info",
          title: "준비 시간이 끝났어요",
          description: memoRef.current.trim() ? "이제 답하세요. 메모는 계속 보여요." : "이제 답하세요.",
        });
      }
    }, 500);
    return () => clearInterval(t);
    // toast 는 늘 같은 일을 한다 (ref · setState 는 안정적)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.prep_sec]);
  const running = Math.max(0, Math.floor((now - clock.since) / 1000));
  const prepSec = clock.prep + (phase === "prep" ? running : 0);
  const answerSec = clock.answer + (phase === "answer" ? running : 0);

  function enter(next: Phase) {
    const t = Date.now();
    setClock((c) => {
      const run = Math.max(0, Math.floor((t - c.since) / 1000));
      return {
        phase: next,
        since: t,
        prep: c.prep + (c.phase === "prep" ? run : 0),
        answer: c.answer + (c.phase === "answer" ? run : 0),
      };
    });
    setNow(t);
    if (next === "answer") requestAnimationFrame(() => answerRef.current?.focus({ preventScroll: true }));
  }

  const prepLeft = task.prep_sec - prepSec;

  /** 지금 상태를 임시 저장 (처음 답하기만). 듣는 중이면 듣기 전으로 */
  const saveDraft = React.useCallback(
    (c: { phase: Phase; prepSec: number; answerSec: number }) => {
      if (mode !== "first") return;
      try {
        if (!memo.trim() && !text.trim() && c.phase === (retell ? "ready" : "prep") && !c.prepSec) return;
        const d: Draft = {
          phase: c.phase === "listen" ? "ready" : c.phase,
          memo,
          text,
          hint,
          replays,
          prepSec: c.prepSec,
          answerSec: c.answerSec,
          at: Date.now(),
        };
        localStorage.setItem(speakDraftKey(set.id), JSON.stringify(d));
      } catch {}
    },
    [mode, memo, text, hint, replays, retell, set.id],
  );
  // 쓰는 대로 · 단계가 바뀔 때 저장 (시간은 그때의 것)
  React.useEffect(() => {
    saveDraft({ phase, prepSec, answerSec });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveDraft, phase]);

  React.useEffect(() => {
    if (!submit.isPending) return;
    const t = setInterval(() => setGradeStep((s) => Math.min(s + 1, GRADE_STEPS.length - 1)), 7000);
    return () => clearInterval(t);
  }, [submit.isPending]);

  /* 1부분 듣기 */
  const steps = React.useMemo(() => (set.script?.groups[0] ? groupSequence(set.script.groups[0], 0) : []), [set.script]);
  const lineCount = set.script?.groups[0]?.lines.length ?? 0;
  const onStep = (clip: string) => {
    const li = Number(CLIP_ID.exec(clip)?.[3] ?? -1);
    if (li >= 0) setHeard(li + 1);
  };
  async function listen() {
    enter("listen");
    setHeard(0);
    const ok = await player.play("listen", steps, onStep);
    if (ok === true) enter("answer");
    else if (ok === false) toast.push({ tone: "error", title: "소리를 내지 못했어요", description: "다시 듣기를 눌러 주세요." });
  }
  function listenAgain() {
    if (player.playing?.key === "again") return player.stop();
    setReplays((n) => n + 1);
    setHeard(0);
    void player.play("again", steps, onStep).then((ok) => {
      if (ok === false) toast.push({ tone: "error", title: "소리를 내지 못했어요", description: "한 번 더 눌러 주세요." });
    });
  }

  const chars = countChars(text);
  const enough = chars >= task.min_chars;
  const canSubmit = phase === "answer" && countHan(text) >= 10 && !submit.isPending;
  const answerLeft = task.answer_sec - answerSec;

  function openHint() {
    setShowHint((v) => !v);
    setHint(true);
  }

  function send() {
    setConfirmShort(false);
    setGradeStep(0);
    player.stop();
    submit.mutate(
      {
        set_id: set.id,
        mode,
        body: text,
        duration_sec: answerSec,
        used_hint: hint,
        level: set.level,
        section: "speaking",
        memo: memo.trim() || undefined,
        prep_sec: retell ? undefined : prepSec,
        replays,
      },
      {
        onSuccess: (essay) => {
          try {
            localStorage.removeItem(speakDraftKey(set.id));
          } catch {}
          onDone(essay);
        },
        onError: (e) => toast.push({ tone: "error", title: "채점하지 못했습니다", description: e.message }),
      },
    );
  }

  function quit() {
    player.stop();
    saveDraft({ phase, prepSec, answerSec });
    if (mode === "first") {
      const kept = !!(memo.trim() || text.trim());
      toast.push({
        tone: "info",
        title: kept ? "답하던 것을 이 기기에 저장해 두었어요" : "문제를 준비된 문제로 돌려놓았어요",
        description: kept ? "이 문제가 다시 나오면 이어서 할 수 있어요." : undefined,
      });
    }
    onQuit(mode === "first");
  }

  const tools = (
    <div className="flex flex-wrap items-center gap-1.5">
      <Button variant={showFrame ? "secondary" : "ghost"} size="sm" onClick={() => setShowFrame((v) => !v)} aria-pressed={showFrame}>
        <ListTree className="size-3.5" /> 답변 틀
      </Button>
      <Button
        variant={showHint ? "secondary" : "ghost"}
        size="sm"
        onClick={openHint}
        aria-pressed={showHint}
        title="이 문제에 쓸 만한 표현 5~7개. 열면 기록에 '힌트 봄'으로 남아요"
      >
        <Lightbulb className="size-3.5" /> 표현 힌트
      </Button>
      {hint && <span className="text-micro text-subtle">힌트 봄</span>}
    </div>
  );
  const helpers = (
    <>
      {showFrame && <FramePanel part={set.part} set={set} />}
      {showHint && (
        <ul className="flex flex-wrap gap-1.5 animate-fade-in">
          {task.expressions.map((e) => (
            <li key={e.zh} className="rounded-lg bg-surface-2 px-2.5 py-1.5">
              <p lang="zh-CN" className="text-body font-semibold leading-tight">
                {e.zh}
              </p>
              <p className="text-micro text-subtle">
                {e.pinyin} · {e.ko}
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  );

  return (
    <div className="space-y-5 pb-24">
      <SpeakingHeader
        set={set}
        right={
          <Button variant="ghost" size="sm" onClick={quit} disabled={submit.isPending}>
            <LogOut className="size-3.5" /> 그만두기
          </Button>
        }
        badge={
          mode === "retry" ? <Badge tone="warning">다시 답하기</Badge> : restored ? <Badge>이어서</Badge> : undefined
        }
      />

      <PhaseSteps retell={retell} phase={phase} />

      {/* 문제 */}
      {retell ? (
        <Card>
          <CardBody className="space-y-4">
            <p lang="zh-CN" className="text-[1.0625rem] font-medium leading-relaxed">
              {task.prompt}
            </p>
            {showKo && <p className="rounded-lg bg-surface-2 px-3.5 py-2.5 text-caption leading-relaxed text-muted">{task.prompt_ko}</p>}
            {phase === "ready" ? (
              <div className="space-y-4 rounded-xl border border-dashed border-border px-4 py-5 text-center">
                <Headphones className="mx-auto size-7 text-accent" />
                <div className="space-y-1">
                  <p className="text-body font-semibold">30~40초 음성을 한 번 들려줘요</p>
                  <p className="text-caption text-muted">
                    글은 보이지 않아요. 다 들으면 준비 시간 없이 바로 {mmss(task.answer_sec)} 동안 답해요.
                    <br />
                    모든 세부를 외우려 하지 말고 핵심 위주로 기억하세요.
                  </p>
                </div>
                <Button size="lg" onClick={() => void listen()} disabled={!steps.length}>
                  <Play className="size-4" /> 듣기 시작
                </Button>
                <p className="text-micro text-subtle tabular">
                  {player.loaded >= player.total ? "음성 준비 완료" : `음성 받는 중 ${player.loaded}/${player.total}`}
                </p>
              </div>
            ) : phase === "listen" ? (
              <div className="space-y-4 rounded-xl bg-accent-soft/40 px-4 py-6 text-center">
                <Wave className="mx-auto size-7 text-accent" />
                <p className="text-body font-semibold">{player.playing ? "듣는 중" : "잠깐 멈췄어요"}</p>
                <Dots total={lineCount} done={heard} />
                <div className="flex flex-wrap justify-center gap-2">
                  {!player.playing && (
                    <Button variant="secondary" size="sm" onClick={() => void listen()}>
                      <RotateCcw className="size-3.5" /> 처음부터 듣기
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      player.stop();
                      enter("answer");
                    }}
                  >
                    <SkipForward className="size-3.5" /> 바로 답하기
                  </Button>
                </div>
              </div>
            ) : (
              <PlayerBar player={player}>
                <Button variant={player.playing ? "accent" : "ghost"} size="sm" onClick={listenAgain}>
                  {player.playing ? <Wave className="size-3.5" /> : <RotateCcw className="size-3.5" />}
                  {player.playing ? "듣는 중 · 멈추기" : "한 번 더 듣기"}
                </Button>
                {replays > 0 && <span className="text-micro text-warning">다시 들음 {replays}번 · 실제 시험은 한 번만</span>}
              </PlayerBar>
            )}
            <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
              <Button variant={showKo ? "secondary" : "ghost"} size="sm" onClick={() => setShowKo((v) => !v)} aria-pressed={showKo}>
                <Languages className="size-3.5" /> {showKo ? "해석 가리기" : "지시문 해석"}
              </Button>
            </div>
          </CardBody>
        </Card>
      ) : (
        <Card>
          <CardBody className="space-y-4">
            <p lang="zh-CN" className={cn("font-medium leading-relaxed", task.kind === "question" ? "text-[1.25rem]" : "text-[1.0625rem]")}>
              {task.prompt}
            </p>
            {showKo && <p className="rounded-lg bg-surface-2 px-3.5 py-2.5 text-caption leading-relaxed text-muted">{task.prompt_ko}</p>}
            {task.kind === "picture" && <PhotoPanels setId={set.id} className="mx-auto max-w-[44rem]" />}
            <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
              <Button variant={showKo ? "secondary" : "ghost"} size="sm" onClick={() => setShowKo((v) => !v)} aria-pressed={showKo}>
                <Languages className="size-3.5" /> {showKo ? "해석 가리기" : task.kind === "question" ? "질문 해석" : "지시문 해석"}
              </Button>
            </div>
          </CardBody>
        </Card>
      )}

      {/* 준비 (2 · 3부분) */}
      {phase === "prep" && (
        <Card className="border-accent/40">
          <CardBody className="space-y-4">
            <Countdown label="준비 시간" left={prepLeft} total={task.prep_sec}>
              <Button onClick={() => enter("answer")}>
                <Mic className="size-4" /> 준비 끝 · 답하기
              </Button>
            </Countdown>
            <div className="space-y-2">
              <p className="flex items-center gap-1.5 text-caption font-medium text-muted">
                <NotebookPen className="size-3.5" /> 메모 <span className="text-subtle">· 시험에서도 메모할 수 있어요. 한국어 · 키워드도 괜찮아요</span>
              </p>
              <Textarea
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
                autoResize
                placeholder={
                  task.kind === "picture"
                    ? "주인공 · 때와 장소 → 사진 ① → ② → ③ → 감정"
                    : "의견 → 이유 1 · 근거 → 이유 2 · 근거 → 이유 3 · 근거 → 마무리"
                }
                spellCheck={false}
                autoComplete="off"
                className="min-h-32 leading-relaxed"
              />
            </div>
            {tools}
            {helpers}
          </CardBody>
        </Card>
      )}

      {/* 답변 */}
      {phase === "answer" && (
        <Card className={cn(answerLeft < 0 && "border-warning/50")}>
          <CardBody className="space-y-4">
            <Countdown label="답변 시간" left={answerLeft} total={task.answer_sec} />
            {answerLeft < 0 && (
              <p className="rounded-lg bg-warning-soft/60 px-3 py-2 text-caption text-warning">
                답변 시간이 끝났어요. 실제 시험이라면 여기서 녹음이 끝나요. 이어서 써도 되지만, 시간 안에 말하는 연습으로는 지금 내는 게 좋아요.
              </p>
            )}
            {!retell && memo.trim() && (
              <details open className="group rounded-lg bg-surface-2/60 px-3.5 py-2.5">
                <summary className="cursor-pointer text-caption font-medium text-muted">내 메모</summary>
                <p className="mt-1.5 whitespace-pre-wrap text-caption leading-relaxed">{memo}</p>
              </details>
            )}
            <div className="space-y-2">
              <p className="text-caption font-medium text-muted">
                답변 <span className="text-subtle">· 말할 내용을 그대로 중국어로</span>
              </p>
              <Textarea
                ref={answerRef}
                lang="zh-CN"
                value={text}
                onChange={(e) => setText(e.target.value)}
                autoResize
                disabled={submit.isPending}
                placeholder={
                  retell
                    ? "刚才我听到的是关于……的文章。下面我来复述具体内容。……"
                    : task.kind === "picture"
                      ? "上个周末，小王……"
                      : "我认为……。第一，……"
                }
                spellCheck={false}
                autoComplete="off"
                className="min-h-48 text-[1.0625rem] leading-[1.9]"
              />
              <SpokenMeter chars={chars} min={task.min_chars} answerSec={task.answer_sec} />
            </div>
            {tools}
            {helpers}
          </CardBody>
        </Card>
      )}

      {phase === "answer" &&
        (submit.isPending ? (
          <Card className="border-accent/40">
            <CardBody className="flex items-center gap-3">
              <Spinner className="size-5 text-accent" />
              <div className="min-w-0 flex-1">
                <p className="text-body font-semibold">채점하고 있어요</p>
                <p className="text-caption text-muted">{GRADE_STEPS[gradeStep]} · 보통 15~30초</p>
              </div>
            </CardBody>
          </Card>
        ) : (
          <div className="flex flex-wrap items-center justify-end gap-3">
            {!canSubmit && <p className="text-caption text-subtle">중국어로 10자 이상 쓰면 낼 수 있어요</p>}
            <Button size="lg" onClick={() => (enough ? send() : setConfirmShort(true))} disabled={!canSubmit}>
              <Send className="size-4" /> 답 내고 채점받기
            </Button>
          </div>
        ))}

      <Dialog
        open={confirmShort}
        onClose={() => setConfirmShort(false)}
        title={`아직 ${chars}자예요`}
        description={`말로 하면 약 ${mmss(Math.round(chars / 2))}로, 답변 시간 ${mmss(task.answer_sec)}을 채우려면 ${task.min_chars}자 이상은 말해야 해요. 모자란 만큼 분량 점수가 깎이고, 내용 · 구성 점수도 줄어요. 그래도 낼까요?`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmShort(false)}>
              더 쓰기
            </Button>
            <Button onClick={send}>그래도 내기</Button>
          </>
        }
      />
    </div>
  );
}

/** 단계 표시: 듣기 → 답변 / 준비 → 답변 */
function PhaseSteps({ retell, phase }: { retell: boolean; phase: Phase }) {
  const steps = retell
    ? [
        { id: "listen", label: "듣기", on: phase === "ready" || phase === "listen" },
        { id: "answer", label: "답변", on: phase === "answer" },
      ]
    : [
        { id: "prep", label: "준비", on: phase === "prep" },
        { id: "answer", label: "답변", on: phase === "answer" },
      ];
  const at = steps.findIndex((s) => s.on);
  return (
    <ol className="flex items-center gap-2 text-caption">
      {steps.map((s, i) => (
        <li key={s.id} className="flex items-center gap-2">
          {i > 0 && <span className="h-px w-6 bg-border" />}
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium",
              s.on ? "bg-accent text-accent-foreground" : i < at ? "bg-success-soft text-success" : "bg-surface-2 text-subtle",
            )}
          >
            <span className="tabular">{i + 1}</span> {s.label}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** 남은 시간 (끝나면 넘긴 시간을 +로) */
function Countdown({ label, left, total, children }: { label: string; left: number; total: number; children?: React.ReactNode }) {
  const pct = Math.max(0, Math.min(100, (left / total) * 100));
  const tone = left < 0 ? "text-warning" : left <= 15 ? "text-danger" : "text-foreground";
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <Timer className={cn("size-5", left < 0 ? "text-warning" : "text-accent")} />
        <div className="min-w-0 flex-1">
          <p className="text-micro text-subtle">
            {label} {mmss(total)}
          </p>
          <p className={cn("text-[1.75rem] font-semibold leading-none tracking-tight tabular", tone)} aria-live="off">
            {clockText(left)}
            {left < 0 && <span className="ml-2 text-caption font-medium">넘김</span>}
          </p>
        </div>
        {children}
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
        <div
          className={cn("h-full rounded-full transition-[width] duration-500", left <= 15 ? "bg-danger" : "bg-accent")}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

/** 들은 문장 수 (글은 보이지 않게) */
function Dots({ total, done }: { total: number; done: number }) {
  return (
    <div className="flex justify-center gap-1.5" aria-label={`${total}문장 중 ${done}번째`}>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={cn("h-1.5 w-6 rounded-full transition-colors", i < done - 1 ? "bg-accent" : i === done - 1 ? "bg-accent animate-pulse-soft" : "bg-surface-2")}
        />
      ))}
    </div>
  );
}

"use client";

import * as React from "react";
import { ChevronRight, Clock, Grid3x3, Languages, Lightbulb, LogOut, PenLine, Send, Shuffle, Sparkles } from "lucide-react";
import type { HskEssayRow, HskEssayWithSet, HskSetRow, HskWritingType } from "@/lib/types";
import { HSK_LEVELS } from "@/lib/hsk";
import {
  HSK_WRITE_LEVELS,
  HSK_WRITE_PART_LIST,
  HSK_WRITE_TYPES,
  countChars,
  countHan,
  draftKey,
  hskWritePartMeta,
  scoreBand,
  writeTypesOf,
  type HskWritePart,
} from "@/lib/hsk-writing";
import { HSK_POOL_TARGET } from "@/lib/hsk";
import { cn, relativeDayLabel, todayKey } from "@/lib/utils";
import {
  HSK_WRITE_LEVEL,
  returnHskToPool,
  useGenerateHsk,
  useHskRefilling,
  useHskWritingSummary,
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
import { mmss } from "./hsk-solve";
import { ManuscriptGrid, PanelImage, WritingHeader } from "./hsk-writing-bits";
import { WritingResult } from "./hsk-writing-result";

/*
 * HSK 쓰기 탭 (5급, HSK 3.0): 1부분 그림 보고 글쓰기(100자 이상) · 2부분 주제 글쓰기(200자 이상).
 * 독해 · 듣기와 같은 풀(hsk_sets)에서 문제를 꺼내고, 시간을 재며 쓰고, 제출하면 AI 가 채점한다.
 * 쓰는 중인 글은 기기에 임시 저장한다 (그만두면 문제를 풀로 돌려놓아 다음에 이어 쓴다).
 */

type View =
  | { kind: "home" }
  | { kind: "generating"; picture: boolean }
  | { kind: "write"; set: HskSetRow; mode: "first" | "retry" }
  | { kind: "result"; set: HskSetRow; essay: HskEssayRow; review?: boolean };

const PART_KEY = "daily:hsk-write-part";

/** 오래된 임시 저장 글은 치운다 (2주) */
function sweepDrafts() {
  try {
    const cutoff = Date.now() - 14 * 86_400_000;
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (!k?.startsWith("daily:hsk-essay:")) continue;
      const at = Number(JSON.parse(localStorage.getItem(k) ?? "{}").at ?? 0);
      if (at < cutoff) localStorage.removeItem(k);
    }
  } catch {}
}

export function HskWritingPanel({ aiAvailable }: { aiAvailable: boolean }) {
  const level = HSK_WRITE_LEVEL;
  const toast = useToast();
  const summary = useHskWritingSummary(level);
  const take = useTakeHskSet();
  const generate = useGenerateHsk();
  const refill = useGenerateHsk();
  const [part, setPart] = React.useState<HskWritePart>(1);
  const refilling = useHskRefilling(level, part, "writing");
  const [type, setType] = React.useState<HskWritingType | null>(null);
  const [view, setView] = React.useState<View>({ kind: "home" });
  const topRef = React.useRef<HTMLDivElement>(null);
  const waiting = React.useRef(0);

  React.useEffect(() => {
    try {
      const v = Number(localStorage.getItem(PART_KEY));
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (v === 1 || v === 2) setPart(v);
    } catch {}
    sweepDrafts();
  }, []);
  function changePart(p: HskWritePart) {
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
      refill.mutate({ section: "writing", level, part, serve: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiAvailable, pool, level, part, refilling, refill.isError]);

  async function start() {
    let ticket = -1;
    const topic = type ? HSK_WRITE_TYPES[type].label : null;
    try {
      const set = await take.mutateAsync({ section: "writing", level, part, topic });
      if (set) return go({ kind: "write", set, mode: "first" });
      go({ kind: "generating", picture: part === 1 });
      ticket = ++waiting.current;
      const fresh = await generate.mutateAsync({ section: "writing", level, part, topic, serve: true });
      if (ticket !== waiting.current) return void returnHskToPool(fresh.id).then(() => summary.refetch());
      go({ kind: "write", set: fresh, mode: "first" });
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
          writing={view.picture ? "picture" : "topic"}
          onCancel={() => {
            waiting.current++;
            go({ kind: "home" });
          }}
        />
      ) : view.kind === "write" ? (
        <WritingSolve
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
        <WritingResult
          set={view.set}
          essay={view.essay}
          onHome={() => go({ kind: "home" })}
          onRetry={() => go({ kind: "write", set: view.set, mode: "retry" })}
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
  part: HskWritePart;
  onPart: (p: HskWritePart) => void;
  type: HskWritingType | null;
  onType: (t: HskWritingType | null) => void;
  loading: boolean;
  data: ReturnType<typeof useHskWritingSummary>["data"];
  onStart: () => void;
  starting: boolean;
  refilling: boolean;
  aiAvailable: boolean;
  onOpen: (e: HskEssayWithSet) => void;
}) {
  const today = useToday() ?? todayKey();
  const meta = hskWritePartMeta(part);

  return (
    <div className="space-y-8">
      <Card className="overflow-hidden">
        <CardBody className="space-y-5">
          <div className="flex flex-wrap items-start gap-4">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <PenLine className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-heading font-semibold">
                HSK {level}급 쓰기 · {meta.label}
                <Badge tone="accent" className="ml-2 align-middle">HSK 3.0</Badge>
              </p>
              <p className="text-caption text-muted">
                {meta.desc}. 시험처럼 시간을 재며 중국어로 쓰고, 제출하면 AI가 점수와 고칠 곳, 모범답안을 보여 줘요.
              </p>
            </div>
          </div>

          <Segmented<string>
            value={String(part)}
            onChange={(v) => onPart(Number(v) as HskWritePart)}
            fullWidth
            options={HSK_WRITE_PART_LIST.map((p) => ({
              value: String(p),
              label: (
                <span className="flex flex-col items-center leading-tight sm:flex-row sm:gap-1">
                  <span className="text-micro opacity-70 sm:text-caption sm:opacity-100">{hskWritePartMeta(p).short}</span>
                  <span className="hidden sm:inline">·</span>
                  <span>{hskWritePartMeta(p).label}</span>
                </span>
              ),
            }))}
          />

          <div className="space-y-2">
            <p className="text-caption font-medium text-muted">급수</p>
            <div className="flex flex-wrap gap-1.5">
              {HSK_LEVELS.map((l) => {
                const open = HSK_WRITE_LEVELS.includes(l);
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
              {writeTypesOf(part).map((t) => (
                <Chip key={t} size="sm" selected={type === t} onClick={() => onType(type === t ? null : t)} title={HSK_WRITE_TYPES[t].book}>
                  {HSK_WRITE_TYPES[t].label}
                </Chip>
              ))}
            </div>
            <p className="text-micro text-subtle">
              {type ? HSK_WRITE_TYPES[type].book : writeTypesOf(part).map((t) => HSK_WRITE_TYPES[t].book).join(" · ")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
            <p className="flex-1 text-caption text-subtle">
              {loading ? (
                "준비된 문제 확인 중…"
              ) : (
                <>
                  준비된 문제 <b className="tabular text-foreground">{data?.pools[part] ?? 0}</b>개
                  {refilling && <span className="ml-1.5 text-accent">· 하나 더 만드는 중</span>}
                  {type && <span className="ml-1.5">· {HSK_WRITE_TYPES[type].label} 유형은 없으면 새로 만들어요</span>}
                </>
              )}
            </p>
            <Button onClick={onStart} loading={starting} disabled={!aiAvailable && !data?.pools[part]} size="lg">
              <Sparkles className="size-4" /> 글쓰기 시작
            </Button>
          </div>
          {!aiAvailable && <p className="text-caption text-warning">OPENAI_API_KEY 가 설정되지 않아 새 문제를 만들거나 채점할 수 없습니다.</p>}
        </CardBody>
      </Card>

      <div className="grid grid-cols-3 gap-3">
        <StatTile label="쓴 글" value={data?.stats.essays ?? 0} unit="편" />
        <StatTile label="평균 점수" value={data?.stats.average ?? "–"} unit={data?.stats.average == null ? undefined : "점"} />
        <StatTile label="최고 점수" value={data?.stats.best ?? "–"} unit={data?.stats.best == null ? undefined : "점"} />
      </div>

      <section className="space-y-3">
        <SectionTitle>최근에 쓴 글</SectionTitle>
        {loading ? (
          <Skeleton className="h-24" />
        ) : !data?.recent.length ? (
          <EmptyState
            icon={<PenLine className="size-5" />}
            title="아직 쓴 글이 없어요"
            description="글을 내면 점수와 고칠 곳이 여기에 쌓여요. 같은 문제를 다시 써서 점수를 올려 보세요."
          />
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
            {data.recent.map((e) => {
              const band = scoreBand(e.score);
              const pm = hskWritePartMeta(e.hsk_sets.part);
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
                      <p className="truncate text-body font-medium">{e.hsk_sets.writing?.gist_ko || e.hsk_sets.passage}</p>
                      <p className="text-micro text-subtle">
                        {pm.short} · {pm.label} · {e.hsk_sets.topic} · {e.chars}자
                        {e.mode === "retry" && " · 다시 쓰기"} · {relativeDayLabel(todayKey(new Date(e.created_at)), today)}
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

/* ───────── 쓰기 (시험 화면) ───────── */

interface Draft {
  text: string;
  hint: boolean;
  /** 이전에 쓴 시간(초), 이어 쓰면 더한다 */
  sec: number;
  at: number;
}

function readDraft(setId: string): Draft | null {
  try {
    const raw = localStorage.getItem(draftKey(setId));
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}

/** 채점을 기다리는 동안 (보통 15~30초) */
const GRADE_STEPS = ["써야 할 내용을 빠짐없이 썼는지 보는 중", "문장마다 문법 · 단어를 고치는 중", "점수를 매기고 교정본을 만드는 중"];

export function WritingSolve({
  set,
  mode,
  onDone,
  onQuit,
}: {
  set: HskSetRow;
  mode: "first" | "retry";
  onDone: (essay: HskEssayRow) => void;
  /** returned: 처음 쓰기를 그만둬서 문제를 풀로 돌려놓을지 */
  onQuit: (returned: boolean) => void;
}) {
  const task = set.writing!;
  const meta = hskWritePartMeta(set.part);
  const toast = useToast();
  const submit = useSubmitEssay();
  // 다시 쓰기는 빈 종이에서 시작한다 (처음 쓰기만 임시 저장을 이어 쓴다)
  const [restored] = React.useState(() => (mode === "first" ? readDraft(set.id) : null));
  const [text, setText] = React.useState(restored?.text ?? "");
  const [hint, setHint] = React.useState(restored?.hint ?? false);
  const [showHint, setShowHint] = React.useState(false);
  const [showKo, setShowKo] = React.useState(false);
  const [grid, setGrid] = React.useState(false);
  const [confirmShort, setConfirmShort] = React.useState(false);
  const [startedAt] = React.useState(() => Date.now() - (restored?.sec ?? 0) * 1000);
  const [elapsed, setElapsed] = React.useState(restored?.sec ?? 0);
  const [gradeStep, setGradeStep] = React.useState(0);

  React.useEffect(() => {
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(t);
  }, [startedAt]);

  // 쓰는 대로 임시 저장 (처음 쓰기만)
  React.useEffect(() => {
    if (mode !== "first") return;
    try {
      if (text.trim()) localStorage.setItem(draftKey(set.id), JSON.stringify({ text, hint, sec: elapsed, at: Date.now() } satisfies Draft));
    } catch {}
    // 시간은 글이 바뀔 때만 함께 적는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, hint, mode, set.id]);

  React.useEffect(() => {
    if (!submit.isPending) return;
    const t = setInterval(() => setGradeStep((s) => Math.min(s + 1, GRADE_STEPS.length - 1)), 7000);
    return () => clearInterval(t);
  }, [submit.isPending]);

  const chars = countChars(text);
  const enough = chars >= task.min_chars;
  const overTime = elapsed > meta.targetMin * 60;
  const canSubmit = countHan(text) >= 10 && !submit.isPending;

  function openHint() {
    setShowHint((v) => !v);
    setHint(true);
  }

  function send() {
    setConfirmShort(false);
    setGradeStep(0);
    submit.mutate(
      { set_id: set.id, mode, body: text, duration_sec: elapsed, used_hint: hint, level: set.level },
      {
        onSuccess: (essay) => {
          try {
            localStorage.removeItem(draftKey(set.id));
          } catch {}
          onDone(essay);
        },
        onError: (e) => toast.push({ tone: "error", title: "채점하지 못했습니다", description: e.message }),
      },
    );
  }

  function quit() {
    if (mode === "first") {
      toast.push({
        tone: "info",
        title: text.trim() ? "쓰던 글을 이 기기에 저장해 두었어요" : "문제를 준비된 문제로 돌려놓았어요",
        description: text.trim() ? "이 문제가 다시 나오면 이어서 쓸 수 있어요." : undefined,
      });
    }
    onQuit(mode === "first");
  }

  return (
    <div className="space-y-5 pb-24">
      <WritingHeader
        set={set}
        right={
          <div className="flex items-center gap-2">
            <span
              className={cn("inline-flex items-center gap-1 text-caption tabular", overTime ? "text-warning" : "text-subtle")}
              title={`목표 ${meta.targetMin}분 (연습용)`}
            >
              <Clock className="size-3.5" /> {mmss(elapsed)}
              <span className="text-micro opacity-80">/ {meta.targetMin}:00</span>
            </span>
            <Button variant="ghost" size="sm" onClick={quit} disabled={submit.isPending}>
              <LogOut className="size-3.5" /> 그만두기
            </Button>
          </div>
        }
        badge={mode === "retry" ? <Badge tone="warning">다시 쓰기</Badge> : undefined}
      />

      {/* 문제 */}
      <Card>
        <CardBody className="space-y-4">
          <p lang="zh-CN" className="text-[1.125rem] font-medium leading-relaxed">
            {task.prompt}
          </p>
          {showKo && <p className="rounded-lg bg-surface-2 px-3.5 py-2.5 text-caption leading-relaxed text-muted">{task.prompt_ko}</p>}
          {task.kind === "picture" && <PanelImage setId={set.id} className="mx-auto max-w-[34rem]" />}
          <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
            <Button variant={showKo ? "secondary" : "ghost"} size="sm" onClick={() => setShowKo((v) => !v)} aria-pressed={showKo}>
              <Languages className="size-3.5" /> {showKo ? "해석 가리기" : "제시문 해석"}
            </Button>
            <Button
              variant={showHint ? "secondary" : "ghost"}
              size="sm"
              onClick={openHint}
              aria-pressed={showHint}
              title="교재 STEP 1처럼 쓸 만한 표현 6~7개. 열면 기록에 '힌트 봄'으로 남아요"
            >
              <Lightbulb className="size-3.5" /> 표현 힌트
            </Button>
            {hint && <span className="text-micro text-subtle">힌트 봄</span>}
          </div>
          {showHint && (
            <ul className="flex flex-wrap gap-1.5 animate-fade-in">
              {task.expressions.map((e) => (
                <li key={e.zh} className="rounded-lg bg-surface-2 px-2.5 py-1.5">
                  <p lang="zh-CN" className="text-body font-semibold leading-tight">{e.zh}</p>
                  <p className="text-micro text-subtle">
                    {e.pinyin} · {e.ko}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      {/* 답안 */}
      <Card>
        <CardBody className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="flex-1 text-caption font-medium text-muted">
              답안 <span className="text-subtle">· 단락은 줄을 바꿔 나눠요</span>
            </p>
            <Button variant={grid ? "secondary" : "ghost"} size="sm" onClick={() => setGrid((v) => !v)} aria-pressed={grid}>
              <Grid3x3 className="size-3.5" /> 원고지로 보기
            </Button>
          </div>
          <Textarea
            lang="zh-CN"
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoResize
            disabled={submit.isPending}
            placeholder={`여기에 중국어로 ${task.min_chars}자 이상 쓰세요.`}
            spellCheck={false}
            autoComplete="off"
            className="min-h-56 text-[1.0625rem] leading-[1.9]"
          />
          <CharMeter chars={chars} min={task.min_chars} />
          {grid && <ManuscriptGrid text={text} minChars={task.min_chars} className="animate-fade-in pt-1" />}
        </CardBody>
      </Card>

      {submit.isPending ? (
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
          {!canSubmit && <p className="text-caption text-subtle">중국어로 10자 이상 쓰면 제출할 수 있어요</p>}
          <Button size="lg" onClick={() => (enough ? send() : setConfirmShort(true))} disabled={!canSubmit}>
            <Send className="size-4" /> 제출하고 채점받기
          </Button>
        </div>
      )}

      <Dialog
        open={confirmShort}
        onClose={() => setConfirmShort(false)}
        title={`아직 ${chars}자예요`}
        description={`이 문제는 ${task.min_chars}자 이상 써야 해요. 모자란 만큼 분량 점수가 깎이고, 내용 · 구성 점수도 줄어요. 그래도 낼까요?`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmShort(false)}>
              더 쓰기
            </Button>
            <Button onClick={send}>그래도 제출</Button>
          </>
        }
      />
    </div>
  );
}

/** 글자 수 막대: 최소 글자 수까지 채우면 초록 */
function CharMeter({ chars, min }: { chars: number; min: number }) {
  const pct = Math.min(100, Math.round((chars / min) * 100));
  const enough = chars >= min;
  return (
    <div className="space-y-1.5">
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
        <div className={cn("h-full rounded-full transition-[width]", enough ? "bg-success" : "bg-accent")} style={{ width: `${pct}%` }} />
      </div>
      <p className="flex flex-wrap items-baseline gap-x-2 text-caption">
        <span className={cn("font-semibold tabular", enough ? "text-success" : "text-foreground")}>{chars}자</span>
        <span className="text-subtle">
          / {min}자 이상 {enough ? "· 채웠어요" : `· ${min - chars}자 더`}
        </span>
        <span className="ml-auto text-micro text-subtle">공백 · 줄바꿈 빼고 문장부호 포함 (원고지 칸 기준)</span>
      </p>
    </div>
  );
}

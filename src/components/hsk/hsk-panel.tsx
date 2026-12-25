"use client";

import * as React from "react";
import { BookOpenCheck, Headphones, Lightbulb, RotateCcw, Shuffle, Sparkles } from "lucide-react";
import type { HskGraded, HskRecentSet, HskSection, HskSetRow } from "@/lib/types";
import {
  HSK_LEVELS,
  HSK_OPEN_LEVELS,
  HSK_PART_LIST,
  HSK_PARTS,
  HSK_POOL_TARGET,
  HSK_TOPICS,
  hskPartMeta,
  hskSetOpening,
  isHskLevel,
  isOrderSet,
  type HskLevel,
  type HskPart,
} from "@/lib/hsk";
import { HSK_LISTEN_LEVELS, HSK_LISTEN_PART_LIST, HSK_LISTEN_PARTS, hskListenPartMeta } from "@/lib/hsk-listening";
import { cn, relativeDayLabel, todayKey } from "@/lib/utils";
import {
  returnHskToPool,
  useGenerateHsk,
  useHskRefilling,
  useHskSummary,
  useTakeHskSet,
  useToday,
} from "@/lib/query/hooks";
import { ZhButton } from "@/components/chinese/zh-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { SectionTitle } from "@/components/ui/page-header";
import { Segmented } from "@/components/ui/segmented";
import { StatTile } from "@/components/ui/stat-tile";
import { useToast } from "@/components/ui/toast";
import { HskResult, HskSolve } from "./hsk-solve";
import { ReadingResult, ReadingSolve } from "./hsk-reading";
import { ListeningResult, ListeningSolve } from "./hsk-listening";
import { HskGenerating } from "./hsk-generating";

type View =
  | { kind: "home" }
  | { kind: "generating"; order: boolean; listening: boolean }
  | { kind: "solve"; set: HskSetRow; mode: "first" | "retry" }
  | {
      kind: "result";
      set: HskSetRow;
      mode: "first" | "retry";
      selected: Record<string, number>;
      graded: HskGraded[];
      duration: number | null;
      /** 지난 기록을 다시 볼 때는 "다음 세트"를 숨긴다 */
      review?: boolean;
    };

/** 영역별: 기억해 둘 키 · 열린 급수 · 부분 */
const SECTION = {
  reading: {
    partKey: "daily:hsk-part",
    levelKey: "daily:hsk-level",
    levels: HSK_OPEN_LEVELS,
    defaultLevel: 6 as HskLevel,
    parts: HSK_PART_LIST as readonly number[],
    hasPart: (p: number) => p in HSK_PARTS,
    name: "독해",
    unitWord: "빈칸",
  },
  listening: {
    partKey: "daily:hsk-listen-part",
    levelKey: "daily:hsk-listen-level",
    levels: HSK_LISTEN_LEVELS,
    defaultLevel: 5 as HskLevel,
    parts: HSK_LISTEN_PART_LIST as readonly number[],
    hasPart: (p: number) => p in HSK_LISTEN_PARTS,
    name: "듣기",
    unitWord: "문항",
  },
} as const;
/** 객관식 영역 (쓰기 · 말하기는 hsk-writing.tsx · hsk-speaking.tsx 가 따로 맡는다) */
type ChoiceSection = Exclude<HskSection, "writing" | "speaking">;
type SectionConf = (typeof SECTION)[ChoiceSection];

/** 부분 이름 · 설명 (영역에 따라) */
const partMeta = (section: HskSection, level: number, part: number) =>
  section === "listening" ? hskListenPartMeta(part) : hskPartMeta(level, part);

/** 중국어 페이지 · 독해 / 듣기 탭 */
export function HskPanel({ aiAvailable, section = "reading" }: { aiAvailable: boolean; section?: ChoiceSection }) {
  const conf = SECTION[section];
  const listening = section === "listening";
  const toast = useToast();
  const [level, setLevel] = React.useState<HskLevel>(conf.defaultLevel);
  const summary = useHskSummary(level, section);
  const take = useTakeHskSet();
  const generate = useGenerateHsk();
  // 풀 채우기는 따로: 바로 풀 세트를 만드는 요청과 섞이지 않게
  const refill = useGenerateHsk();
  const [part, setPart] = React.useState<HskPart>(1);
  const refilling = useHskRefilling(level, part, section);
  const [view, setView] = React.useState<View>({ kind: "home" });
  const [topic, setTopic] = React.useState<string | null>(null);

  // 마지막으로 고른 급수 · 부분 (기기별, 영역별)
  React.useEffect(() => {
    try {
      const v = Number(localStorage.getItem(conf.partKey));
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (conf.hasPart(v)) setPart(v as HskPart);
      const l = Number(localStorage.getItem(conf.levelKey));
      if (isHskLevel(l) && conf.levels.includes(l)) setLevel(l);
    } catch {}
  }, [conf]);
  function changeLevel(l: HskLevel) {
    setLevel(l);
    try {
      localStorage.setItem(conf.levelKey, String(l));
    } catch {}
  }
  function changePart(p: HskPart) {
    setPart(p);
    try {
      localStorage.setItem(conf.partKey, String(p));
    } catch {}
  }
  const topRef = React.useRef<HTMLDivElement>(null);
  /** 지금 기다리는 생성 요청. 돌아가기를 누르면 바뀌어서, 늦게 끝난 결과가 화면을 덮지 않는다 */
  const waiting = React.useRef(0);

  const go = (v: View) => {
    setView(v);
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  /** 풀이 모자라면 백그라운드로 하나씩 채운다 (주제는 랜덤) */
  const pool = summary.data ? (summary.data.pools[part] ?? 0) : undefined;
  React.useEffect(() => {
    // 한 번 실패하면 이 화면에서는 다시 시도하지 않는다 (같은 오류로 계속 부르지 않게)
    if (!aiAvailable || pool === undefined || refill.isError) return;
    if (pool + refilling < HSK_POOL_TARGET && refilling === 0) {
      refill.mutate({ section, level, part, serve: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiAvailable, pool, section, level, part, refilling, refill.isError]);

  async function start() {
    let ticket = -1;
    try {
      const set = await take.mutateAsync({ section, level, part, topic });
      if (set) return go({ kind: "solve", set, mode: "first" });
      go({ kind: "generating", order: !listening && isOrderSet({ level, part }), listening });
      ticket = ++waiting.current;
      const fresh = await generate.mutateAsync({ section, level, part, topic, serve: true });
      if (ticket !== waiting.current) return void returnHskToPool(fresh.id).then(() => summary.refetch());
      go({ kind: "solve", set: fresh, mode: "first" });
    } catch (e) {
      if (ticket !== -1 && ticket !== waiting.current) return;
      go({ kind: "home" });
      toast.push({ tone: "error", title: "문제를 준비하지 못했습니다", description: e instanceof Error ? e.message : undefined });
    }
  }

  // 3부분은 지문과 문항을 나란히 두도록 넓은 화면에서 양옆으로 조금 더 쓴다
  const wide = (view.kind === "solve" || view.kind === "result") && view.set.section !== "listening" && view.set.part === 3;
  const solver = (set: HskSetRow) => (set.section === "listening" ? ListeningSolve : set.part === 3 ? ReadingSolve : HskSolve);
  const resulter = (set: HskSetRow) => (set.section === "listening" ? ListeningResult : set.part === 3 ? ReadingResult : HskResult);

  return (
    <div ref={topRef} className={cn("scroll-mt-6", wide && "lg:-mx-12 xl:-mx-32")}>
      {view.kind === "generating" ? (
        <HskGenerating
          order={view.order}
          listening={view.listening}
          onCancel={() => {
            waiting.current++;
            go({ kind: "home" });
          }}
        />
      ) : view.kind === "solve" ? (
        React.createElement(solver(view.set), {
          key: `${view.set.id}:${view.mode}`,
          set: view.set,
          mode: view.mode,
          onQuit: () => go({ kind: "home" }),
          onDone: (r) => go({ kind: "result", set: view.set, mode: view.mode, ...r }),
        })
      ) : view.kind === "result" ? (
        React.createElement(resulter(view.set), {
          set: view.set,
          mode: view.mode,
          selected: view.selected,
          graded: view.graded,
          duration: view.duration,
          onHome: () => go({ kind: "home" }),
          onRetry: () => go({ kind: "solve", set: view.set, mode: "retry" }),
          onNext: view.review ? undefined : start,
        })
      ) : (
        <Home
          section={section}
          conf={conf}
          loading={summary.isPending}
          data={summary.data}
          topic={topic}
          onTopic={setTopic}
          onStart={start}
          starting={take.isPending}
          refilling={refilling > 0}
          aiAvailable={aiAvailable}
          level={level}
          onLevel={changeLevel}
          part={part}
          onPart={changePart}
          onRetry={(a) => go({ kind: "solve", set: a.hsk_sets, mode: "retry" })}
          onReview={(a) =>
            go({
              kind: "result",
              set: a.hsk_sets,
              mode: a.mode,
              selected: a.selected,
              graded: a.hsk_sets.blanks.map((b) => ({
                no: b.no,
                selected: a.selected[String(b.no)],
                answer: b.answer,
                correct: a.selected[String(b.no)] === b.answer,
              })),
              duration: a.duration_sec,
              review: true,
            })
          }
        />
      )}
    </div>
  );
}

/* ───────── 첫 화면 ───────── */

function Home({
  section,
  conf,
  level,
  onLevel,
  part,
  onPart,
  loading,
  data,
  topic,
  onTopic,
  onStart,
  starting,
  refilling,
  aiAvailable,
  onRetry,
  onReview,
}: {
  section: HskSection;
  conf: SectionConf;
  level: HskLevel;
  onLevel: (l: HskLevel) => void;
  part: HskPart;
  onPart: (p: HskPart) => void;
  loading: boolean;
  data: ReturnType<typeof useHskSummary>["data"];
  topic: string | null;
  onTopic: (t: string | null) => void;
  onStart: () => void;
  starting: boolean;
  refilling: boolean;
  aiAvailable: boolean;
  /** 이 세트를 처음부터 다시 */
  onRetry: (a: HskRecentSet) => void;
  /** 마지막으로 푼 답과 해설 */
  onReview: (a: HskRecentSet) => void;
}) {
  const today = useToday() ?? todayKey();
  const accuracy = data?.stats.total ? Math.round((data.stats.correct / data.stats.total) * 100) : null;
  const meta = partMeta(section, level, part);
  const listening = section === "listening";
  const Icon = listening ? Headphones : BookOpenCheck;

  return (
    <div className="space-y-8">
      {/* 시작 카드 */}
      <Card className="overflow-hidden">
        <CardBody className="space-y-5">
          <div className="flex flex-wrap items-start gap-4">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <Icon className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-heading font-semibold">
                HSK {level}급 {conf.name} · {meta.label}
                {level === 5 && <Badge tone="accent" className="ml-2 align-middle">HSK 3.0</Badge>}
              </p>
              <p className="text-caption text-muted">
                {meta.desc}.{" "}
                {listening
                  ? "실제 시험처럼 소리로만 듣고 풀어요. 제출하면 대본이 열리고, 문장을 눌러 다시 들으며 근거를 확인해요."
                  : `제출하면 바로 채점하고 ${part === 2 && level === 5 ? "자리마다" : "보기마다"} 왜 맞고 틀린지 알려 줘요.`}
              </p>
            </div>
          </div>

          <Segmented<string>
            value={String(part)}
            onChange={(v) => onPart(Number(v) as HskPart)}
            fullWidth
            options={conf.parts.map((p) => ({
              value: String(p),
              label: (
                <span className="flex flex-col items-center leading-tight sm:flex-row sm:gap-1">
                  <span className="text-micro opacity-70 sm:text-caption sm:opacity-100">{partMeta(section, level, p).short}</span>
                  <span className="hidden sm:inline">·</span>
                  <span>{partMeta(section, level, p).label}</span>
                </span>
              ),
            }))}
          />

          <div className="space-y-2">
            <p className="text-caption font-medium text-muted">급수</p>
            <div className="flex flex-wrap gap-1.5">
              {HSK_LEVELS.map((l) => {
                const open = conf.levels.includes(l) && isHskLevel(l);
                return (
                  <Chip
                    key={l}
                    size="sm"
                    selected={l === level}
                    disabled={!open}
                    onClick={open ? () => onLevel(l as HskLevel) : undefined}
                    title={open ? (l === 5 ? "새 HSK(HSK 3.0) 5급 형식" : undefined) : "준비 중"}
                    className={cn(!open && "opacity-40")}
                  >
                    {l}급{l === 5 && <span className="text-micro opacity-70">3.0</span>}
                  </Chip>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-caption font-medium text-muted">주제</p>
            <div className="flex flex-wrap gap-1.5">
              <Chip size="sm" selected={topic === null} onClick={() => onTopic(null)}>
                <Shuffle className="size-3.5" /> 랜덤
              </Chip>
              {HSK_TOPICS.map((t) => (
                <Chip key={t} size="sm" selected={topic === t} onClick={() => onTopic(topic === t ? null : t)}>
                  {t}
                </Chip>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
            <p className="flex-1 text-caption text-subtle">
              {loading ? (
                "준비된 세트 확인 중…"
              ) : (
                <>
                  준비된 세트 <b className="tabular text-foreground">{data?.pools[part] ?? 0}</b>개
                  {refilling && <span className="ml-1.5 text-accent">· 하나 더 만드는 중</span>}
                  {topic && <span className="ml-1.5">· {topic} 주제는 없으면 새로 만들어요</span>}
                </>
              )}
            </p>
            <Button onClick={onStart} loading={starting} disabled={!aiAvailable && !data?.pools[part]} size="lg">
              <Sparkles className="size-4" /> 문제 풀기
            </Button>
          </div>
          {!aiAvailable && <p className="text-caption text-warning">OPENAI_API_KEY 가 설정되지 않아 새 문제를 만들 수 없습니다.</p>}
        </CardBody>
      </Card>

      {/* 누적 */}
      <div className="grid grid-cols-2 gap-3">
        <StatTile label="푼 세트" value={data?.stats.sets ?? 0} unit="개" />
        <StatTile label="정답률" value={accuracy ?? "–"} unit={accuracy == null ? undefined : "%"} />
      </div>

      {/* 최근 푼 세트 */}
      {(data?.recent.length ?? 0) > 0 && (
        <section className="space-y-3">
          <div className="space-y-1">
            <SectionTitle>최근 푼 세트</SectionTitle>
            <p className="text-caption text-subtle">누르면 처음부터 다시 풀어요. 지난 답과 해설은 오른쪽 해설 버튼으로 봐요.</p>
          </div>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
            {data!.recent.map((a) => (
              <li key={a.id} className="flex items-center transition-colors hover:bg-surface-2">
                <ZhButton
                  onClick={() => onRetry(a)}
                  title="처음부터 다시 풀기"
                  className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 pr-2 text-left"
                >
                  <span
                    className={cn(
                      "flex h-7 min-w-11 items-center justify-center rounded-full px-2 text-caption font-semibold tabular",
                      a.correct === a.total ? "bg-success-soft text-success" : "bg-surface-2 text-foreground",
                    )}
                  >
                    {a.correct}/{a.total}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p lang="zh-CN" className="truncate text-body font-medium">{hskSetOpening(a.hsk_sets)}</p>
                    <p className="text-micro text-subtle">
                      {partMeta(section, a.hsk_sets.level, a.hsk_sets.part).short} · {partMeta(section, a.hsk_sets.level, a.hsk_sets.part).label} · {a.hsk_sets.topic} ·{" "}
                      {relativeDayLabel(todayKey(new Date(a.created_at)), today)}
                      {a.tries > 1 && ` · ${a.tries}번 풂`}
                    </p>
                  </div>
                  <RotateCcw className="size-4 shrink-0 text-subtle" />
                </ZhButton>
                <Button variant="ghost" size="sm" onClick={() => onReview(a)} className="mr-2 shrink-0" title="마지막으로 푼 답과 해설">
                  <Lightbulb className="size-3.5" /> 해설
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

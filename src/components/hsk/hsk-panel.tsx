"use client";

import * as React from "react";
import { BookA, BookOpenCheck, ChevronRight, Headphones, NotebookPen, RefreshCw, Shuffle, Sparkles, Target } from "lucide-react";
import type { HskAttemptWithSet, HskGraded, HskSection, HskSetRow, HskWrongWithSet } from "@/lib/types";
import {
  HSK_LEVELS,
  HSK_OPEN_LEVELS,
  HSK_PART_LIST,
  HSK_PARTS,
  HSK_POOL_TARGET,
  HSK_TOPICS,
  OPTION_LETTERS,
  hskPartMeta,
  hskSetOpening,
  isHskLevel,
  isOrderSet,
  type HskLevel,
  type HskPart,
} from "@/lib/hsk";
import { HSK_LISTEN_LEVELS, HSK_LISTEN_PART_LIST, HSK_LISTEN_PARTS, hskListenPartMeta } from "@/lib/hsk-listening";
import { cn, relativeDayLabel, todayKey } from "@/lib/utils";
import { dueLabel } from "@/lib/zh-review";
import {
  returnHskToPool,
  useGenerateHsk,
  useHskRefilling,
  useHskSummary,
  useTakeHskSet,
  useToday,
} from "@/lib/query/hooks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionTitle } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Segmented } from "@/components/ui/segmented";
import { StatTile } from "@/components/ui/stat-tile";
import { useToast } from "@/components/ui/toast";
import { HskResult, HskSolve } from "./hsk-solve";
import { ReadingResult, ReadingSolve } from "./hsk-reading";
import { ListeningResult, ListeningSolve } from "./hsk-listening";
import { HskGenerating } from "./hsk-generating";
import { WrongWords } from "./hsk-wrong-words";

type View =
  | { kind: "home" }
  | { kind: "generating"; similar: boolean; order: boolean; listening: boolean }
  | { kind: "solve"; set: HskSetRow; mode: "first" | "retry"; retryNos?: number[] }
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
      go({ kind: "generating", similar: false, order: !listening && isOrderSet({ level, part }), listening });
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

  /** 비슷한 문제: 1부분은 틀린 단어를 정답으로, 2부분은 같은 주제·형식으로 새로 */
  async function similar(set: HskSetRow, words: string[]) {
    go({ kind: "generating", similar: true, order: isOrderSet(set), listening: set.section === "listening" });
    const ticket = ++waiting.current;
    try {
      const fresh = await generate.mutateAsync({
        section: set.section,
        level: set.level,
        part: set.part,
        topic: set.topic,
        ...(set.section !== "listening" && set.part === 1 && words.length ? { focus_words: words } : { similar: true }),
        serve: true,
      });
      if (ticket !== waiting.current) return void returnHskToPool(fresh.id).then(() => summary.refetch());
      go({ kind: "solve", set: fresh, mode: "first" });
    } catch (e) {
      if (ticket !== waiting.current) return;
      go({ kind: "home" });
      toast.push({ tone: "error", title: "비슷한 문제를 만들지 못했습니다", description: e instanceof Error ? e.message : undefined });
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
          similar={view.similar}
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
          retryNos: view.retryNos,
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
          onRetry={(w) =>
            go({ kind: "solve", set: w.set, mode: "retry", retryNos: w.items.map((i) => i.blank_no) })
          }
          level={level}
          onLevel={changeLevel}
          part={part}
          onPart={changePart}
          onSimilar={(w) =>
            similar(
              w.set,
              // 독해 1부분: 틀린 어휘 빈칸의 정답 단어 (문장 채우기 보기는 단어가 아니라 뺀다)
              !listening && w.set.part === 1
                ? w.items.flatMap((i) => {
                    const b = w.set.blanks.find((x) => x.no === i.blank_no)!;
                    return b.kind === "sentence" ? [] : [b.options[i.answer]];
                  })
                : [],
            )
          }
          onOpenRecent={(a) =>
            go({
              kind: "result",
              set: a.hsk_sets,
              mode: "first",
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

interface WrongGroup {
  set: HskSetRow;
  items: HskWrongWithSet[];
  /** 가장 이른 복습일 */
  due: string | null;
}

function groupWrong(rows: HskWrongWithSet[]): WrongGroup[] {
  const map = new Map<string, WrongGroup>();
  for (const w of rows) {
    const g = map.get(w.set_id) ?? { set: w.hsk_sets, items: [], due: null };
    g.items.push(w);
    if (w.due_on && (!g.due || w.due_on < g.due)) g.due = w.due_on;
    map.set(w.set_id, g);
  }
  return [...map.values()].sort((a, b) => (a.due ?? "").localeCompare(b.due ?? ""));
}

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
  onSimilar,
  onOpenRecent,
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
  onRetry: (g: WrongGroup) => void;
  onSimilar: (g: WrongGroup) => void;
  onOpenRecent: (a: HskAttemptWithSet) => void;
}) {
  const today = useToday() ?? todayKey();
  const groups = React.useMemo(() => groupWrong(data?.wrong ?? []), [data?.wrong]);
  const dueGroups = groups.filter((g) => g.due && g.due <= today);
  const later = groups.filter((g) => !g.due || g.due > today);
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
      <div className="grid grid-cols-3 gap-3">
        <StatTile label="푼 세트" value={data?.stats.sets ?? 0} unit="개" />
        <StatTile label="정답률" value={accuracy ?? "–"} unit={accuracy == null ? undefined : "%"} />
        <StatTile label="오답노트" value={data?.wrong.length ?? 0} unit="문항" hint={dueGroups.length ? `오늘 ${dueGroups.reduce((a, g) => a + g.items.length, 0)}문항` : undefined} />
      </div>

      {/* 오답노트 */}
      <section className="space-y-3">
        <SectionTitle>
          <span className="inline-flex items-center gap-1.5">
            <NotebookPen className="size-3.5" /> 오답노트
          </span>
        </SectionTitle>
        {loading ? (
          <Skeleton className="h-24" />
        ) : groups.length === 0 ? (
          <EmptyState
            icon={<Target className="size-5" />}
            title="오답노트가 비어 있어요"
            description={`틀린 ${conf.unitWord}은 여기에 쌓이고, 내일 → 3일 → 1주 간격으로 다시 풀게 돼요. 세 번 맞히면 졸업.`}
          />
        ) : (
          <ul className="space-y-2">
            {[...dueGroups, ...later].map((g) => (
              <WrongCard key={g.set.id} group={g} today={today} onRetry={() => onRetry(g)} onSimilar={() => onSimilar(g)} aiAvailable={aiAvailable} />
            ))}
          </ul>
        )}
      </section>

      {/* 최근 푼 세트 */}
      {(data?.recent.length ?? 0) > 0 && (
        <section className="space-y-3">
          <SectionTitle>최근 푼 세트</SectionTitle>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
            {data!.recent.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => onOpenRecent(a)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2"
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
                    </p>
                  </div>
                  <ChevronRight className="size-4 text-subtle" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function WrongCard({
  group: g,
  today,
  onRetry,
  onSimilar,
  aiAvailable,
}: {
  group: WrongGroup;
  today: string;
  onRetry: () => void;
  onSimilar: () => void;
  aiAvailable: boolean;
}) {
  const due = g.due && g.due <= today;
  const [words, setWords] = React.useState(false);
  return (
    <li className={cn("surface-card px-4 py-3.5", due && "border-accent/40")}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge>{partMeta(g.set.section ?? "reading", g.set.level, g.set.part).short}</Badge>
        <p lang="zh-CN" className="min-w-0 flex-1 truncate text-body font-semibold">{hskSetOpening(g.set)}</p>
        <Badge tone={due ? "accent" : "neutral"}>
          {due ? "오늘 복습" : g.due ? dueLabel(g.due, today) : "복습 예정"}
        </Badge>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {g.items.map((w) => {
          const b = g.set.blanks.find((x) => x.no === w.blank_no)!;
          // 독해 1부분 어휘는 단어 그대로. 문장(5급 문장 채우기 · 2부분)과 3부분은 보기가 길어 A~F 와 정답 문장(문항) 앞부분.
          // 듣기는 보기가 짧으면 보기 그대로, 길면 A~D. 들을 때 숨겼던 질문을 함께 보여 준다
          const listen = g.set.section === "listening";
          const word = listen ? b.options.every((o) => [...o].length <= 6) : g.set.part === 1 && b.kind !== "sentence";
          const choice = (i: number) => (word ? b.options[i] : OPTION_LETTERS[i]);
          const snippet = listen
            ? b.stem
            : g.set.part === 1
              ? word
                ? null
                : b.options[w.answer]
              : g.set.part === 2
                ? g.set.choices?.[w.answer]?.text
                : b.stem;
          return (
            <span key={w.id} className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 text-caption">
              <span className="font-bold tabular text-subtle">{w.blank_no}{isOrderSet(g.set) && "번째"}</span>
              <span lang="zh-CN" className="text-danger line-through decoration-danger/60">{choice(w.selected)}</span>
              <span className="text-subtle">→</span>
              <span lang="zh-CN" className="font-semibold text-success">{choice(w.answer)}</span>
              {snippet && <span lang="zh-CN" className="min-w-0 truncate text-muted">{snippet}</span>}
              {w.stage > 0 && <span className="shrink-0 text-micro text-subtle">· {w.stage}/3</span>}
            </span>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap justify-end gap-1.5">
        <Button
          variant={words ? "secondary" : "ghost"}
          size="sm"
          onClick={() => setWords((v) => !v)}
          aria-expanded={words}
          title="이 세트의 단어를 병음 · 뜻과 함께 보고 단어장에 넣어요"
          className="mr-auto"
        >
          <BookA className="size-3.5" /> {words ? "단어 접기" : "단어 공부"}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={onSimilar}
          disabled={!aiAvailable}
          title={g.set.section !== "listening" && g.set.part === 1 ? "틀린 단어를 정답으로 쓰는 새 세트" : "같은 주제·형식의 새 세트"}
        >
          <RefreshCw className="size-3.5" /> 비슷한 문제
        </Button>
        <Button variant={due ? "accent" : "secondary"} size="sm" onClick={onRetry}>
          다시 풀기
        </Button>
      </div>
      {words && (
        <div className="mt-3 border-t border-border pt-3">
          <WrongWords set={g.set} wrong={g.items} />
        </div>
      )}
    </li>
  );
}

"use client";

import * as React from "react";
import {
  ArrowRight,
  AudioLines,
  Check,
  Clock,
  Flag,
  Headphones,
  Languages,
  NotebookPen,
  Play,
  RotateCcw,
  Square,
  Type,
} from "lucide-react";
import type { HskBlank, HskGraded, HskListenGroup, HskListenScript, HskSetRow } from "@/lib/types";
import { OPTION_LETTERS } from "@/lib/hsk";
import { CLIP_ID, allClips, groupSequence, lineClip, type ClipId } from "@/lib/hsk-listening";
import { stopSpeech, usePlayState } from "@/lib/talk-audio";
import { useHskStudy, useSubmitHsk } from "@/lib/query/hooks";
import { useLocalFlag } from "@/lib/local-pref";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import { useToast } from "@/components/ui/toast";
import { SelectToVocab } from "@/components/chinese/select-to-vocab";
import { ReportDialog, ScoreCard, SelectHint, SetHeader, mmss } from "./hsk-solve";
import { QuestionReview } from "./hsk-reading";
import { HskStudy } from "./hsk-study";

/*
 * HSK 듣기 풀이 · 채점
 * 풀 때: 시험지처럼 보기만 보인다. 대화(단문)와 질문은 소리로만 — 묶음마다 듣기, 또는 처음부터 이어 듣기(실전처럼).
 * 채점 뒤: 대본이 열리고, 문장을 누르면 그 문장만 다시 듣는다. 문항 근거 문장은 노랗게.
 */

/* ───────── 소리 ───────── */

export type Step = { clip: ClipId; gap: number };
interface Playing {
  key: string;
  clip: ClipId | null;
}

/** 이어 듣기에서 묶음 사이 답 고를 시간 (문항 하나당) */
const ANSWER_PAUSE_MS = 6000;
const RATES = ["0.8", "1", "1.2"] as const;

/** 클립이 속한 묶음 */
function clipGroup(script: HskListenScript, clip: ClipId): number | null {
  const m = CLIP_ID.exec(clip);
  if (!m) return null;
  if (m[1] !== undefined) return Number(m[1]);
  if (m[2] !== undefined) return Number(m[2]);
  const gi = script.groups.findIndex((g) => g.nos.includes(Number(m[4])));
  return gi >= 0 ? gi : null;
}

/**
 * 세트의 문장 음성을 미리 받아 두고(동시에 몇 개씩), 차례로 이어 튼다.
 * 한 화면에 소리는 하나: 새로 틀면 앞의 것은 멈춘다. 회화 탭 소리(문장 풀이의 듣기 버튼)가 나면 이쪽을 멈춘다.
 */
export function useListenPlayer(set: HskSetRow) {
  const clips = React.useMemo(() => (set.script ? allClips(set.script, set.blanks).map((c) => c.id) : []), [set]);
  const loaders = React.useRef(new Map<ClipId, Promise<string>>());
  const urls = React.useRef<string[]>([]);
  const el = React.useRef<HTMLAudioElement | null>(null);
  const token = React.useRef(0);
  const wake = React.useRef<(() => void) | null>(null);
  const rateRef = React.useRef(1);
  const [loaded, setLoaded] = React.useState(0);
  const [failed, setFailed] = React.useState(0);
  const [playing, setPlaying] = React.useState<Playing | null>(null);
  const [rate, setRateState] = React.useState(1);

  const load = React.useCallback(
    (clip: ClipId) => {
      let p = loaders.current.get(clip);
      if (!p) {
        p = fetch(`/api/hsk/sets/${set.id}/audio/${clip}`).then(async (r) => {
          if (!r.ok) throw new Error(`audio ${r.status}`);
          const url = URL.createObjectURL(await r.blob());
          urls.current.push(url);
          return url;
        });
        loaders.current.set(clip, p);
        p.then(
          () => setLoaded((n) => n + 1),
          () => {
            loaders.current.delete(clip);
            setFailed((n) => n + 1);
          },
        );
      }
      return p;
    },
    [set.id],
  );

  // 화면을 열면 처음 것부터 미리 받는다 (들으려는 문장은 load 가 바로 당겨 온다)
  React.useEffect(() => {
    let next = 0;
    let alive = true;
    const worker = async () => {
      while (alive && next < clips.length) {
        await load(clips[next++]).catch(() => {});
      }
    };
    for (let i = 0; i < 4; i++) void worker();
    return () => {
      alive = false;
    };
  }, [clips, load]);

  const stop = React.useCallback(() => {
    token.current++;
    el.current?.pause();
    wake.current?.();
    wake.current = null;
    setPlaying(null);
  }, []);

  // 화면을 떠나면 멈추고 받아 둔 소리를 놓는다
  React.useEffect(() => {
    const list = urls.current;
    const tok = token;
    const audio = el;
    const wakeRef = wake;
    return () => {
      tok.current++;
      audio.current?.pause();
      wakeRef.current?.();
      list.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  // 문장 풀이의 듣기 버튼(회화 탭 소리)이 나면 이쪽은 멈춘다
  const talk = usePlayState();
  React.useEffect(() => {
    // 바깥(회화 소리) 상태에 맞추는 것이라 effect 에서 멈춘다
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (talk.playing || talk.loading) stop();
  }, [talk.playing, talk.loading, stop]);

  /** 차례로 튼다. 다 들었으면 true, 소리를 못 냈으면 false, 중간에 멈췄으면 null. onStep 은 클립마다 소리가 나기 시작할 때 */
  const play = React.useCallback(
    async (key: string, steps: Step[], onStep?: (clip: ClipId) => void): Promise<boolean | null> => {
      stopSpeech();
      const my = ++token.current;
      wake.current?.();
      if (!el.current) {
        el.current = new Audio();
        el.current.preload = "auto";
      }
      const a = el.current;
      a.pause();
      setPlaying({ key, clip: null });
      try {
        for (const s of steps) {
          const url = await load(s.clip);
          if (my !== token.current) return null;
          setPlaying({ key, clip: s.clip });
          onStep?.(s.clip);
          await new Promise<void>((resolve, reject) => {
            wake.current = resolve;
            a.onended = () => resolve();
            a.onerror = () => reject(new Error("audio"));
            a.src = url;
            a.playbackRate = rateRef.current;
            a.play().catch(reject);
          });
          if (my !== token.current) return null;
          if (s.gap) {
            await new Promise<void>((resolve) => {
              const t = setTimeout(resolve, s.gap);
              wake.current = () => {
                clearTimeout(t);
                resolve();
              };
            });
          }
          if (my !== token.current) return null;
        }
        return true;
      } catch {
        return my === token.current ? false : null;
      } finally {
        if (my === token.current) {
          wake.current = null;
          setPlaying(null);
        }
      }
    },
    [load],
  );

  const setRate = React.useCallback((r: number) => {
    rateRef.current = r;
    setRateState(r);
    if (el.current) el.current.playbackRate = r;
  }, []);

  return { playing, play, stop, loaded, failed, total: clips.length, rate, setRate };
}

export type Player = ReturnType<typeof useListenPlayer>;

/** 속도 · 준비 상태 */
export function PlayerBar({ player, children }: { player: Player; children?: React.ReactNode }) {
  const ready = player.loaded >= player.total;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {children}
      <span className="text-micro text-subtle tabular">
        {ready ? "음성 준비 완료" : `음성 받는 중 ${player.loaded}/${player.total}`}
        {player.failed > 0 && !ready && <span className="ml-1 text-warning">· 일부는 들을 때 다시 받아요</span>}
      </span>
      <Segmented<string>
        size="sm"
        className="ml-auto"
        value={String(player.rate)}
        onChange={(v) => player.setRate(Number(v))}
        options={RATES.map((r) => ({ value: r, label: `${r}×` }))}
      />
    </div>
  );
}

/** 소리 나는 중 표시 */
export function Wave({ className }: { className?: string }) {
  return <AudioLines className={cn("size-4 animate-pulse-soft", className)} />;
}

function groupTitle(g: HskListenGroup) {
  const nos = g.nos.length > 1 ? `${g.nos[0]}~${g.nos[g.nos.length - 1]}번` : `${g.nos[0]}번`;
  const what = g.genre ? `단문 · ${g.genre}` : g.nos.length > 1 ? "긴 대화" : "짧은 대화";
  return { nos, what };
}

/* ───────── 풀이 ───────── */

export function ListeningSolve({
  set,
  mode,
  retryNos,
  onDone,
  onQuit,
}: {
  set: HskSetRow;
  mode: "first" | "retry";
  retryNos?: number[];
  onDone: (r: { selected: Record<string, number>; graded: HskGraded[]; duration: number }) => void;
  onQuit: () => void;
}) {
  const toast = useToast();
  const submit = useSubmitHsk();
  const script = set.script!;
  const targets = React.useMemo(
    () => set.blanks.filter((b) => mode === "first" || retryNos?.includes(b.no)),
    [set.blanks, mode, retryNos],
  );
  const only = mode === "retry" ? retryNos : undefined;
  const groups = React.useMemo(
    () =>
      script.groups
        .map((g, gi) => ({ g, gi, qs: targets.filter((b) => g.nos.includes(b.no)) }))
        .filter((x) => x.qs.length > 0),
    [script.groups, targets],
  );
  const player = useListenPlayer(set);
  const [picked, setPicked] = React.useState<Record<number, number>>({});
  const [active, setActive] = React.useState(targets[0]?.no ?? 1);
  const [plays, setPlays] = React.useState<Record<number, number>>({});
  const [startedAt] = React.useState(() => Date.now());
  const [elapsed, setElapsed] = React.useState(0);
  const refs = React.useRef(new Map<number, HTMLElement>());

  React.useEffect(() => {
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(t);
  }, [startedAt]);

  const nowGroup = player.playing?.clip ? clipGroup(script, player.playing.clip) : null;
  const allMode = player.playing?.key === "all";

  // 이어 듣기 중에는 지금 들리는 묶음으로 화면을 옮긴다
  React.useEffect(() => {
    if (!allMode || nowGroup === null) return;
    refs.current.get(nowGroup)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [allMode, nowGroup]);

  const failToast = React.useCallback(
    (ok: boolean | null) => {
      if (ok === false) toast.push({ tone: "error", title: "소리를 내지 못했어요", description: "한 번 더 눌러 주세요." });
    },
    [toast],
  );

  const playGroup = React.useCallback(
    (gi: number) => {
      if (player.playing?.key === `g${gi}`) return player.stop();
      setPlays((p) => ({ ...p, [gi]: (p[gi] ?? 0) + 1 }));
      void player.play(`g${gi}`, groupSequence(script.groups[gi], gi, only)).then(failToast);
    },
    [player, script.groups, only, failToast],
  );

  function playAll() {
    if (allMode) return player.stop();
    const steps = groups.flatMap(({ g, gi, qs }, i) => {
      const seq = groupSequence(g, gi, only);
      const last = seq[seq.length - 1];
      seq[seq.length - 1] = { ...last, gap: i === groups.length - 1 ? 0 : ANSWER_PAUSE_MS * qs.length };
      return seq;
    });
    // 묶음 소리가 나기 시작할 때 들은 횟수를 센다
    const counted = new Set<number>();
    const onStep = (clip: ClipId) => {
      const gi = clipGroup(script, clip);
      if (gi === null || counted.has(gi)) return;
      counted.add(gi);
      setPlays((p) => ({ ...p, [gi]: (p[gi] ?? 0) + 1 }));
    };
    void player.play("all", steps, onStep).then(failToast);
  }

  const answered = targets.filter((b) => picked[b.no] !== undefined).length;
  const ready = answered === targets.length;

  const choose = React.useCallback(
    (no: number, opt: number) => {
      const next = { ...picked, [no]: opt };
      setPicked(next);
      const after =
        targets.find((b) => b.no > no && next[b.no] === undefined) ?? targets.find((b) => next[b.no] === undefined);
      if (after) setActive(after.no);
    },
    [picked, targets],
  );

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      // 버튼에 초점이 있으면 스페이스는 그 버튼을 누른다
      if (e.key === " " && t?.tagName === "BUTTON") return;
      const k = e.key.toLowerCase();
      const idx = "abcd".indexOf(k) >= 0 ? "abcd".indexOf(k) : "1234".indexOf(k);
      if (idx >= 0 && targets.some((b) => b.no === active)) {
        e.preventDefault();
        choose(active, idx);
      } else if (e.key === " ") {
        const gi = script.groups.findIndex((g) => g.nos.includes(active));
        if (gi >= 0) {
          e.preventDefault();
          playGroup(gi);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, choose, targets, script.groups, playGroup]);

  function send() {
    player.stop();
    const selected = Object.fromEntries(targets.map((b) => [String(b.no), picked[b.no]]));
    submit.mutate(
      { set_id: set.id, mode, selected, duration_sec: elapsed, level: set.level, section: "listening" },
      {
        onSuccess: ({ graded }) => onDone({ selected, graded, duration: elapsed }),
        onError: (e) => toast.push({ tone: "error", title: "채점하지 못했습니다", description: e.message }),
      },
    );
  }

  return (
    <div className="space-y-5 pb-24">
      <SetHeader
        set={set}
        right={
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 text-caption tabular text-subtle" title="걸린 시간">
              <Clock className="size-3.5" /> {mmss(elapsed)}
            </span>
            <Button variant="ghost" size="sm" onClick={onQuit}>그만두기</Button>
          </div>
        }
        badge={mode === "retry" ? <Badge tone="warning">다시 풀기 · {targets.length}문항</Badge> : null}
      />

      <Card>
        <CardBody className="space-y-3">
          <div className="flex flex-wrap items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <Headphones className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-body font-semibold">듣고 알맞은 보기를 고르세요</p>
              <p className="text-caption text-muted">
                질문은 소리로만 나와요. 실제 시험은 한 번만 들려주니, 먼저 이어 듣기로 풀어 보고 모르는 묶음만 다시 들어 보세요.
              </p>
            </div>
          </div>
          <PlayerBar player={player}>
            <Button onClick={playAll} variant={allMode ? "secondary" : "primary"}>
              {allMode ? <Square className="size-4" /> : <Play className="size-4" />}
              {allMode ? "멈추기" : "처음부터 이어 듣기"}
            </Button>
          </PlayerBar>
        </CardBody>
      </Card>

      <ol className="space-y-3">
        {groups.map(({ g, gi, qs }) => {
          const on = nowGroup === gi;
          const mine = player.playing?.key === `g${gi}`;
          const heard = plays[gi] ?? 0;
          const { nos, what } = groupTitle(g);
          const asking = on && player.playing?.clip?.startsWith("q");
          return (
            <li
              key={gi}
              ref={(el) => {
                if (el) refs.current.set(gi, el);
                else refs.current.delete(gi);
              }}
              className={cn(
                "surface-card scroll-mt-24 px-4 py-3.5 transition-[border-color,box-shadow]",
                on && "border-accent/50 shadow-md",
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-body font-semibold tabular">{nos}</span>
                <Badge>{what}</Badge>
                {on && (
                  <span className="inline-flex items-center gap-1 text-micro font-medium text-accent">
                    <Wave className="size-3.5" /> {asking ? "질문" : g.intro && player.playing?.clip?.endsWith("i") ? "안내" : "듣는 중"}
                  </span>
                )}
                <span className="ml-auto flex items-center gap-2">
                  {heard > 0 && <span className="text-micro text-subtle tabular">{heard}번 들음</span>}
                  <Button size="sm" variant={mine ? "accent" : heard ? "ghost" : "secondary"} onClick={() => playGroup(gi)}>
                    {mine ? <Square className="size-3.5" /> : heard ? <RotateCcw className="size-3.5" /> : <Play className="size-3.5" />}
                    {mine ? "멈추기" : heard ? "다시 듣기" : "듣기"}
                  </Button>
                </span>
              </div>

              <div className="mt-3 space-y-3">
                {qs.map((b) => (
                  <OptionsRow
                    key={b.no}
                    blank={b}
                    picked={picked[b.no]}
                    active={active === b.no}
                    onFocus={() => setActive(b.no)}
                    onPick={(i) => {
                      setActive(b.no);
                      choose(b.no, i);
                    }}
                  />
                ))}
              </div>
            </li>
          );
        })}
      </ol>

      <div className="sticky bottom-20 z-20 md:bottom-6">
        <div className="mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-border bg-surface/95 p-2 pl-4 shadow-lg backdrop-blur">
          <span className="flex-1 text-caption text-muted">
            {ready ? "다 골랐어요" : `${answered}/${targets.length} 골랐어요`}
            <span className="ml-2 hidden text-micro text-subtle sm:inline">A~D 고르기 · 스페이스 듣기</span>
          </span>
          <Button onClick={send} disabled={!ready} loading={submit.isPending}>
            제출 <ArrowRight className="size-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

/** 한 문항의 보기 (짧은 보기는 한 줄에 넷, 문장 보기는 둘) */
function OptionsRow({
  blank: b,
  picked,
  active,
  onFocus,
  onPick,
}: {
  blank: HskBlank;
  picked: number | undefined;
  active: boolean;
  onFocus: () => void;
  onPick: (i: number) => void;
}) {
  const long = b.options.some((o) => [...o].length > 6);
  return (
    <div onClick={onFocus} className="flex items-start gap-2.5">
      <span
        className={cn(
          "mt-2 flex size-6 shrink-0 items-center justify-center rounded-full text-micro font-bold tabular",
          active ? "bg-accent text-accent-foreground" : picked !== undefined ? "bg-surface-2 text-foreground" : "bg-surface-2 text-muted",
        )}
      >
        {b.no}
      </span>
      <div className={cn("grid flex-1 gap-1.5", long ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2 sm:grid-cols-4")}>
        {b.options.map((o, i) => {
          const on = picked === i;
          return (
            <button
              key={i}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onPick(i);
              }}
              aria-pressed={on}
              className={cn(
                "flex min-h-10 items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors",
                on
                  ? "border-transparent bg-primary text-primary-foreground"
                  : "border-border bg-surface hover:border-border-strong hover:bg-surface-2",
              )}
            >
              <span className={cn("w-4 shrink-0 text-caption font-bold", on ? "opacity-80" : "text-subtle")}>{OPTION_LETTERS[i]}</span>
              <span lang="zh-CN" className="text-body leading-snug">{o}</span>
            </button>
          );
        })}
      </div>
      {picked !== undefined && <Check className="mt-2.5 size-4 shrink-0 text-accent" />}
    </div>
  );
}

/* ───────── 채점 결과 ───────── */

export function ListeningResult({
  set,
  selected,
  graded,
  duration,
  mode,
  onNext,
  onHome,
}: {
  set: HskSetRow;
  selected: Record<string, number>;
  graded: HskGraded[];
  duration: number | null;
  mode: "first" | "retry";
  onNext?: () => void;
  onHome: () => void;
}) {
  const script = set.script!;
  const player = useListenPlayer(set);
  const toast = useToast();
  const correct = graded.filter((g) => g.correct).length;
  const gradedNos = new Set(graded.map((g) => g.no));
  const groups = script.groups
    .map((g, gi) => ({ g, gi, qs: set.blanks.filter((b) => g.nos.includes(b.no) && gradedNos.has(b.no)) }))
    .filter((x) => x.qs.length > 0);
  const [showKo, toggleKo] = useLocalFlag("daily:hsk-listen-ko", false);
  const [study, setStudy] = React.useState(false);
  const [confirm, setConfirm] = React.useState(false);
  const [active, setActive] = React.useState(() => graded.find((g) => !g.correct)?.no ?? graded[0]?.no ?? 1);
  // 대본 공부하기(문장별 병음 · 해석)를 미리 받아 둔다
  useHskStudy(set.id);

  const playSteps = (key: string, steps: Step[]) =>
    void player.play(key, steps).then((ok) => {
      if (ok === false) toast.push({ tone: "error", title: "소리를 내지 못했어요", description: "한 번 더 눌러 주세요." });
    });

  /** 문항 근거가 있는 줄 (묶음 안의 줄 번호) */
  const evidenceLine = (g: HskListenGroup, b: HskBlank) =>
    b.evidence ? g.lines.findIndex((l) => l.text.includes(b.evidence!)) : -1;

  return (
    <SelectToVocab className="space-y-5">
      <SetHeader set={set} right={<Button variant="ghost" size="sm" onClick={onHome}>듣기 홈</Button>} />
      <ScoreCard correct={correct} total={graded.length} duration={duration} mode={mode} onNext={onNext} unit="문항" />

      <Card>
        <CardBody className="space-y-3">
          <PlayerBar player={player}>
            <div className="flex flex-wrap gap-1.5">
              <Button variant={showKo ? "secondary" : "ghost"} size="sm" onClick={toggleKo} aria-pressed={showKo}>
                <Languages className="size-3.5" /> {showKo ? "해석 숨기기" : "해석 보기"}
              </Button>
              <Button variant={study ? "secondary" : "ghost"} size="sm" onClick={() => setStudy((v) => !v)} aria-pressed={study}>
                <Type className="size-3.5" /> {study ? "대본으로 보기" : "병음 · 단어 풀이"}
              </Button>
            </div>
          </PlayerBar>
          {study && (
            <div className="border-t border-border pt-3">
              <HskStudy set={set} graded={graded} active={active} onLocate={setActive} />
            </div>
          )}
          {!study && <SelectHint />}
        </CardBody>
      </Card>

      <ol className="space-y-4">
        {groups.map(({ g, gi, qs }) => {
          const { nos, what } = groupTitle(g);
          const mine = player.playing?.key === `g${gi}`;
          const marks = new Map<number, number[]>();
          for (const b of qs) {
            const li = evidenceLine(g, b);
            if (li >= 0) marks.set(li, [...(marks.get(li) ?? []), b.no]);
          }
          const allRight = qs.every((b) => graded.find((x) => x.no === b.no)?.correct);
          return (
            <li key={gi} className="space-y-3">
              <div className={cn("surface-card px-4 py-3.5", !allRight && "border-danger/30")}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-body font-semibold tabular">{nos}</span>
                  <Badge>{what}</Badge>
                  <Button
                    size="sm"
                    variant={mine ? "accent" : "ghost"}
                    className="ml-auto"
                    onClick={() => (mine ? player.stop() : playSteps(`g${gi}`, groupSequence(g, gi)))}
                  >
                    {mine ? <Square className="size-3.5" /> : <Play className="size-3.5" />} {mine ? "멈추기" : "다시 듣기"}
                  </Button>
                </div>
                <Transcript
                  group={g}
                  gi={gi}
                  marks={marks}
                  active={active}
                  showKo={showKo}
                  nowClip={player.playing?.clip ?? null}
                  onLine={(li) => {
                    const key = `l${gi}-${li}`;
                    if (player.playing?.key === key) player.stop();
                    else playSteps(key, [{ clip: lineClip(gi, li), gap: 0 }]);
                  }}
                />
              </div>
              <ol className="space-y-3">
                {qs.map((b) => (
                  <QuestionReview
                    key={b.no}
                    blank={b}
                    graded={graded.find((x) => x.no === b.no)!}
                    selected={selected[String(b.no)]}
                    active={active === b.no}
                    locateLabel="근거 듣기"
                    stemLabel="질문 (풀 때 들려준 말)"
                    onLocate={() => {
                      setActive(b.no);
                      const li = evidenceLine(g, b);
                      if (li >= 0) playSteps(`l${gi}-${li}`, [{ clip: lineClip(gi, li), gap: 0 }]);
                    }}
                  />
                ))}
              </ol>
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
        <Button variant="secondary" onClick={onHome}>
          <NotebookPen className="size-4" /> 오답노트 보기
        </Button>
        {onNext && (
          <Button onClick={onNext}>
            다음 세트 <ArrowRight className="size-4" />
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={() => setConfirm(true)} className="text-subtle">
          <Flag className="size-3.5" /> 정답이 이상해요
        </Button>
      </div>

      <ReportDialog open={confirm} onClose={() => setConfirm(false)} set={set} onDone={onHome} />
    </SelectToVocab>
  );
}

/** 대본: 대화는 한 줄씩 (말하는 사람 표시), 단문은 문장을 이어서. 문장을 누르면 그 문장만 듣는다 */
function Transcript({
  group: g,
  gi,
  marks,
  active,
  showKo,
  nowClip,
  onLine,
}: {
  group: HskListenGroup;
  gi: number;
  /** 줄 번호 → 그 줄이 근거인 문항들 */
  marks: Map<number, number[]>;
  active: number;
  showKo: boolean;
  nowClip: ClipId | null;
  onLine: (li: number) => void;
}) {
  const tone = (li: number) => {
    const nos = marks.get(li);
    const playing = nowClip === lineClip(gi, li);
    return { nos, playing, hot: !!nos?.includes(active) };
  };
  const tag = (nos?: number[]) =>
    nos ? <sup className="ml-0.5 text-[0.625rem] font-bold text-warning">{nos.join("·")}</sup> : null;

  if (g.genre) {
    return (
      <div className="mt-3 space-y-2">
        <p data-zh-context lang="zh-CN" className="text-[1.0625rem] leading-[2] tracking-wide text-foreground/95">
          {g.lines.map((l, li) => {
            const t = tone(li);
            return (
              <span
                key={li}
                role="button"
                tabIndex={0}
                onClick={() => onLine(li)}
                onKeyDown={(e) => e.key === "Enter" && onLine(li)}
                title="이 문장 듣기"
                className={cn(
                  "cursor-pointer rounded-sm transition-colors hover:bg-surface-2",
                  t.nos && "bg-warning-soft/60",
                  t.hot && "bg-warning-soft ring-1 ring-warning/30",
                  t.playing && "bg-accent-soft text-accent",
                )}
              >
                {l.text}
                {tag(t.nos)}
              </span>
            );
          })}
        </p>
        {showKo && <p className="rounded-lg bg-surface-2 px-3 py-2.5 text-body leading-relaxed text-foreground/85">{g.ko.join(" ")}</p>}
      </div>
    );
  }

  return (
    <ul className="mt-3 space-y-1">
      {g.lines.map((l, li) => {
        const t = tone(li);
        return (
          <li key={li}>
            <button
              type="button"
              onClick={() => onLine(li)}
              title="이 문장 듣기"
              className={cn(
                "flex w-full items-start gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-surface-2",
                t.nos && "bg-warning-soft/50",
                t.hot && "bg-warning-soft ring-1 ring-warning/30",
                t.playing && "bg-accent-soft/70",
              )}
            >
              <span
                className={cn(
                  "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-micro font-bold",
                  l.speaker === "男" ? "bg-surface-2 text-foreground" : "bg-accent-soft text-accent",
                )}
              >
                {t.playing ? <Wave className="size-3.5" /> : l.speaker}
              </span>
              <span className="min-w-0 flex-1">
                <span data-zh-context lang="zh-CN" className="block text-[1.0625rem] leading-relaxed">
                  {l.text}
                  {tag(t.nos)}
                </span>
                {showKo && <span className="mt-0.5 block text-caption leading-relaxed text-muted">{g.ko[li]}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

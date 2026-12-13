"use client";

import * as React from "react";
import { LocateFixed, RefreshCw } from "lucide-react";
import type { HskGraded, HskSetRow, HskStudySentence } from "@/lib/types";
import { OPTION_LETTERS, hskStudyText, type HskMark } from "@/lib/hsk";
import { useHskStudy } from "@/lib/query/hooks";
import { useLocalFlag } from "@/lib/local-pref";
import { cn } from "@/lib/utils";
import { ZhSentence } from "@/components/chinese/zh-sentence";
import { PlayButtons } from "@/components/talk/talk-bits";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";

/*
 * 지문 공부하기 (채점 화면의 "지문 해석 보기"): 지문을 문장마다
 * 한자 + 단어별 병음 · 해석 · 듣기로 풀어 보여 준다. 단어를 누르면 뜻 · 단어장.
 * 정답이 들어간 자리(1·2부분)는 초록, 문항 근거(3부분)는 노랑으로 칠하고 문장 옆에 번호를 붙인다.
 */

const overlaps = (m: HskMark, a: number, b: number) => m.from < b && m.to > a;

export function HskStudy({
  set,
  graded,
  active,
  onLocate,
}: {
  set: HskSetRow;
  graded: HskGraded[];
  /** 3부분: 지금 보고 있는 문항 (그 근거를 더 진하게) */
  active?: number;
  /** 3부분: 근거 번호를 누르면 그 문항으로 */
  onLocate?: (no: number) => void;
}) {
  const study = useHskStudy(set.id);
  const [pinyin, togglePinyin] = useLocalFlag("daily:zh-pinyin", true);
  const [showKo, toggleKo] = useLocalFlag("daily:hsk-study-ko", true);
  const { marks } = React.useMemo(() => hskStudyText(set), [set]);
  // 3부분 · 듣기는 문항 근거를, 1 · 2부분은 정답 자리를 칠한다
  const isReading = set.part === 3 || set.section === "listening";

  if (study.isPending) {
    return (
      <div className="space-y-3" aria-busy>
        <p className="flex items-center gap-2 text-caption text-muted">
          <Spinner className="size-4" /> 문장마다 병음과 해석을 붙이고 있어요 · 세트마다 처음 한 번만 30초 안팎 걸려요
        </p>
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-2 rounded-lg px-2 py-2">
            <Skeleton className="h-6 w-11/12" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ))}
      </div>
    );
  }

  if (study.isError) {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-danger-soft/50 px-3 py-2.5 text-caption">
          <span className="flex-1 text-foreground/90">{study.error.message}</span>
          <Button size="sm" variant="secondary" onClick={() => void study.refetch()} loading={study.isFetching}>
            <RefreshCw className="size-3.5" /> 다시 만들기
          </Button>
        </div>
        {/* 문장 풀이가 없어도 지문 전체 해석은 보여 준다 */}
        <p className="whitespace-pre-line rounded-lg bg-surface-2 px-4 py-3 text-body leading-relaxed text-foreground/90">
          {set.translation_ko}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3 animate-fade-in">
      <div className="flex flex-wrap items-center gap-1.5">
        <Chip size="sm" selected={pinyin} onClick={togglePinyin}>
          병음
        </Chip>
        <Chip size="sm" selected={showKo} onClick={toggleKo} title="해석을 가리고 먼저 읽어 보기">
          해석
        </Chip>
        <span className="ml-auto flex items-center gap-2.5 text-micro text-subtle">
          {set.section === "writing" || set.section === "speaking" ? null : isReading ? (
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-full bg-warning" /> 정답 근거
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-full bg-success" /> 정답
            </span>
          )}
          <span className="hidden sm:inline">단어를 누르면 뜻</span>
        </span>
      </div>

      <ol className="space-y-0.5">
        {study.data.sentences.map((s, i) => (
          <StudySentence
            key={i}
            index={i}
            setId={set.id}
            s={s}
            marks={marks.filter((m) => overlaps(m, s.from, s.to))}
            set={set}
            graded={graded}
            active={active}
            pinyin={pinyin}
            showKo={showKo}
            onLocate={onLocate}
          />
        ))}
      </ol>
    </div>
  );
}

function StudySentence({
  index,
  setId,
  s,
  marks,
  set,
  graded,
  active,
  pinyin,
  showKo,
  onLocate,
}: {
  index: number;
  setId: string;
  s: HskStudySentence;
  /** 이 문장에 걸친 표시 */
  marks: HskMark[];
  set: HskSetRow;
  graded: HskGraded[];
  active?: number;
  pinyin: boolean;
  showKo: boolean;
  onLocate?: (no: number) => void;
}) {
  const text = s.segments.map((g) => g.hanzi).join("");
  const answers = marks.filter((m) => m.kind === "answer");
  const evidence = marks.filter((m) => m.kind === "evidence");
  const hot = evidence.some((m) => m.no === active);
  // 근거가 여러 문장에 걸치면 번호는 시작하는 문장에만
  const evTags = evidence.filter((m) => m.from >= s.from);

  // 단어마다 지문 안 위치 → 어느 표시에 걸리는지
  const ranges = React.useMemo(() => segmentRanges(s), [s]);
  const markOf = (i: number) => {
    const [a, b] = ranges[i];
    const hit = marks.filter((m) => overlaps(m, a, b));
    if (!hit.length) return undefined;
    const ev = hit.find((m) => m.kind === "evidence");
    return cn(
      hit.some((m) => m.kind === "answer")
        ? "bg-success-soft"
        : ev && (ev.no === active ? "bg-warning-soft" : "bg-warning-soft/50"),
      // 밑줄 표현(3부분)은 근거 안에 있어도 밑줄은 남긴다
      hit.some((m) => m.kind === "underline") && "rounded-b-none border-b-2 border-accent/70",
    );
  };

  return (
    <li
      data-evidence={hot || undefined}
      className={cn("rounded-lg px-2 py-2.5 transition-colors", hot && "bg-warning-soft/30")}
    >
      <div className="flex items-start gap-2">
        <span className="mt-1.5 w-5 shrink-0 text-right text-micro tabular text-subtle">{index + 1}</span>
        <div className="min-w-0 flex-1 space-y-1.5">
          <ZhSentence segments={s.segments} showPinyin={pinyin} size="md" context={text} marks={markOf} />

          {/* 정답 · 근거 번호와 듣기 (좁은 화면에서 한자 줄을 넓게 쓰려고 오른쪽 칸 대신 아래 줄에) */}
          <div className="flex flex-wrap items-center gap-1.5">
            {answers.map((m) => (
              <AnswerTag key={m.no} no={m.no!} set={set} g={graded.find((x) => x.no === m.no)} />
            ))}
            {evTags.map((m) => (
              <button
                key={m.no}
                type="button"
                onClick={() => onLocate?.(m.no!)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-micro font-semibold transition-colors",
                  m.no === active ? "bg-warning text-white" : "bg-warning-soft text-warning hover:bg-warning/20",
                )}
              >
                <LocateFixed className="size-3" /> {m.no}번 근거
              </button>
            ))}
            <PlayButtons id={`hsk:${setId}:${index}`} text={text} gender="female" className="-my-1 ml-auto" />
          </div>

          {showKo && s.ko && <p className="text-caption leading-relaxed text-muted">{s.ko}</p>}
        </div>
      </div>
    </li>
  );
}

/** 단어마다 지문 안 [시작, 끝) */
function segmentRanges(s: HskStudySentence): Array<readonly [number, number]> {
  const out: Array<readonly [number, number]> = [];
  let at = s.from;
  for (const g of s.segments) {
    out.push([at, at + g.hanzi.length]);
    at += g.hanzi.length;
  }
  return out;
}

/** "2번 정답" (+ 틀렸으면 내 답) */
function AnswerTag({ no, set, g }: { no: number; set: HskSetRow; g?: HskGraded }) {
  const isSentence = set.part === 2;
  const b = set.blanks.find((x) => x.no === no);
  const mine =
    g && !g.correct && b
      ? isSentence
        ? OPTION_LETTERS[g.selected]
        : b.options[g.selected]
      : null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="rounded-full bg-success-soft px-2 py-0.5 text-micro font-semibold text-success">
        {no}번 정답{isSentence && b ? ` ${OPTION_LETTERS[b.answer]}` : ""}
      </span>
      {mine && (
        <span className="text-micro text-danger">
          내 답 <span lang="zh-CN" className="line-through decoration-danger/50">{mine}</span>
        </span>
      )}
    </span>
  );
}

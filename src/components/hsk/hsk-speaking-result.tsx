"use client";

import * as React from "react";
import { ArrowRight, Check, CircleDashed, Flag, Home, Languages, NotebookPen, Play, RotateCcw, Square, X } from "lucide-react";
import type { HskEssayGrading, HskEssayRow, HskSetRow, HskSpeakingTask } from "@/lib/types";
import { HSK_SPEAK_TYPES, SPEAK_CRITERIA, hskSpeakPartMeta, spokenSec } from "@/lib/hsk-speaking";
import { groupSequence, lineClip } from "@/lib/hsk-listening";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { SelectToVocab } from "@/components/chinese/select-to-vocab";
import { PlayerBar, Wave, useListenPlayer, type Player } from "./hsk-listening";
import { SelectHint, mmss } from "./hsk-solve";
import { PhotoPanels, SpeakingHeader } from "./hsk-speaking-bits";
import { ComposeScore, Expressions, ModelAnswer, MyEssay, PointRow, ReportCompose } from "./hsk-writing-result";

/*
 * 말하기 채점 화면: 점수(내용 · 구성 · 어휘·문법 · 분량) → 빠짐없이 말했는지
 *   (1부분은 들려준 글을 문장마다: 다시 듣기 · 기억할 핵심 · 말했는지) → 준비 메모 → 내 답 고치기(고친 곳 · 교정본)
 * → 모범답변(아웃라인 · 병음·해석) → 활용 표현 · 어휘(단어장).
 */

export function SpeakingResult({
  set,
  essay,
  onHome,
  onRetry,
  onNext,
}: {
  set: HskSetRow;
  essay: HskEssayRow;
  onHome: () => void;
  onRetry: () => void;
  onNext?: () => void;
}) {
  const task = set.speaking!;
  const g = essay.grading;
  const meta = hskSpeakPartMeta(set.part);
  const [report, setReport] = React.useState(false);
  const sec = spokenSec(essay.chars);

  return (
    <SelectToVocab className="space-y-5 pb-10">
      <SpeakingHeader
        set={set}
        showType
        badge={essay.mode === "retry" ? <Badge tone="warning">다시 답하기</Badge> : undefined}
        right={
          <Button variant="ghost" size="sm" onClick={onHome}>
            말하기 홈
          </Button>
        }
      />

      <ComposeScore
        section="speaking"
        essay={essay}
        criteria={SPEAK_CRITERIA}
        lengthText={lengthComment(essay.chars, task)}
        meta={
          <>
            {essay.chars}자 · 말로 약 {mmss(sec)} (답변 시간 {mmss(task.answer_sec)})
            {essay.prep_sec != null && ` · 준비 ${mmss(essay.prep_sec)}`}
            {essay.duration_sec != null && ` · 답변 ${mmss(essay.duration_sec)}${essay.duration_sec > task.answer_sec ? " (넘김)" : ""}`}
            {!!essay.replays && ` · 다시 들음 ${essay.replays}번`}
            {essay.used_hint && " · 표현 힌트 봄"}
          </>
        }
        actions={
          <>
            <Button variant="secondary" onClick={onRetry}>
              <RotateCcw className="size-4" /> 다시 답하기
            </Button>
            {onNext && (
              <Button onClick={onNext}>
                다음 문제 <ArrowRight className="size-4" />
              </Button>
            )}
          </>
        }
      />

      {task.kind === "retell" ? <RetellReview set={set} grading={g} /> : <TaskReview set={set} task={task} grading={g} />}

      {essay.memo && (
        <Card>
          <CardBody className="space-y-2">
            <p className="flex items-center gap-1.5 text-caption font-medium text-muted">
              <NotebookPen className="size-3.5" /> 준비 메모
            </p>
            <p className="whitespace-pre-wrap text-caption leading-relaxed">{essay.memo}</p>
          </CardBody>
        </Card>
      )}

      <MyEssay essay={essay} grading={g} minChars={task.min_chars} title="내 답" grid={false} />

      <ModelAnswer set={set} task={task} title="모범답변" grid={false} wideLabels />

      <Expressions set={set} task={task} book={HSK_SPEAK_TYPES[task.type].book} idPrefix="hsks" />

      <div className="flex flex-wrap justify-center gap-2 pt-2">
        <Button variant="secondary" onClick={onHome}>
          <Home className="size-4" /> 말하기 홈
        </Button>
        <Button variant="secondary" onClick={onRetry}>
          <RotateCcw className="size-4" /> 다시 답하기
        </Button>
        {onNext && (
          <Button onClick={onNext}>
            다음 문제 <ArrowRight className="size-4" />
          </Button>
        )}
      </div>
      <div className="flex justify-center">
        <Button variant="ghost" size="sm" onClick={() => setReport(true)} className="text-subtle">
          <Flag className="size-3.5" /> 문제가 이상해요
        </Button>
      </div>
      <ReportCompose
        open={report}
        onClose={() => setReport(false)}
        set={set}
        section="speaking"
        onDone={onHome}
        description={`${
          set.part === 1 ? "음성 · 지문이 이상하거나 " : set.part === 2 ? "사진이 이야기와 맞지 않거나 " : "질문이 이상하거나 "
        }모범답변이 이상한 문제는 빼 둡니다. ${meta.short} 기록에서도 이 문제로 답한 것이 사라집니다.`}
      />
    </SelectToVocab>
  );
}

function lengthComment(chars: number, task: HskSpeakingTask) {
  const min = task.min_chars;
  const head = `${chars}자, 말로 하면 약 ${mmss(spokenSec(chars))}예요.`;
  if (chars < min) return `${head} 답변 시간 ${mmss(task.answer_sec)}을 채우려면 ${min}자 이상은 말해야 해요. 모자란 만큼 깎였어요.`;
  if (spokenSec(chars) > task.answer_sec) return `${head} 분량은 충분하지만 답변 시간 ${mmss(task.answer_sec)} 안에 다 말하기는 빠듯해요.`;
  return `${head} 답변 시간 ${mmss(task.answer_sec)}을 채울 만큼 말했어요.`;
}

/* ───────── 2 · 3부분: 문제와 빠짐없이 말했는지 ───────── */

function TaskReview({ set, task, grading: g }: { set: HskSetRow; task: HskSpeakingTask; grading: HskEssayGrading }) {
  return (
    <Card>
      <CardBody className="space-y-4">
        <p className="text-caption font-medium text-muted">문제</p>
        <div className="space-y-2">
          <p lang="zh-CN" data-zh-context className={cn("font-medium leading-relaxed", task.kind === "question" ? "text-[1.1875rem]" : "text-[1.0625rem]")}>
            {task.prompt}
          </p>
          <p className="text-caption leading-relaxed text-muted">{task.prompt_ko}</p>
        </div>
        {task.kind === "picture" && <PhotoPanels setId={set.id} className="mx-auto max-w-[40rem]" />}
        <div className="space-y-2 border-t border-border pt-4">
          <p className="text-caption font-medium text-muted">{task.kind === "picture" ? "사진마다 말했는지" : "질문이 요구한 것을 말했는지"}</p>
          <ul className="space-y-2">
            {g.points.map((p, i) => (
              <PointRow key={i} label={p.label} want={task.points[i]?.ko ?? ""} status={p.status} note={p.note_ko} doneLabel="말함" />
            ))}
          </ul>
        </div>
      </CardBody>
    </Card>
  );
}

/* ───────── 1부분: 들려준 글 ───────── */

const STATUS = {
  full: { icon: Check, label: "말함", cls: "bg-success-soft text-success" },
  partial: { icon: CircleDashed, label: "조금", cls: "bg-warning-soft text-warning" },
  missing: { icon: X, label: "빠짐", cls: "bg-danger-soft text-danger" },
} as const;

/**
 * 들려준 글을 문장마다 (교재 STEP 1 표처럼): 문장 · 기억할 핵심 · 내가 말했는지.
 * 문장을 누르면 그 문장만 다시 듣는다.
 */
function RetellReview({ set, grading: g }: { set: HskSetRow; grading: HskEssayGrading }) {
  const task = set.speaking!;
  const group = set.script?.groups[0];
  const player = useListenPlayer(set);
  const toast = useToast();
  const [showKo, setShowKo] = React.useState(false);
  const all = player.playing?.key === "all";

  const play = (key: string, steps: Parameters<Player["play"]>[1]) => {
    if (player.playing?.key === key) return player.stop();
    void player.play(key, steps).then((ok) => {
      if (ok === false) toast.push({ tone: "error", title: "소리를 내지 못했어요", description: "한 번 더 눌러 주세요." });
    });
  };
  const counts = g.points.reduce(
    (acc, p) => ({ ...acc, [p.status]: acc[p.status] + 1 }),
    { full: 0, partial: 0, missing: 0 } as Record<keyof typeof STATUS, number>,
  );

  return (
    <Card>
      <CardBody className="space-y-4">
        <div className="flex flex-wrap items-baseline gap-2">
          <p className="flex-1 text-caption font-medium text-muted">들려준 글 · 기억할 핵심</p>
          <p className="text-micro text-subtle">
            핵심 {task.points.length}개 중 <b className="text-success">{counts.full}</b> 말함
            {counts.partial > 0 && <> · <b className="text-warning">{counts.partial}</b> 조금</>}
            {counts.missing > 0 && <> · <b className="text-danger">{counts.missing}</b> 빠짐</>}
          </p>
        </div>
        {group && (
          <PlayerBar player={player}>
            <div className="flex flex-wrap gap-1.5">
              <Button variant={all ? "accent" : "ghost"} size="sm" onClick={() => play("all", groupSequence(group, 0))}>
                {all ? <Square className="size-3.5" /> : <Play className="size-3.5" />} {all ? "멈추기" : "처음부터 듣기"}
              </Button>
              <Button variant={showKo ? "secondary" : "ghost"} size="sm" onClick={() => setShowKo((v) => !v)} aria-pressed={showKo}>
                <Languages className="size-3.5" /> {showKo ? "해석 숨기기" : "해석 보기"}
              </Button>
            </div>
          </PlayerBar>
        )}
        <ol className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {task.points.map((p, i) => {
            const r = g.points[i];
            const s = STATUS[r?.status ?? "missing"];
            const Icon = s.icon;
            const key = `l${i}`;
            const on = player.playing?.clip === lineClip(0, i);
            return (
              <li key={i} className={cn("space-y-2 px-3.5 py-3 transition-colors", on && "bg-accent-soft/40")}>
                <div className="flex gap-3">
                  <span className={cn("mt-1 inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-micro font-semibold", s.cls)}>
                    <Icon className="size-3.5" /> {s.label}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <button
                      type="button"
                      disabled={!group}
                      onClick={() => play(key, [{ clip: lineClip(0, i), gap: 0 }])}
                      className="group inline text-left"
                      title="이 문장만 듣기"
                    >
                      <span lang="zh-CN" data-zh-context className="text-[1.0625rem] leading-relaxed group-hover:text-accent">
                        {p.zh}
                      </span>
                      {on ? (
                        <Wave className="ml-1 inline size-3.5 text-accent" />
                      ) : (
                        <Play className="ml-1 inline size-3 text-subtle opacity-60 group-hover:opacity-100" />
                      )}
                    </button>
                    {showKo && group?.ko?.[i] && <p className="text-caption leading-relaxed text-muted">{group.ko[i]}</p>}
                    <p className="text-caption">
                      <Badge className="mr-1.5">핵심</Badge>
                      {p.ko}
                    </p>
                    {r?.note_ko && <p className="text-caption leading-relaxed text-foreground/90">{r.note_ko}</p>}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        <details className="group rounded-lg bg-surface-2/60 px-3.5 py-2.5">
          <summary className="cursor-pointer text-caption font-medium text-muted">전체 해석</summary>
          <p className="mt-2 text-caption leading-relaxed">{set.translation_ko}</p>
        </details>
        <SelectHint />
      </CardBody>
    </Card>
  );
}

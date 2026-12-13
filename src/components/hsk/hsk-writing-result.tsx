"use client";

import * as React from "react";
import { ArrowRight, Check, CircleDashed, Flag, Home, Lightbulb, RotateCcw, Sparkles, X } from "lucide-react";
import type { HskComposeTask, HskEssayGrading, HskEssayRow, HskSetRow } from "@/lib/types";
import {
  CORRECTION_KIND_LABEL,
  ESSAY_CRITERIA,
  HSK_WRITE_TYPES,
  essayParagraphs,
  hskWritePartMeta,
  scoreBand,
} from "@/lib/hsk-writing";
import { cn } from "@/lib/utils";
import { useReportHsk } from "@/lib/query/hooks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Segmented } from "@/components/ui/segmented";
import { useToast } from "@/components/ui/toast";
import { SelectToVocab } from "@/components/chinese/select-to-vocab";
import { PlayButtons } from "@/components/talk/talk-bits";
import { AddWord, SelectHint, mmss } from "./hsk-solve";
import { HskStudy } from "./hsk-study";
import { ManuscriptGrid, PanelImage, WritingHeader } from "./hsk-writing-bits";

/*
 * 쓰기 채점 화면: 점수(내용 · 구성 · 어휘·문법 · 분량) → 빠짐없이 썼는지 → 내 글 고치기(고친 곳 · 교정본 · 원고지)
 * → 모범답안(아웃라인 · 병음·해석 · 원고지) → 활용 표현 · 어휘(단어장).
 * 점수 카드 · 내 글 · 모범답안 · 표현 · 신고는 말하기 채점 화면(hsk-speaking-result.tsx)도 함께 쓴다.
 */

export const TONE_TEXT = { success: "text-success", accent: "text-accent", warning: "text-warning", danger: "text-danger" } as const;
const TONE_BAR = { success: "bg-success", accent: "bg-accent", warning: "bg-warning", danger: "bg-danger" } as const;

export function WritingResult({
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
  const task = set.writing!;
  const g = essay.grading;
  const [report, setReport] = React.useState(false);

  return (
    <SelectToVocab className="space-y-5 pb-10">
      <WritingHeader
        set={set}
        showType
        badge={essay.mode === "retry" ? <Badge tone="warning">다시 쓰기</Badge> : undefined}
        right={
          <Button variant="ghost" size="sm" onClick={onHome}>
            쓰기 홈
          </Button>
        }
      />

      <ComposeScore
        essay={essay}
        criteria={ESSAY_CRITERIA}
        lengthText={lengthComment(essay.chars, task.min_chars)}
        meta={
          <>
            {essay.chars}자 (최소 {task.min_chars}자)
            {essay.duration_sec != null && ` · ${mmss(essay.duration_sec)} 걸림`}
            {essay.used_hint && " · 표현 힌트 봄"}
          </>
        }
        actions={
          <>
            <Button variant="secondary" onClick={onRetry}>
              <RotateCcw className="size-4" /> 다시 쓰기
            </Button>
            {onNext && (
              <Button onClick={onNext}>
                다음 문제 <ArrowRight className="size-4" />
              </Button>
            )}
          </>
        }
      />

      {/* 문제 + 빠짐없이 썼는지 */}
      <Card>
        <CardBody className="space-y-4">
          <p className="text-caption font-medium text-muted">문제</p>
          <div className={cn("grid gap-4", task.kind === "picture" && "sm:grid-cols-[minmax(0,15rem)_1fr]")}>
            {task.kind === "picture" && <PanelImage setId={set.id} />}
            <div className="space-y-2">
              <p lang="zh-CN" data-zh-context className="text-[1.0625rem] font-medium leading-relaxed">{task.prompt}</p>
              <p className="text-caption leading-relaxed text-muted">{task.prompt_ko}</p>
            </div>
          </div>
          <div className="space-y-2 border-t border-border pt-4">
            <p className="text-caption font-medium text-muted">{task.kind === "picture" ? "그림마다 썼는지" : "제시문이 요구한 것을 썼는지"}</p>
            <ul className="space-y-2">
              {g.points.map((p, i) => (
                <PointRow key={i} label={p.label} want={task.points[i]?.ko ?? ""} status={p.status} note={p.note_ko} />
              ))}
            </ul>
          </div>
        </CardBody>
      </Card>

      <MyEssay essay={essay} grading={g} minChars={task.min_chars} />

      <ModelAnswer set={set} task={task} />

      <Expressions set={set} task={task} book={HSK_WRITE_TYPES[task.type].book} />

      <div className="flex flex-wrap justify-center gap-2 pt-2">
        <Button variant="secondary" onClick={onHome}>
          <Home className="size-4" /> 쓰기 홈
        </Button>
        <Button variant="secondary" onClick={onRetry}>
          <RotateCcw className="size-4" /> 다시 쓰기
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
      <ReportWriting open={report} onClose={() => setReport(false)} set={set} onDone={onHome} />
    </SelectToVocab>
  );
}

/** 채점 점수 카드 (쓰기 · 말하기): 총점 · 등급 · 총평 · 항목별 막대 */
export function ComposeScore({
  essay,
  criteria,
  lengthText,
  meta,
  actions,
  section = "writing",
}: {
  section?: "writing" | "speaking";
  essay: HskEssayRow;
  criteria: ReadonlyArray<{ key: keyof HskEssayGrading["scores"]; label: string; max: number; hint: string }>;
  /** 분량 항목 설명 (서버가 글자 수로 매긴 것) */
  lengthText: string;
  meta: React.ReactNode;
  actions: React.ReactNode;
}) {
  const g = essay.grading;
  const band = scoreBand(essay.score, section);
  return (
    <Card className={cn("overflow-hidden", band.tone === "success" && "border-success/40")}>
      <CardBody className="space-y-5">
        <div className="flex flex-wrap items-center gap-5">
          <div className="flex items-baseline gap-1">
            <span className={cn("text-[2.75rem] font-semibold leading-none tracking-tight tabular", TONE_TEXT[band.tone])}>{essay.score}</span>
            <span className="text-title font-medium text-subtle">/ 100</span>
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-heading font-semibold">{band.label}</p>
            <p className="text-caption text-muted">{meta}</p>
          </div>
          <div className="flex flex-wrap gap-2">{actions}</div>
        </div>
        <p className="rounded-lg bg-surface-2 px-3.5 py-2.5 text-body leading-relaxed">{g.summary_ko}</p>
        <ul className="grid gap-3 sm:grid-cols-2">
          {criteria.map((c) => {
            const v = g.scores[c.key];
            const ratio = v / c.max;
            const tone = ratio >= 0.85 ? "success" : ratio >= 0.7 ? "accent" : ratio >= 0.55 ? "warning" : "danger";
            const comment = c.key === "length" ? lengthText : g.comments[c.key];
            return (
              <li key={c.key} className="space-y-1.5">
                <div className="flex items-baseline gap-2">
                  <span className="text-body font-semibold">{c.label}</span>
                  <span className="text-micro text-subtle">{c.hint}</span>
                  <span className="ml-auto text-caption tabular">
                    <b className={TONE_TEXT[tone]}>{v}</b>
                    <span className="text-subtle"> / {c.max}</span>
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <div className={cn("h-full rounded-full", TONE_BAR[tone])} style={{ width: `${Math.round(ratio * 100)}%` }} />
                </div>
                <p className="text-caption leading-relaxed text-muted">{comment}</p>
              </li>
            );
          })}
        </ul>
        <p className="text-micro text-subtle">AI가 HSK 5급 기준으로 매긴 예상 점수예요. 실제 시험 채점과는 다를 수 있어요.</p>
      </CardBody>
    </Card>
  );
}

function lengthComment(chars: number, min: number) {
  return chars >= min ? `${chars}자로 최소 ${min}자를 채웠어요.` : `${chars}자로 최소 ${min}자에 ${min - chars}자 모자라요. 모자란 만큼 깎였어요.`;
}

const STATUS = {
  full: { icon: Check, label: "씀", cls: "bg-success-soft text-success" },
  partial: { icon: CircleDashed, label: "조금", cls: "bg-warning-soft text-warning" },
  missing: { icon: X, label: "빠짐", cls: "bg-danger-soft text-danger" },
} as const;

export function PointRow({
  label,
  want,
  status,
  note,
  doneLabel = "씀",
}: {
  label: string;
  want: string;
  status: keyof typeof STATUS;
  note: string;
  /** 다 했을 때 표시 (쓰기 "씀" · 말하기 "말함") */
  doneLabel?: string;
}) {
  const s = STATUS[status];
  const Icon = s.icon;
  return (
    <li className="flex gap-3 rounded-lg bg-surface-2/60 px-3 py-2.5">
      <span className={cn("mt-0.5 inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-micro font-semibold", s.cls)}>
        <Icon className="size-3.5" /> {status === "full" ? doneLabel : s.label}
      </span>
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-caption">
          <b>{label}</b> <span className="text-muted">{want}</span>
        </p>
        {note && <p className="text-caption leading-relaxed text-foreground/90">{note}</p>}
      </div>
    </li>
  );
}

/* ───────── 내 글 ───────── */

interface Located {
  /** 화면 번호 (글 순서) */
  n: number;
  from: number;
  to: number;
  c: HskEssayGrading["corrections"][number];
}

/** 고친 곳을 글 속 위치로 (겹치면 다음 자리를 찾는다), 글 순서대로 번호 */
function locate(body: string, corrections: HskEssayGrading["corrections"]): Located[] {
  const used: Array<[number, number]> = [];
  const out: Omit<Located, "n">[] = [];
  for (const c of corrections) {
    let from = body.indexOf(c.original);
    while (from >= 0 && used.some(([a, b]) => from < b && from + c.original.length > a)) from = body.indexOf(c.original, from + 1);
    if (from < 0) continue;
    used.push([from, from + c.original.length]);
    out.push({ from, to: from + c.original.length, c });
  }
  return out.sort((a, b) => a.from - b.from).map((x, i) => ({ ...x, n: i + 1 }));
}

type EssayView = "marked" | "revised" | "grid";

export function MyEssay({
  essay,
  grading: g,
  minChars,
  title = "내 글",
  grid = true,
}: {
  essay: HskEssayRow;
  grading: HskEssayGrading;
  minChars: number;
  title?: string;
  /** 원고지로 보기 (쓰기만) */
  grid?: boolean;
}) {
  const [view, setView] = React.useState<EssayView>("marked");
  const [active, setActive] = React.useState<number | null>(null);
  const marks = React.useMemo(() => locate(essay.body, g.corrections), [essay.body, g.corrections]);

  return (
    <Card>
      <CardBody className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <p className="flex-1 text-caption font-medium text-muted">{title}</p>
          <Segmented<EssayView>
            size="sm"
            value={view}
            onChange={setView}
            options={[
              { value: "marked", label: `고친 곳 ${marks.length}` },
              { value: "revised", label: "교정본" },
              ...(grid ? [{ value: "grid" as const, label: "원고지" }] : []),
            ]}
          />
        </div>

        {view === "marked" ? (
          <>
            <MarkedEssay body={essay.body} marks={marks} active={active} onPick={setActive} />
            {marks.length ? (
              <ol className="space-y-2">
                {marks.map((m) => (
                  <li key={m.n}>
                    <button
                      type="button"
                      onClick={() => setActive(active === m.n ? null : m.n)}
                      className={cn(
                        "flex w-full gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors",
                        active === m.n ? "border-accent/50 bg-accent-soft/40" : "border-border hover:bg-surface-2",
                      )}
                    >
                      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-danger text-[0.6875rem] font-bold text-white">
                        {m.n}
                      </span>
                      <div className="min-w-0 flex-1 space-y-1">
                        <p lang="zh-CN" className="flex flex-wrap items-baseline gap-x-2 text-body">
                          <span className="text-danger line-through decoration-danger/60">{m.c.original}</span>
                          <ArrowRight className="size-3.5 self-center text-subtle" />
                          <span className="font-semibold text-success">{m.c.corrected}</span>
                          <Badge className="ml-auto self-center">{CORRECTION_KIND_LABEL[m.c.kind]}</Badge>
                        </p>
                        <p className="text-caption leading-relaxed text-muted">{m.c.reason_ko}</p>
                      </div>
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="rounded-lg bg-success-soft/60 px-3.5 py-2.5 text-caption text-success">고칠 곳을 찾지 못했어요. 문법이 깔끔해요.</p>
            )}
          </>
        ) : view === "revised" ? (
          <div data-zh-context lang="zh-CN" className="space-y-2 text-[1.0625rem] leading-[1.9]">
            {essayParagraphs(g.revised).map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        ) : (
          <ManuscriptGrid text={essay.body} minChars={minChars} />
        )}

        {g.good.length > 0 && (
          <div className="space-y-2 border-t border-border pt-4">
            <p className="flex items-center gap-1.5 text-caption font-medium text-muted">
              <Sparkles className="size-3.5 text-accent" /> 잘 쓴 표현
            </p>
            <ul className="space-y-1.5">
              {g.good.map((x) => (
                <li key={x.quote} className="text-caption leading-relaxed">
                  <span lang="zh-CN" className="mr-1.5 rounded bg-accent-soft px-1.5 py-0.5 text-body font-medium text-accent">
                    {x.quote}
                  </span>
                  <span className="text-muted">{x.note_ko}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <SelectHint />
      </CardBody>
    </Card>
  );
}

/** 내 글 위에 고친 곳: 틀린 말은 빨간 취소선, 바로 뒤에 고친 말 초록, 번호 */
function MarkedEssay({
  body,
  marks,
  active,
  onPick,
}: {
  body: string;
  marks: Located[];
  active: number | null;
  onPick: (n: number | null) => void;
}) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const m of marks) {
    if (m.from > at) parts.push(body.slice(at, m.from));
    parts.push(
      <button
        key={m.n}
        type="button"
        onClick={() => onPick(active === m.n ? null : m.n)}
        className={cn("inline rounded px-0.5 text-left transition-colors", active === m.n ? "bg-accent-soft" : "hover:bg-surface-2")}
      >
        <del className="text-danger decoration-danger/70">{m.c.original}</del>
        <ins className="font-semibold text-success no-underline">{m.c.corrected}</ins>
        <sup className="ml-0.5 text-[0.625rem] font-bold text-danger">{m.n}</sup>
      </button>,
    );
    at = m.to;
  }
  if (at < body.length) parts.push(body.slice(at));
  return (
    <p data-zh-context lang="zh-CN" className="whitespace-pre-wrap text-[1.0625rem] leading-[2]">
      {parts}
    </p>
  );
}

/* ───────── 모범답안 ───────── */

type AnswerView = "outline" | "study" | "grid";

export function ModelAnswer({
  set,
  task,
  title = "모범답안",
  grid = true,
  wideLabels = false,
}: {
  set: HskSetRow;
  task: HskComposeTask;
  title?: string;
  /** 원고지로 보기 (쓰기만) */
  grid?: boolean;
  /** 아웃라인 칸 이름이 길 때 (말하기: 이유 1 · 근거 …) */
  wideLabels?: boolean;
}) {
  const [view, setView] = React.useState<AnswerView>("outline");
  return (
    <Card>
      <CardBody className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <p className="flex-1 text-caption font-medium text-muted">{title}</p>
          <Segmented<AnswerView>
            size="sm"
            value={view}
            onChange={setView}
            options={[
              { value: "outline", label: "아웃라인" },
              { value: "study", label: "병음·해석" },
              ...(grid ? [{ value: "grid" as const, label: "원고지" }] : []),
            ]}
          />
        </div>
        {task.subject_ko && (
          <p className="text-caption">
            <Badge tone="accent" className="mr-1.5">소재</Badge>
            {task.subject_ko}
          </p>
        )}
        {view === "outline" ? (
          <ol className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {task.outline.map((o) => (
              <li
                key={o.label}
                className={cn(
                  "grid gap-x-4 gap-y-1.5 px-3.5 py-3",
                  wideLabels ? "sm:grid-cols-[5.5rem_minmax(0,1fr)_minmax(0,1.2fr)]" : "sm:grid-cols-[3.5rem_minmax(0,1fr)_minmax(0,1.2fr)]",
                )}
              >
                <span className="text-caption font-semibold text-accent">{o.label}</span>
                <p className="text-caption leading-relaxed text-muted">{o.ko}</p>
                <p lang="zh-CN" data-zh-context className="text-body leading-relaxed">
                  {o.zh}
                </p>
              </li>
            ))}
          </ol>
        ) : view === "study" ? (
          <HskStudy set={set} graded={[]} />
        ) : (
          <ManuscriptGrid text={task.model_answer} minChars={task.min_chars} />
        )}
        {view !== "study" && (
          <details className="group rounded-lg bg-surface-2/60 px-3.5 py-2.5">
            <summary className="cursor-pointer text-caption font-medium text-muted">전체 해석</summary>
            <p className="mt-2 whitespace-pre-line text-caption leading-relaxed">{task.model_answer_ko}</p>
          </details>
        )}
      </CardBody>
    </Card>
  );
}

/* ───────── 활용 표현 · 어휘 ───────── */

/** 단어장 문맥: 모범답안에서 그 말이 들어간 문장 */
function sentenceOf(text: string, word: string) {
  const plain = word.replace(/…+|\.{3,}/g, "");
  return text.split(/(?<=[。！？])/).find((s) => s.includes(plain))?.trim() ?? text.slice(0, 80);
}

export function Expressions({
  set,
  task,
  book,
  idPrefix = "hskw",
}: {
  set: HskSetRow;
  task: HskComposeTask;
  /** 교재 유형 이름 */
  book: string;
  /** 발음 버튼 id 머리 */
  idPrefix?: string;
}) {
  return (
    <Card>
      <CardBody className="space-y-4">
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-caption font-medium text-muted">
            <Lightbulb className="size-3.5" /> 활용 표현
            <span className="text-subtle">· {book}</span>
          </p>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {task.expressions.map((e) => (
              <ExprRow key={e.zh} idPrefix={idPrefix} setId={set.id} zh={e.zh} pinyin={e.pinyin} ko={e.ko} context={sentenceOf(task.model_answer, e.zh)} />
            ))}
          </ul>
        </div>
        <div className="space-y-2">
          <p className="text-caption font-medium text-muted">어휘</p>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {task.words.map((w) => (
              <ExprRow
                key={w.hanzi}
                idPrefix={idPrefix}
                setId={set.id}
                zh={w.hanzi}
                pinyin={w.pinyin}
                ko={w.ko}
                pos={w.pos}
                context={sentenceOf(task.model_answer, w.hanzi)}
              />
            ))}
          </ul>
        </div>
      </CardBody>
    </Card>
  );
}

function ExprRow({
  idPrefix,
  setId,
  zh,
  pinyin,
  ko,
  pos,
  context,
}: {
  idPrefix: string;
  setId: string;
  zh: string;
  pinyin: string;
  ko: string;
  pos?: string;
  context: string;
}) {
  // 단어장에는 말줄임표를 뺀 말로 (……得很认真 → 得很认真)
  const word = zh.replace(/…+|\.{3,}/g, "").trim();
  return (
    <li className="flex items-start gap-3 px-3.5 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span lang="zh-CN" className="text-[1.0625rem] font-semibold">{zh}</span>
          <span className="text-caption text-accent">{pinyin}</span>
        </p>
        <p className="text-caption text-muted">
          {pos && <span className="mr-1 inline-flex size-4 items-center justify-center rounded-sm border border-border text-[0.625rem]">{pos}</span>}
          {ko}
        </p>
      </div>
      <PlayButtons id={`${idPrefix}:${setId}:${word}`} text={word} gender="female" slow={false} className="shrink-0" />
      <AddWord word={word} context={context} />
    </li>
  );
}

/* ───────── 신고 ───────── */

function ReportWriting({ open, onClose, set, onDone }: { open: boolean; onClose: () => void; set: HskSetRow; onDone: () => void }) {
  const meta = hskWritePartMeta(set.part);
  return (
    <ReportCompose
      open={open}
      onClose={onClose}
      set={set}
      section="writing"
      onDone={onDone}
      description={`${set.part === 1 ? "그림이 이야기와 맞지 않거나 " : ""}제시문 · 모범답안이 이상한 문제는 빼 둡니다. ${meta.short} 기록에서도 이 문제로 쓴 글이 사라집니다.`}
    />
  );
}

/** 쓰기 · 말하기 문제 신고 (풀에서 빼고 기록에서도 감춘다) */
export function ReportCompose({
  open,
  onClose,
  set,
  section,
  description,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  set: HskSetRow;
  section: "writing" | "speaking";
  description: string;
  onDone: () => void;
}) {
  const toast = useToast();
  const report = useReportHsk();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="이 문제를 신고할까요?"
      description={description}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            취소
          </Button>
          <Button
            variant="danger"
            loading={report.isPending}
            onClick={() =>
              report.mutate(
                { id: set.id, level: set.level, section },
                {
                  onSuccess: () => {
                    onClose();
                    toast.push({ tone: "success", title: "신고했어요. 이 문제는 더 나오지 않아요" });
                    onDone();
                  },
                  onError: (e) => toast.push({ tone: "error", title: "신고하지 못했습니다", description: e.message }),
                },
              )
            }
          >
            신고
          </Button>
        </>
      }
    />
  );
}

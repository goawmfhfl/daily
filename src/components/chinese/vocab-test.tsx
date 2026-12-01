"use client";

import * as React from "react";
import { ArrowRight, Check, CircleHelp, RotateCcw, Trophy, X } from "lucide-react";
import type { ZhVocabRow } from "@/lib/types";
import { ZH_VOCAB_KIND_LABEL } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { useReviewZhVocab } from "@/lib/query/hooks";
import { nextKnowLabel, STATUS_META, vocabStatus } from "@/lib/zh-review";
import { findCloze, gradeAnswer, hanCount, maskAnswer, numberedPinyin, type Cloze, type ClozePart, type Grade } from "@/lib/zh-answer";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { StageDots } from "./stage-dots";

interface Answer {
  text: string;
  grade: Grade;
  /** 동의어·다른 표기라 내가 맞은 걸로 바꿨는지 */
  overridden: boolean;
}

const passed = (a: Answer) => a.overridden || a.grade.verdict === "correct";

/** "1) … 2) …" 처럼 이어 쓴 뜻을 뜻풀이 하나씩 나눈다 */
function senses(m: string) {
  const list = m
    .split(/(?:^|\s+)\d+\)\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length ? list : [m.trim()];
}

/** 뜻풀이 하나: 괄호 속 보충 설명은 흐리고 작게 (예: 참지 못하고, 절로 (어떤 감정이 나옴)) */
function Gloss({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\([^()]*\))/).map((part, i) =>
        /^\(.*\)$/.test(part) ? (
          <span key={i} className="text-[0.8em] font-normal text-muted">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

/**
 * 단어 시험: 한국어 뜻을 보고 중국어를 입력한다 (HSK IBT 처럼 병음으로 친다).
 * 맞으면 다음 복습 단계로, 틀리면 외우는 중으로 돌아간다. 결과는 다음 문제로 넘어갈 때 저장한다
 * (그 전까지는 "맞은 걸로 할게요"로 바꿀 수 있다).
 */
export function VocabTest({
  queue,
  items,
  today,
  tones,
  showPinyin,
  onClose,
  onRetry,
}: {
  /** 시작할 때 고정한 문제 순서 (단어 id) */
  queue: string[];
  /** 최신 단어 데이터 */
  items: ZhVocabRow[];
  today: string;
  /** 성조까지 채점 */
  tones: boolean;
  /** 문제 예문에 병음을 보일지 (단어장의 병음 보기 설정) */
  showPinyin: boolean;
  onClose: () => void;
  /** 틀린 문제만 다시 */
  onRetry: (ids: string[]) => void;
}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const nextRef = React.useRef<HTMLButtonElement>(null);
  const toast = useToast();
  const review = useReviewZhVocab();
  const [pos, setPos] = React.useState(0);
  const [text, setText] = React.useState("");
  /** 지금 문제의 채점 결과 (아직 저장 전) */
  const [current, setCurrent] = React.useState<Answer | null>(null);
  const [answers, setAnswers] = React.useState<Map<string, Answer>>(() => new Map());

  // 문제를 고정할 때 단어 데이터도 같이 잡아 둔다 (시험 중 단계가 바뀌어도 문제는 그대로)
  const [snapshot] = React.useState(() => new Map(items.map((v) => [v.id, v])));
  const questions = React.useMemo(() => queue.map((id) => snapshot.get(id)).filter((v): v is ZhVocabRow => !!v), [queue, snapshot]);
  const item = questions[pos];
  const done = pos >= questions.length;
  /** 정답 단어를 빈칸으로 만든 예문 (없으면 null) */
  const cloze = React.useMemo(() => (item ? findCloze(item.hanzi, item.examples) : null), [item]);

  React.useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);

  // 답을 채점하면 "다음"에, 다음 문제로 가면 입력칸에 손이 가게
  React.useEffect(() => {
    if (current) nextRef.current?.focus();
    else inputRef.current?.focus();
  }, [current, pos]);

  const commit = React.useCallback(
    (id: string, a: Answer) => {
      review.mutate(
        { id, action: passed(a) ? "know" : "again" },
        { onError: (e) => toast.push({ tone: "error", title: "결과를 저장하지 못했습니다", description: e.message }) },
      );
    },
    [review, toast],
  );

  function check(answer: string) {
    if (!item || current) return;
    const a: Answer = { text: answer.trim(), grade: gradeAnswer(answer, item, { tones }), overridden: false };
    setCurrent(a);
  }

  function next() {
    if (!item || !current) return;
    commit(item.id, current);
    setAnswers((m) => new Map(m).set(item.id, current));
    setCurrent(null);
    setText("");
    setPos((p) => p + 1);
  }

  function close() {
    // 채점만 하고 닫아도 그 문제 결과는 저장한다
    if (item && current) commit(item.id, current);
    onClose();
  }

  const total = questions.length;
  const answered = pos + (current ? 1 : 0);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-background p-0 text-foreground backdrop:bg-black/50 open:animate-fade-in sm:m-auto sm:h-[min(44rem,92dvh)] sm:w-[min(40rem,94vw)] sm:rounded-2xl sm:border sm:border-border sm:shadow-lg"
    >
      <div className="flex h-full flex-col">
        <header className="flex items-center gap-3 border-b border-border px-4 py-3 sm:px-5">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-caption font-semibold">
              단어 시험
              <span className="rounded-full bg-surface-2 px-2 py-0.5 text-micro font-medium text-muted">
                {tones ? "병음 + 성조" : "병음 · 한자"}
              </span>
            </p>
            <div className="mt-1.5 flex items-center gap-2">
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-surface-3">
                <div
                  className="h-full rounded-full bg-accent transition-[width] duration-300"
                  style={{ width: `${total ? (answered / total) * 100 : 0}%` }}
                />
              </div>
              <span className="text-micro tabular text-subtle">
                {Math.min(pos + 1, total)}/{total}
              </span>
            </div>
          </div>
          <Button variant="ghost" size="icon" aria-label="시험 닫기" onClick={close}>
            <X className="size-4" />
          </Button>
        </header>

        {done || !item ? (
          <Finished
            questions={questions}
            answers={answers}
            onClose={close}
            onRetry={() => onRetry(questions.filter((q) => !passedOf(answers.get(q.id))).map((q) => q.id))}
          />
        ) : (
          <>
            <div key={item.id} className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 py-8 animate-fade-in">
              <Question item={item} today={today} cloze={cloze} revealed={!!current} showPinyin={showPinyin} />
              {current && <Result item={item} answer={current} tones={tones} showExample={!cloze} />}
            </div>

            <footer className="border-t border-border px-4 py-4 safe-bottom sm:px-5">
              {!current ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (text.trim()) check(text);
                  }}
                  className="space-y-3"
                >
                  <input
                    ref={inputRef}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      // 병음·한글 입력기로 글자를 고르는 중의 Enter 는 답 내기가 아니다
                      if (e.key === "Enter" && e.nativeEvent.isComposing) e.preventDefault();
                    }}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="done"
                    aria-label="중국어 답"
                    placeholder={tones ? "병음과 성조 (예: lai2 de ji2, láidejí)" : "병음이나 한자 (예: laideji, 来得及)"}
                    className="h-14 w-full rounded-xl border border-border-strong bg-surface px-4 text-center text-[1.25rem] font-medium tracking-wide outline-none transition-colors placeholder:text-[0.9375rem] placeholder:font-normal placeholder:tracking-normal placeholder:text-subtle focus:border-accent focus:ring-2 focus:ring-accent/25"
                  />
                  <div className="grid grid-cols-[auto_1fr] gap-2">
                    <Button type="button" variant="secondary" size="lg" className="h-12" onClick={() => check("")}>
                      <CircleHelp className="size-4" /> 모르겠어요
                    </Button>
                    <Button type="submit" variant="accent" size="lg" className="h-12" disabled={!text.trim()}>
                      확인 <kbd className="ml-1 hidden text-micro opacity-70 sm:inline">Enter</kbd>
                    </Button>
                  </div>
                </form>
              ) : (
                <div className={cn("grid gap-2", !passed(current) ? "grid-cols-[auto_1fr]" : "grid-cols-1")}>
                  {!passed(current) && (
                    <Button
                      variant="ghost"
                      size="lg"
                      className="h-12"
                      onClick={() => {
                        setCurrent({ ...current, overridden: true });
                        nextRef.current?.focus();
                      }}
                    >
                      <Check className="size-4" /> 맞은 걸로 할게요
                    </Button>
                  )}
                  <Button ref={nextRef} variant="accent" size="lg" className="h-12" onClick={next}>
                    {pos + 1 >= total ? "결과 보기" : "다음"} <ArrowRight className="size-4" />
                    <kbd className="ml-1 hidden text-micro opacity-70 sm:inline">Enter</kbd>
                  </Button>
                </div>
              )}
            </footer>
          </>
        )}
      </div>
    </dialog>
  );
}

const passedOf = (a: Answer | undefined) => !!a && passed(a);

/** 문제: 뜻과 품사, 정답 자리가 빈칸인 예문 (예문이 없으면 글자 수) */
function Question({
  item,
  today,
  cloze,
  revealed,
  showPinyin,
}: {
  item: ZhVocabRow;
  today: string;
  cloze: Cloze | null;
  /** 채점 뒤: 빈칸을 채운 완성 문장으로 */
  revealed: boolean;
  showPinyin: boolean;
}) {
  const status = vocabStatus(item, today);
  const n = hanCount(item.hanzi);
  const list = senses(maskAnswer(item.meaning, item.hanzi));
  return (
    <div className="text-center">
      <div className="flex flex-wrap items-center justify-center gap-2 text-micro">
        <span className="font-medium text-subtle">
          {ZH_VOCAB_KIND_LABEL[item.kind]}
          {item.part_of_speech && item.part_of_speech !== ZH_VOCAB_KIND_LABEL[item.kind] && ` · ${item.part_of_speech}`}
        </span>
        <span className={cn("rounded-full px-2 py-0.5 font-semibold", STATUS_META[status].tone)}>{STATUS_META[status].short}</span>
      </div>
      {list.length > 1 ? (
        // 뜻이 여러 개면 번호 칸을 두고 왼쪽 정렬: 둘째 줄도 글머리에 맞춰 떨어진다
        <ol className="mx-auto mt-5 w-fit max-w-md space-y-2.5 text-left">
          {list.map((s, i) => (
            <li
              key={i}
              className="grid grid-cols-[1.25rem_minmax(0,1fr)] items-baseline gap-1.5 text-[1.1875rem] font-semibold leading-snug [text-wrap:pretty] sm:text-[1.3125rem]"
            >
              <span className="text-caption font-bold tabular text-accent">{i + 1}</span>
              <span>
                <Gloss text={s} />
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mx-auto mt-5 max-w-md text-[1.375rem] font-semibold leading-snug text-balance sm:text-[1.5rem]">
          <Gloss text={list[0]} />
        </p>
      )}
      {cloze ? (
        <ClozeExample cloze={cloze} revealed={revealed} showPinyin={showPinyin} />
      ) : n > 0 && (
        <p className="mt-4 inline-flex items-center gap-1.5 text-caption text-subtle" aria-label={`한자 ${n}글자`}>
          {n <= 8 ? (
            <span className="flex gap-1" aria-hidden>
              {Array.from({ length: n }, (_, i) => (
                <span key={i} className="size-5 rounded-[4px] border border-dashed border-border-strong" />
              ))}
            </span>
          ) : null}
          {n}글자
        </p>
      )}
    </div>
  );
}

/** 앞뒤 문장부호와 음절을 나눈다: "“hǎo，" → ["“", "hǎo", "，"] */
const EDGE_PUNCT = /^([^\p{L}\p{M}]*)(.*?)([^\p{L}\p{M}]*)$/u;

/** 이어진 정답 음절을 한 덩이로 */
function runsOf(parts: ClozePart[]) {
  const runs: { answer: boolean; tokens: string[] }[] = [];
  for (const p of parts) {
    const last = runs.at(-1);
    if (last && last.answer === p.answer) last.tokens.push(p.text);
    else runs.push({ answer: p.answer, tokens: [p.text] });
  }
  return runs;
}

/** 한자 빈칸: 글자 수만큼 점선 칸 (8자가 넘으면 긴 칸 하나) */
function HanBlank({ n }: { n: number }) {
  const box = "inline-block h-[1.05em] rounded-[3px] border border-dashed border-accent/70 bg-accent-soft/40";
  return (
    <span className="mx-0.5 inline-flex gap-0.5 align-[-0.15em]" aria-label={`빈칸 ${n}글자`}>
      {n > 8 ? (
        <span className={box} style={{ width: `${Math.min(n, 14) * 0.7}em` }} />
      ) : (
        Array.from({ length: n }, (_, i) => <span key={i} className={cn(box, "w-[1.05em]")} />)
      )}
    </span>
  );
}

/**
 * 예문 빈칸 문제: 정답 단어 자리만 비운 예문과 한국어 해석.
 * 채점하면 같은 자리에서 빈칸이 채워진 완성 문장으로 바뀐다.
 */
function ClozeExample({ cloze, revealed, showPinyin }: { cloze: Cloze; revealed: boolean; showPinyin: boolean }) {
  const filled = "rounded-[4px] bg-accent-soft px-0.5 font-semibold text-accent";
  return (
    <div className="mx-auto mt-6 w-full max-w-md rounded-xl bg-surface-2 px-4 py-3.5 text-left">
      <p className="text-micro font-semibold text-subtle">{revealed ? "완성된 예문" : "예문 · 빈칸에 들어갈 말"}</p>
      <p lang="zh-CN" className="mt-1.5 text-[1.125rem] font-medium leading-relaxed">
        {cloze.hanzi.map((p, i) =>
          !p.answer ? (
            <React.Fragment key={i}>{p.text}</React.Fragment>
          ) : revealed ? (
            <span key={i} className={cn(filled, "animate-fade-in")}>
              {p.text}
            </span>
          ) : (
            <HanBlank key={i} n={hanCount(p.text)} />
          ),
        )}
      </p>
      {cloze.pinyin && (revealed || showPinyin) && (
        <p className="mt-0.5 text-caption text-subtle">
          {runsOf(cloze.pinyin).map((r, i) => {
            const sep = i > 0 ? " " : "";
            if (!r.answer) return sep + r.tokens.join(" ");
            if (revealed)
              return (
                <React.Fragment key={i}>
                  {sep}
                  <span className="font-semibold text-accent">{r.tokens.join(" ")}</span>
                </React.Fragment>
              );
            const lead = EDGE_PUNCT.exec(r.tokens[0])?.[1] ?? "";
            const trail = EDGE_PUNCT.exec(r.tokens[r.tokens.length - 1])?.[3] ?? "";
            return (
              <React.Fragment key={i}>
                {sep}
                {lead}
                <span
                  className="inline-block h-[1em] border-b border-dashed border-accent/70 align-[-0.2em]"
                  style={{ width: `${r.tokens.length * 1.75}em` }}
                  aria-label="빈칸"
                />
                {trail}
              </React.Fragment>
            );
          })}
        </p>
      )}
      <p className="mt-1.5 text-caption text-muted">{cloze.example.ko}</p>
    </div>
  );
}

const VERDICT_META = {
  correct: { label: "정답", icon: Check, tone: "bg-success-soft text-success" },
  tone: { label: "성조가 달라요", icon: CircleHelp, tone: "bg-warning-soft text-warning" },
  wrong: { label: "오답", icon: X, tone: "bg-danger-soft text-danger" },
} as const;

/** 채점 결과: 정답(한자·병음), 내 답, 다음 복습. 문제에 빈칸 예문이 없었을 때만 예문을 여기서 보여 준다 */
function Result({ item, answer, tones, showExample }: { item: ZhVocabRow; answer: Answer; tones: boolean; showExample: boolean }) {
  const { grade, text, overridden } = answer;
  const giveUp = !text;
  const meta = VERDICT_META[grade.verdict];
  const Icon = overridden ? Check : meta.icon;
  const ok = passed(answer);
  const miss = new Set(grade.toneMiss);
  // 공백으로 나눈 병음 조각마다 번호를 매겨 성조가 다른 음절을 칠한다 (채점과 같은 번호)
  const parts: { text: string; chunk: number }[] = [];
  let n = 0;
  for (const text of item.pinyin.split(/(\s+)/)) parts.push({ text, chunk: text.trim() ? n++ : -1 });

  return (
    <div className="mx-auto mt-6 w-full max-w-md animate-fade-up" aria-live="polite">
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-caption font-semibold",
            overridden ? VERDICT_META.correct.tone : meta.tone,
          )}
        >
          <Icon className="size-3.5" strokeWidth={2.5} />
          {overridden ? "맞은 걸로 했어요" : giveUp ? "정답은" : meta.label}
        </span>
        {!giveUp && grade.verdict !== "correct" && (
          <span className={cn("text-caption text-muted", grade.verdict === "wrong" && !overridden && "line-through decoration-danger/60")}>
            {text}
          </span>
        )}
      </div>

      <div className="mt-5 text-center" lang="zh-CN">
        <p className={cn("font-medium tracking-wide", item.hanzi.length > 8 ? "text-[1.5rem] leading-snug" : "text-[2.5rem] leading-tight")}>
          {item.hanzi}
        </p>
        <p className="mt-1.5 text-body text-muted">
          {parts.map((p, i) =>
            p.chunk < 0 ? (
              p.text
            ) : (
              <span key={i} className={cn(miss.has(p.chunk) && "rounded-sm bg-warning-soft px-0.5 font-semibold text-warning")}>
                {p.text}
              </span>
            ),
          )}
        </p>
        {tones && <p className="mt-0.5 text-micro tabular text-subtle">{numberedPinyin(item.pinyin)}</p>}
      </div>

      {showExample && item.examples[0] && (
        <div className="mt-5 rounded-lg bg-surface-2 px-4 py-3 text-left">
          <p lang="zh-CN" className="text-body font-medium">{item.examples[0].hanzi}</p>
          <p className="mt-0.5 text-micro text-subtle">{item.examples[0].pinyin}</p>
          <p className="mt-1 text-caption text-muted">{item.examples[0].ko}</p>
        </div>
      )}

      <p className="mt-4 flex items-center justify-center gap-2 text-micro text-subtle">
        {ok ? (
          <>
            <StageDots stage={Math.min(item.stage + 1, 7)} /> {nextKnowLabel(item.stage)} 다시 나와요
          </>
        ) : (
          "외우는 중으로 옮겨서 다시 나와요"
        )}
      </p>
    </div>
  );
}

function Finished({
  questions,
  answers,
  onClose,
  onRetry,
}: {
  questions: ZhVocabRow[];
  answers: Map<string, Answer>;
  onClose: () => void;
  onRetry: () => void;
}) {
  const missed = questions.filter((q) => answers.has(q.id) && !passedOf(answers.get(q.id)));
  const right = questions.length - missed.length;
  const toneOnly = missed.filter((q) => answers.get(q.id)?.grade.verdict === "tone").length;
  const rate = questions.length ? Math.round((right / questions.length) * 100) : 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 py-8 animate-fade-up">
      <div className="text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-accent-soft text-accent">
          <Trophy className="size-6" />
        </span>
        <p className="mt-4 text-title font-semibold tracking-tight">
          {questions.length}문제 중 <span className="tabular text-accent">{right}</span>개 정답
        </p>
        <p className="mt-1 text-body text-muted">
          정답률 {rate}%{toneOnly > 0 && ` · 성조만 틀린 문제 ${toneOnly}개`}
        </p>
        <p className="mx-auto mt-2 max-w-xs text-caption text-subtle">
          맞은 단어는 다음 복습 날짜로, 틀린 단어는 외우는 중으로 옮겼어요.
        </p>
      </div>

      {missed.length > 0 && (
        <div className="mx-auto mt-6 w-full max-w-md">
          <p className="mb-2 text-micro font-semibold uppercase tracking-wide text-subtle">틀린 문제 {missed.length}</p>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {missed.map((q) => {
              const a = answers.get(q.id)!;
              return (
                <li key={q.id} className="flex items-baseline gap-3 px-3.5 py-2.5">
                  <span lang="zh-CN" className="shrink-0 text-body font-medium">{q.hanzi}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-caption text-muted">{q.pinyin}</span>
                    <span className="block truncate text-micro text-subtle">{q.meaning}</span>
                  </span>
                  <span className={cn("shrink-0 text-micro", a.grade.verdict === "tone" ? "text-warning" : "text-danger")}>
                    {a.text ? (a.grade.verdict === "tone" ? "성조" : a.text) : "모름"}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="mx-auto mt-6 flex w-full max-w-md flex-col gap-2 sm:flex-row">
        {missed.length > 0 && (
          <Button variant="accent" className="flex-1" onClick={onRetry}>
            <RotateCcw className="size-4" /> 틀린 문제 다시 풀기 · {missed.length}
          </Button>
        )}
        <Button variant={missed.length ? "secondary" : "accent"} className="flex-1" onClick={onClose}>
          단어장으로
        </Button>
      </div>
    </div>
  );
}

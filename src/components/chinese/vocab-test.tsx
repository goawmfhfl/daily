"use client";

import * as React from "react";
import { ArrowRight, Check, CircleHelp, Lightbulb, RotateCcw, Trophy, X, type LucideIcon } from "lucide-react";
import type { ZhExample, ZhVocabRow } from "@/lib/types";
import { ZH_VOCAB_KIND_LABEL } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { useReviewZhVocab } from "@/lib/query/hooks";
import { useKeyboardViewport } from "@/lib/use-keyboard-viewport";
import { nextKnowLabel, STATUS_META, vocabStatus, wrongCount, wrongOrdinal } from "@/lib/zh-review";
import { gradeAnswer, hanCount, listClozes, maskAnswer, numberedPinyin, rotate, type Cloze, type ClozePart, type Grade } from "@/lib/zh-answer";
import { Button } from "@/components/ui/button";
import { useModKeyLabel } from "@/components/layout/space-nav";
import { useToast } from "@/components/ui/toast";
import { StageDots } from "./stage-dots";

interface Answer {
  text: string;
  grade: Grade;
  /** 동의어·다른 표기라 내가 맞은 걸로 바꿨는지 */
  overridden: boolean;
}

const passed = (a: Answer) => a.overridden || a.grade.verdict === "correct";


/** 화면에 보여 줄 결과: 정답 · 성조만 틀림 · 오답 · 모르겠어요 */
type Outcome = "correct" | "tone" | "wrong" | "giveup";
function outcomeOf(a: Answer): Outcome {
  if (passed(a)) return "correct";
  if (!a.text) return "giveup";
  return a.grade.verdict === "tone" ? "tone" : "wrong";
}

const OUTCOME_UI: Record<
  Outcome,
  { title: string; icon: LucideIcon; panel: string; text: string; solid: string; seg: string; glow: string }
> = {
  correct: {
    title: "정답이에요!",
    icon: Check,
    panel: "border-success bg-success-soft",
    text: "text-success",
    solid: "bg-success text-background hover:opacity-90",
    seg: "bg-success",
    glow: "var(--success)",
  },
  tone: {
    title: "아깝다, 성조가 달라요",
    icon: CircleHelp,
    panel: "border-warning bg-warning-soft",
    text: "text-warning",
    solid: "bg-warning text-background hover:opacity-90",
    seg: "bg-warning",
    glow: "var(--warning)",
  },
  wrong: {
    title: "틀렸어요",
    icon: X,
    panel: "border-danger bg-danger-soft",
    text: "text-danger",
    solid: "bg-danger text-background hover:opacity-90",
    seg: "bg-danger",
    glow: "var(--danger)",
  },
  giveup: {
    title: "정답을 확인해 보세요",
    icon: Lightbulb,
    panel: "border-border-strong bg-surface-2",
    text: "text-foreground",
    solid: "bg-primary text-primary-foreground hover:opacity-90",
    seg: "bg-danger/60",
    glow: "var(--fg-subtle)",
  },
};

/** 정답일 때 아이콘 둘레로 튀는 작은 점들 */
function Burst() {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0">
      {Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2;
        const r = i % 2 ? 26 : 34;
        return (
          <span
            key={i}
            className={cn(
              "absolute left-1/2 top-1/2 -ml-[3px] -mt-[3px] size-1.5 rounded-full opacity-0 motion-safe:animate-burst",
              i % 3 === 0 ? "bg-accent" : "bg-success",
            )}
            style={{ "--dx": `${Math.cos(a) * r}px`, "--dy": `${Math.sin(a) * r}px`, animationDelay: "120ms" } as React.CSSProperties}
          />
        );
      })}
    </span>
  );
}

/** 채점 직후 아래 막대: 결과를 색·아이콘·말로 크게 보여 주고 다음으로 */
function Verdict({
  item,
  answer,
  wasWrong,
  practice,
  onOverride,
  nextButton,
}: {
  item: ZhVocabRow;
  answer: Answer;
  /** 틀린 단어 묶음에서 나온 문제 */
  wasWrong: boolean;
  /** 틀린 문제 연습하기: 상태가 바뀌지 않는다 */
  practice: boolean;
  onOverride: () => void;
  nextButton: React.ReactNode;
}) {
  const outcome = outcomeOf(answer);
  const ui = OUTCOME_UI[outcome];
  const Icon = ui.icon;
  const sub = practice
    ? outcome === "correct"
      ? "연습이라 상태는 그대로예요 · 시험 시작에서 맞히면 외움으로 넘어가요"
      : answer.text
        ? `내 답 ${answer.text} · 연습이라 틀린 횟수는 늘지 않아요`
        : "연습이라 틀린 횟수는 늘지 않아요"
    : outcome === "correct"
      ? `${answer.overridden ? "맞은 걸로 했어요 · " : ""}${wasWrong ? "틀린 단어에서 빼서 " : ""}${nextKnowLabel(item.stage)} 다시 나와요`
      : outcome === "giveup"
        ? wasWrong
          ? "틀린 단어에 그대로 남아요"
          : "틀린 단어로 옮겨요"
        : outcome === "tone"
          ? `칠한 음절의 성조를 확인하세요 · 내 답 ${answer.text}`
          : `내 답 ${answer.text} · ${wasWrong ? "틀린 단어에 남아요" : "틀린 단어로 옮겨요"}`;
  return (
    <div className={cn("border-t-2 px-4 py-4 safe-bottom transition-colors sm:px-5 motion-safe:animate-rise", ui.panel)}>
      <div
        key={outcome}
        role="status"
        className={cn("mb-3 flex items-center gap-3", (outcome === "wrong" || outcome === "tone") && "motion-safe:animate-shake")}
      >
        <span className="relative flex size-11 shrink-0 items-center justify-center">
          {outcome === "correct" && <Burst />}
          <span className={cn("relative flex size-11 items-center justify-center rounded-full motion-safe:animate-pop-in", ui.solid)}>
            <Icon className="size-6" strokeWidth={3} />
          </span>
        </span>
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={cn("text-[1.1875rem] font-bold leading-tight", ui.text)}>{ui.title}</span>
            {outcome !== "correct" && !practice && (
              // 이번 결과가 저장되면 몇 번째로 틀린 건지
              <span className="rounded-full bg-danger px-2 py-0.5 text-micro font-bold text-background tabular">
                {wrongOrdinal(wrongCount(item) + 1)}
              </span>
            )}
          </p>
          <p className="mt-0.5 line-clamp-3 break-words text-caption text-foreground/75">{sub}</p>
        </div>
      </div>
      <div className={cn("grid gap-2", outcome !== "correct" ? "grid-cols-[auto_1fr]" : "grid-cols-1")}>
        {outcome !== "correct" && (
          <Button variant="ghost" size="lg" className="h-12" onClick={onOverride}>
            <Check className="size-4" /> 맞은 걸로 할게요
          </Button>
        )}
        {nextButton}
      </div>
    </div>
  );
}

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
 * 맞으면 다음 복습 단계로, 틀리면 '틀린 단어'로 간다. 결과는 다음 문제로 넘어갈 때 저장한다
 * (그 전까지는 "맞은 걸로 할게요"로 바꿀 수 있다).
 * 끝나고 "틀린 문제 연습하기"는 연습이다. 방금 본 답을 옮겨 적고 외움으로 넘어가지 않게 결과를 저장하지 않는다.
 */
export function VocabTest({
  queue,
  items,
  today,
  tones,
  showPinyin,
  retry,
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
  /** 틀린 문제 연습하기가 몇 번째인지. 0이면 시험 시작으로 연 진짜 시험 */
  retry: number;
  onClose: () => void;
  /** 틀린 문제만 다시 */
  onRetry: (ids: string[]) => void;
}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const nextRef = React.useRef<HTMLButtonElement>(null);
  const toast = useToast();
  const review = useReviewZhVocab();
  const mod = useModKeyLabel();
  /** 화면 키패드가 올라와 있으면 그 위로 보이는 영역 */
  const keyboard = useKeyboardViewport();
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
  const practice = retry > 0;
  /** 지금 문제의 예문. 문제가 뜰 때 정해 두고, 푸는 동안 예문이 더 들어와도 바꾸지 않는다 */
  const [shown, setShown] = React.useState(() => pickExample(item, item?.examples ?? [], retry));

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
    (v: ZhVocabRow, a: Answer) => {
      if (practice) return;
      review.mutate(
        // 맞히면 다음 복습 단계로, 틀리면 '틀린 단어'로 옮기고 틀린 횟수를 하나 올린다
        { id: v.id, action: passed(a) ? "know" : "miss" },
        { onError: (e) => toast.push({ tone: "error", title: "결과를 저장하지 못했습니다", description: e.message }) },
      );
    },
    [review, toast, practice],
  );

  function check(answer: string) {
    if (!item || current) return;
    const a: Answer = { text: answer.trim(), grade: gradeAnswer(answer, item, { tones }), overridden: false };
    setCurrent(a);
  }

  function next() {
    if (!item || !current) return;
    commit(item, current);
    setAnswers((m) => new Map(m).set(item.id, current));
    setCurrent(null);
    setText("");
    setPos(pos + 1);
    // 시험을 시작할 때 만들기 시작한 예문이 그사이 들어왔으면 그것까지 넣고 고른다
    const upcoming = questions[pos + 1];
    setShown(pickExample(upcoming, items.find((v) => v.id === upcoming?.id)?.examples ?? upcoming?.examples ?? [], retry));
  }

  function close() {
    // 채점만 하고 닫아도 그 문제 결과는 저장한다
    if (item && current) commit(item, current);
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
      // 키패드가 올라오면 창을 보이는 영역에 맞춰 문제와 입력칸이 함께 보이게 한다
      style={
        keyboard
          ? { top: keyboard.top, bottom: "auto", height: `min(44rem, ${keyboard.height}px)`, marginBlock: 0 }
          : undefined
      }
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-background p-0 text-foreground backdrop:bg-black/50 open:animate-fade-in sm:m-auto sm:h-[min(44rem,92dvh)] sm:w-[min(40rem,94vw)] sm:rounded-2xl sm:border sm:border-border sm:shadow-lg"
    >
      <div className="relative flex h-full flex-col overflow-hidden">
        {current && item && (
          // 채점하는 순간 화면 아래에서 결과 색이 한 번 번진다
          <div
            key={`${pos}:${outcomeOf(current)}`}
            aria-hidden
            className="pointer-events-none absolute inset-0 z-10 opacity-0 motion-safe:animate-flash"
            style={{
              background: `radial-gradient(130% 75% at 50% 100%, color-mix(in oklab, ${OUTCOME_UI[outcomeOf(current)].glow} 30%, transparent), transparent 70%)`,
            }}
          />
        )}
        <header className={cn("flex items-center gap-3 border-b border-border px-4 sm:px-5", keyboard ? "py-1.5" : "py-3")}>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-caption font-semibold">
              {practice ? "틀린 문제 연습" : "단어 시험"}
              <span className="rounded-full bg-surface-2 px-2 py-0.5 text-micro font-medium text-muted">
                {tones ? "병음 + 성조" : "병음 · 한자"}
              </span>
            </p>
            <div className="mt-1.5 flex items-center gap-2">
              {total <= 60 ? (
                // 문제마다 한 칸: 맞으면 초록, 성조만 틀리면 노랑, 틀리면 빨강
                <div className="flex h-1.5 flex-1 gap-[2px]" aria-hidden>
                  {questions.map((q, i) => {
                    const a = i === pos ? current : answers.get(q.id);
                    return (
                      <span
                        key={q.id}
                        className={cn(
                          "h-full min-w-0 flex-1 rounded-full transition-colors duration-300",
                          a ? OUTCOME_UI[outcomeOf(a)].seg : i === pos ? "bg-foreground/35" : "bg-surface-3",
                        )}
                      />
                    );
                  })}
                </div>
              ) : (
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-surface-3">
                  <div
                    className="h-full rounded-full bg-accent transition-[width] duration-300"
                    style={{ width: `${total ? (answered / total) * 100 : 0}%` }}
                  />
                </div>
              )}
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
            practice={practice}
            onClose={close}
            onRetry={() => onRetry(questions.filter((q) => !passedOf(answers.get(q.id))).map((q) => q.id))}
          />
        ) : (
          <>
            <div
              key={item.id}
              className={cn("flex min-h-0 flex-1 flex-col overflow-y-auto px-6 animate-fade-in", keyboard ? "py-3" : "py-8")}
            >
              <Question item={item} today={today} cloze={shown.cloze} revealed={!!current} showPinyin={showPinyin} />
              {current && <Result item={item} answer={current} tones={tones} practice={practice} example={shown.cloze ? null : shown.example} />}
            </div>

            {current ? (
              <Verdict
                key={pos}
                item={item}
                answer={current}
                wasWrong={vocabStatus(item, today) === "wrong"}
                practice={practice}
                onOverride={() => {
                  setCurrent({ ...current, overridden: true });
                  nextRef.current?.focus();
                }}
                nextButton={
                  // Enter 로 바로 넘기려고 자동으로 포커스를 주는 버튼이라, 포커스 테두리는 그리지 않는다
                  <Button
                    ref={nextRef}
                    size="lg"
                    className={cn("h-12 font-semibold focus-visible:outline-none", OUTCOME_UI[outcomeOf(current)].solid)}
                    onClick={next}
                  >
                    {pos + 1 >= total ? "결과 보기" : "다음"} <ArrowRight className="size-4" />
                    <kbd className="ml-1 hidden text-micro opacity-70 sm:inline">Enter</kbd>
                  </Button>
                }
              />
            ) : (
            <footer className={cn("border-t border-border px-4 sm:px-5", keyboard ? "py-2.5" : "py-4 safe-bottom")}>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (text.trim()) check(text);
                  }}
                  onKeyDown={(e) => {
                    // ⌘ + Enter (Windows · Linux 는 Ctrl + Enter): 모르겠어요. 적던 글자는 버리고 넘어간다
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
                      e.preventDefault();
                      check("");
                    }
                  }}
                  className={keyboard ? "space-y-2" : "space-y-3"}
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
                      {mod && <kbd className="ml-1 hidden text-micro opacity-70 sm:inline">{mod}Enter</kbd>}
                    </Button>
                    <Button type="submit" variant="accent" size="lg" className="h-12" disabled={!text.trim()}>
                      확인 <kbd className="ml-1 hidden text-micro opacity-70 sm:inline">Enter</kbd>
                    </Button>
                  </div>
                </form>
            </footer>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}

/**
 * 문제에 보여 줄 예문: 볼 때마다 다음 예문으로 돌아간다. 시험에서 답할 때마다 review_count 가 늘어
 * 기기가 달라도 이어진다. 연습은 늘지 않으므로 두 번째부터 그 회차만큼 더 넘긴다.
 * 빈칸을 만들 수 있는 예문이 없으면 채점 뒤에 보여 줄 예문만 고른다.
 */
function pickExample(
  item: ZhVocabRow | undefined,
  examples: ZhExample[],
  retry: number,
): { cloze: Cloze | null; example: ZhExample | null } {
  if (!item) return { cloze: null, example: null };
  const turn = item.review_count + Math.max(0, retry - 1);
  const cloze = rotate(listClozes(item.hanzi, examples), turn);
  return { cloze, example: cloze?.example ?? rotate(examples, turn) };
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
        <span className={cn("rounded-full px-2 py-0.5 font-semibold tabular", STATUS_META[status].tone)}>
          {STATUS_META[status].short}
          {/* 틀린 단어는 칩 하나에 횟수까지 */}
          {status === "wrong" && wrongCount(item) > 0 && ` · ${wrongCount(item)}회`}
        </span>
        {status !== "wrong" && wrongCount(item) > 0 && (
          <span
            className="inline-flex items-center gap-0.5 rounded-full bg-danger-soft px-2 py-0.5 font-semibold text-danger tabular"
            title="지금까지 시험에서 틀린 횟수"
          >
            <X className="size-3" strokeWidth={3} />
            틀림 {wrongCount(item)}회
          </span>
        )}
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

/** 채점 결과(본문): 정답 한자와 병음. 맞았는지는 아래 막대가 크게 알려 준다. 빈칸 예문이 없던 문제만 예문을 여기서 보여 준다 */
function Result({
  item,
  answer,
  tones,
  practice,
  example,
}: {
  item: ZhVocabRow;
  answer: Answer;
  tones: boolean;
  practice: boolean;
  example: ZhExample | null;
}) {
  const outcome = outcomeOf(answer);
  const miss = new Set(answer.grade.toneMiss);
  // 공백으로 나눈 병음 조각마다 번호를 매겨 성조가 다른 음절을 칠한다 (채점과 같은 번호)
  const parts: { text: string; chunk: number }[] = [];
  let n = 0;
  for (const text of item.pinyin.split(/(\s+)/)) parts.push({ text, chunk: text.trim() ? n++ : -1 });

  return (
    <div className="mx-auto mt-6 w-full max-w-md animate-fade-up">
      <div className="text-center" lang="zh-CN">
        <p lang="ko" className={cn("text-micro font-semibold", OUTCOME_UI[outcome].text)}>
          정답
        </p>
        <p
          key={outcome}
          className={cn(
            "mt-1 inline-block font-medium tracking-wide",
            item.hanzi.length > 8 ? "text-[1.5rem] leading-snug" : "text-[2.5rem] leading-tight",
            outcome === "correct" ? "text-success motion-safe:animate-pop-in" : "text-foreground",
          )}
        >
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

      {example && (
        <div className="mt-5 rounded-lg bg-surface-2 px-4 py-3 text-left">
          <p lang="zh-CN" className="text-body font-medium">{example.hanzi}</p>
          <p className="mt-0.5 text-micro text-subtle">{example.pinyin}</p>
          <p className="mt-1 text-caption text-muted">{example.ko}</p>
        </div>
      )}

      {!practice && (
        <p className="mt-4 flex items-center justify-center gap-2 text-micro text-subtle">
          <StageDots stage={outcome === "correct" ? Math.min(item.stage + 1, 7) : 0} />
        </p>
      )}
    </div>
  );
}

function Finished({
  questions,
  answers,
  practice,
  onClose,
  onRetry,
}: {
  questions: ZhVocabRow[];
  answers: Map<string, Answer>;
  practice: boolean;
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
          {practice
            ? "연습이라 상태는 그대로예요. 충분히 외운 뒤 ‘시험 시작’에서 맞히면 외움으로 넘어가요."
            : "맞은 단어는 다음 복습 날짜로 넘기고, 틀린 단어는 ‘틀린 단어’에 따로 모았어요."}
        </p>
      </div>

      {missed.length > 0 && (
        <div className="mx-auto mt-6 w-full max-w-md">
          <p className="mb-2 text-micro font-semibold uppercase tracking-wide text-subtle">틀린 문제 {missed.length}</p>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {missed.map((q) => {
              const a = answers.get(q.id)!;
              return (
                <li key={q.id} className="flex items-start gap-3 px-3.5 py-3">
                  <div className="min-w-0 flex-1 space-y-0.5 break-words">
                    {/* 짧은 단어는 병음이 옆에, 긴 문장은 병음이 다음 줄로 넘어간다 */}
                    <p className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                      <span lang="zh-CN" className="min-w-0 text-body font-medium">{q.hanzi}</span>
                      <span className="min-w-0 text-caption text-muted">{q.pinyin}</span>
                    </p>
                    <p className="line-clamp-2 text-micro text-subtle">{q.meaning}</p>
                    <p className={cn("text-caption", a.grade.verdict === "tone" ? "text-warning" : "text-danger")}>
                      {a.text ? `${a.grade.verdict === "tone" ? "성조가 달라요 · " : ""}내 답 ${a.text}` : "모르겠어요"}
                    </p>
                  </div>
                  {!practice && (
                    <span className="mt-0.5 shrink-0 whitespace-nowrap rounded-full bg-danger-soft px-1.5 py-0.5 text-[0.625rem] font-semibold text-danger tabular">
                      {wrongOrdinal(wrongCount(q) + 1)}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="mx-auto mt-6 flex w-full max-w-md flex-col gap-2 sm:flex-row">
        {missed.length > 0 && (
          <Button variant="accent" className="flex-1" onClick={onRetry}>
            <RotateCcw className="size-4" /> 틀린 문제 연습하기 · {missed.length}
          </Button>
        )}
        <Button variant={missed.length ? "secondary" : "accent"} className="flex-1" onClick={onClose}>
          단어장으로
        </Button>
      </div>
    </div>
  );
}

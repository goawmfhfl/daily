"use client";

import * as React from "react";
import { AlertTriangle, Check, ChevronDown, Play, RefreshCw, RotateCcw, Trash2, X } from "lucide-react";
import { ZH_VOCAB_KIND_LABEL } from "@/lib/constants";
import type { ZhVocabRow } from "@/lib/types";
import { cn, relativeDayLabel, todayKey } from "@/lib/utils";
import { useDeleteZhVocab, useRegenerateZhVocab, useRegeneratingIds, useReviewZhVocab } from "@/lib/query/hooks";
import { nonKoreanFields } from "@/lib/zh-lang";
import { Spinner } from "@/components/ui/spinner";
import { dueLabel, isStudyToday, nextKnowLabel, STATUS_META, vocabStatus, wrongCount, type ReviewAction } from "@/lib/zh-review";
import { StageDots } from "./stage-dots";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { ZhSentence } from "./zh-sentence";
import { CardHideToggle, SelfCover, useCardHide } from "./zh-study";

const KIND_TONE = { word: "accent", idiom: "warning", sentence: "neutral" } as const;

/** 단어장 카드: 앞면은 한자·병음·뜻, 펼치면 해석과 예문 */
export const VocabCard = React.forwardRef<
  HTMLElement,
  {
    item: ZhVocabRow;
    showPinyin: boolean;
    hide?: boolean;
    today: string;
    highlight?: boolean;
    /** 여러 개 골라 외우기 시작할 때: 고름 칸 */
    pick?: { on: boolean; onToggle: () => void };
  }
>(function VocabCard({ item, showPinyin, hide: globalHide = false, today, highlight, pick }, ref) {
  const toast = useToast();
  // 위쪽 전체 가리기를 따르되, 카드에서 이 카드만 따로 가리거나 보일 수 있다
  const [hide, toggleHide] = useCardHide(globalHide);
  const del = useDeleteZhVocab();
  const review = useReviewZhVocab();
  const regen = useRegenerateZhVocab();
  const regenerating = useRegeneratingIds().has(item.id);
  // 번역에서 옮겨 온 문장은 번역 카드가 원본이라 다시 만들지 않는다
  const canRegen = !item.source_translation_id;
  const notKorean = canRegen && nonKoreanFields(item).length > 0;
  const status = vocabStatus(item, today);
  const meta = STATUS_META[status];
  const wrong = wrongCount(item);

  function mark(action: ReviewAction, done?: string) {
    review.mutate(
      { id: item.id, action },
      {
        onSuccess: () => done && toast.push({ tone: "success", title: done }),
        onError: (e) => toast.push({ tone: "error", title: "저장하지 못했습니다", description: e.message }),
      },
    );
  }
  function regenerate() {
    regen.mutate(item.id, {
      onSuccess: () => toast.push({ tone: "success", title: "카드를 다시 만들었어요", description: item.hanzi }),
      onError: (e) => toast.push({ tone: "error", title: "다시 만들지 못했어요", description: e.message }),
    });
  }

  const [open, setOpen] = React.useState(!!highlight);
  const [confirm, setConfirm] = React.useState(false);

  // 새로 추가했거나 중복으로 찾아간 카드는 펼쳐서 보여 준다
  React.useEffect(() => {
    if (highlight) setOpen(true);
  }, [highlight]);

  const isSentence = item.kind === "sentence";
  const hasDetail = !!item.explanation || item.examples.length > 0;

  return (
    <article
      ref={ref}
      className={cn(
        "surface-card overflow-hidden transition-[border-color,box-shadow]",
        highlight && "border-accent/40 shadow-md",
        pick?.on && "border-accent/60 bg-accent-soft/20",
        notKorean && "border-warning/40",
      )}
      aria-busy={regenerating || undefined}
    >
      <div className="px-5 pt-4">
        {/* 좁은 화면에서 표시가 많으면 글자를 쪼개지 않고 다음 줄로 넘긴다 (오른쪽 버튼은 첫 줄에) */}
        <div className="flex items-start gap-2">
          {pick && (
            <button
              type="button"
              role="checkbox"
              aria-checked={pick.on}
              aria-label={`${item.hanzi} 고르기`}
              onClick={pick.onToggle}
              className="-ml-1 flex size-7 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-surface-2"
            >
              <span
                className={cn(
                  "flex size-[18px] items-center justify-center rounded-[5px] border transition-colors",
                  pick.on ? "border-accent bg-accent text-accent-foreground" : "border-border-strong bg-surface",
                )}
              >
                {pick.on && <Check className="size-3" strokeWidth={3} />}
              </span>
            </button>
          )}
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 whitespace-nowrap pt-1">
            <Badge tone={KIND_TONE[item.kind]}>{ZH_VOCAB_KIND_LABEL[item.kind]}</Badge>
            <span className={cn("rounded-full px-2 py-0.5 text-micro font-semibold tabular", meta.tone)}>
              {meta.short}
              {/* 틀린 단어는 칩 하나에 횟수까지 */}
              {status === "wrong" && wrong > 0 && ` · ${wrong}회`}
            </span>
            {status !== "wrong" && wrong > 0 && (
              // 단어 시험에서 틀린 횟수. 맞혀도 줄지 않는다
              <span
                className="inline-flex items-center gap-0.5 rounded-full bg-danger-soft px-2 py-0.5 text-micro font-semibold text-danger tabular"
                title={`시험에서 ${wrong}번 틀림${item.last_wrong_at ? ` · 마지막 ${relativeDayLabel(todayKey(new Date(item.last_wrong_at)), todayKey())}` : ""}`}
              >
                <X className="size-3" strokeWidth={3} />
                틀림 {wrong}회
              </span>
            )}
            {item.part_of_speech && <span className="text-micro text-subtle">{item.part_of_speech}</span>}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="whitespace-nowrap text-micro text-subtle">
              {relativeDayLabel(todayKey(new Date(item.created_at)), todayKey())}
            </span>
            <CardHideToggle hide={hide} onToggle={toggleHide} />
            {canRegen && (
              <button
                type="button"
                onClick={regenerate}
                disabled={regenerating}
                aria-label="카드 다시 만들기"
                title="뜻·해석·예문을 AI로 다시 만들기"
                className="rounded-md p-1.5 text-subtle transition-colors hover:bg-surface-2 hover:text-foreground disabled:opacity-60"
              >
                {regenerating ? <Spinner className="size-3.5" /> : <RefreshCw className="size-3.5" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => setConfirm(true)}
              aria-label="삭제"
              className="-mr-1.5 rounded-md p-1.5 text-subtle transition-colors hover:bg-surface-2 hover:text-danger"
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        </div>

        {/* 뜻·해석이 한국어로 만들어지지 않은 카드 */}
        {notKorean && (
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-warning-soft px-3 py-2 text-caption">
            <AlertTriangle className="size-4 shrink-0 text-warning" />
            <span className="min-w-0 flex-1 text-foreground/90">뜻이나 해석이 한국어로 만들어지지 않았어요.</span>
            <Button size="sm" variant="secondary" onClick={regenerate} loading={regenerating}>
              <RefreshCw className="size-3.5" /> 다시 만들기
            </Button>
          </div>
        )}

        {/* 앞면: 가리기 중엔 뜻을 먼저 크게, 중국어는 덮어 둔다 */}
        <div className={cn("mt-3 flex transition-opacity", hide ? "flex-col-reverse" : "flex-col", regenerating && "opacity-50")}>
          <SelfCover key={String(hide)} hide={hide} label="떠올려 본 뒤 눌러서 확인">
            {isSentence && item.segments.length > 0 ? (
              <ZhSentence segments={item.segments} showPinyin={showPinyin} context={item.hanzi} />
            ) : (
              <div lang="zh-CN">
                <p className={cn("font-medium tracking-wide", isSentence ? "text-[1.4rem]" : "text-[2rem] leading-tight")}>
                  {item.hanzi}
                </p>
                <p className={cn("mt-1 text-caption text-subtle", !showPinyin && "invisible")}>{item.pinyin}</p>
              </div>
            )}
          </SelfCover>
          <p
            className={cn(
              "whitespace-pre-line",
              hide ? "mb-3 text-[1.0625rem] font-medium leading-relaxed text-foreground" : "mt-3 text-body text-foreground/90",
            )}
          >
            {item.meaning}
          </p>
        </div>
      </div>

      {/* 암기 체크: 시험 없이 스스로. 외우면 내일 → 3일 → 1주 → 2주 → 1달 → 3달 뒤 다시 나온다 */}
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border px-5 py-2.5">
        <StageDots stage={item.stage} />
        <span className="text-micro text-subtle">
          {status === "scheduled"
            ? dueLabel(item.due_on, today)
            : status === "mastered"
              ? "더 이상 복습하지 않아요"
              : status === "wrong"
                ? "시험에서 맞히면 복습으로 넘어가요"
                : status === "learning"
                  ? "오늘 다시 외워 보세요"
                  : status === "due"
                    ? "복습할 때가 됐어요"
                    : "외우기 시작하면 시험에 나와요"}
        </span>
        <div className="ml-auto flex items-center gap-1">
          {status === "new" ? (
            // 외우지 않은 단어는 외우는 중으로만 옮긴다. 옮겨야 시험에 나온다
            <Button
              variant="soft"
              size="sm"
              onClick={() => mark("again", "외우는 중으로 옮겼어요 · 이제 시험에 나와요")}
              title="외우는 중으로 옮겨 시험에 나오게"
            >
              <Play className="size-3.5" /> 외우기 시작
            </Button>
          ) : isStudyToday(status) ? (
            <>
              {/* 틀린 단어는 '아직'으로 외우는 중에 섞지 않는다 */}
              {status !== "wrong" && (
                <Button variant="ghost" size="sm" onClick={() => mark("again")} title="외우는 중으로">
                  <RotateCcw className="size-3.5" /> 아직
                </Button>
              )}
              <Button
                variant="soft"
                size="sm"
                onClick={() => mark("know", `외웠어요 · ${nextKnowLabel(item.stage)} 다시 나와요`)}
                title={`${nextKnowLabel(item.stage)} 다시 복습`}
              >
                <Check className="size-3.5" /> 외웠어요
              </Button>
            </>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => mark("again", "외우는 중으로 옮겼어요")}>
              <RotateCcw className="size-3.5" /> 다시 외우기
            </Button>
          )}
        </div>
      </div>

      {hasDetail && (
        <>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="flex w-full items-center gap-1.5 border-t border-border px-5 py-2.5 text-caption font-medium text-muted transition-colors hover:bg-surface-2/60 hover:text-foreground"
          >
            {isSentence ? "표현 포인트 · 다르게 말하기" : "해석 · 예문"}
            <ChevronDown className={cn("ml-auto size-4 transition-transform", open && "rotate-180")} />
          </button>
          {open && (
            <div className="space-y-4 border-t border-border bg-surface-2/40 px-5 py-4 animate-fade-in">
              {item.explanation && (
                <SelfCover key={String(hide)} hide={hide} label="해석 보기">
                  <p data-zh-context className="border-l-2 border-accent/50 pl-3 text-caption leading-relaxed text-muted">
                    {item.explanation}
                  </p>
                </SelfCover>
              )}
              {item.examples.length > 0 && (
                <ol className="space-y-3">
                  {item.examples.map((ex, i) => (
                    <li key={i} className="flex gap-3">
                      <span className="mt-1 flex size-5 shrink-0 items-center justify-center rounded-full bg-surface text-micro font-semibold text-subtle tabular">
                        {i + 1}
                      </span>
                      <div className={cn("flex min-w-0 flex-1", hide ? "flex-col-reverse" : "flex-col")}>
                        <SelfCover key={String(hide)} hide={hide} label="눌러서 확인">
                          <p data-zh-context lang="zh-CN" className="text-[1.0625rem] font-medium leading-snug">{ex.hanzi}</p>
                          <p className={cn("mt-0.5 text-micro text-subtle", !showPinyin && "hidden")}>{ex.pinyin}</p>
                        </SelfCover>
                        <p className={cn("text-caption", hide ? "mb-1.5 text-foreground/90" : "mt-0.5 text-muted")}>
                          {ex.ko}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </>
      )}

      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="단어장에서 삭제할까요?"
        description={`"${item.hanzi}" 카드와 예문이 삭제됩니다.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>취소</Button>
            <Button
              variant="danger"
              loading={del.isPending}
              onClick={() =>
                del.mutate(item.id, {
                  onSuccess: () => setConfirm(false),
                  onError: (e) => toast.push({ tone: "error", title: "삭제 실패", description: e.message }),
                })
              }
            >
              삭제
            </Button>
          </>
        }
      />
    </article>
  );
});

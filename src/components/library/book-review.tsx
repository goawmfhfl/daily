"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Check, CircleAlert, Lightbulb, RotateCw, Sparkles } from "lucide-react";
import { BOOK_LIMITS, canSummarize, insightStale } from "@/lib/library";
import { cn, formatDateTimeKo } from "@/lib/utils";
import { useBookInsightPending, useGenerateBookInsight, useUpdateBook } from "@/lib/query/hooks";
import type { BookNoteRow, BookRow } from "@/lib/types";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";

/** 독후감 탭: 내가 쓰는 독후감 + 버튼으로 만드는 AI 인사이트 정리 */
export function BookReview({ book, notes, aiAvailable }: { book: BookRow; notes: BookNoteRow[]; aiAvailable: boolean }) {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:items-start">
      <ReviewEditor book={book} />
      <InsightPanel book={book} notes={notes} aiAvailable={aiAvailable} />
    </div>
  );
}

/* ───────────────────────── 독후감 (자동 저장) ───────────────────────── */

const SAVE_DELAY = 900;
type SaveState = "idle" | "saving" | "saved" | "error";

function ReviewEditor({ book }: { book: BookRow }) {
  const update = useUpdateBook();
  const { mutate } = update;
  const [text, setText] = React.useState(book.review);
  const [state, setState] = React.useState<SaveState>("idle");
  const latest = React.useRef(book.review);
  const saved = React.useRef(book.review);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const bookId = book.id;

  const flush = React.useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const value = latest.current;
    if (value === saved.current) return;
    setState("saving");
    mutate(
      { id: bookId, review: value },
      {
        onSuccess: () => {
          saved.current = value;
          setState(latest.current === value ? "saved" : "saving");
        },
        onError: () => setState("error"),
      },
    );
  }, [bookId, mutate]);

  function change(v: string) {
    setText(v);
    latest.current = v;
    setState("idle");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DELAY);
  }

  // 화면을 떠나면 남은 내용을 바로 저장, 창을 닫으려 하면 한 번 묻는다
  React.useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (latest.current !== saved.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      flush();
    };
  }, [flush]);

  const length = text.trim().length;

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title={<span className="font-serif font-bold">독후감</span>}
        description="이 책을 읽고 무엇이 남았는지 내 말로 적어 둡니다."
        action={<SaveBadge state={state} onRetry={flush} />}
      />
      <CardBody className="pt-4">
        <Textarea
          autoResize
          value={text}
          onChange={(e) => change(e.target.value)}
          onBlur={flush}
          maxLength={BOOK_LIMITS.review}
          placeholder={
            "인상 깊었던 장면, 읽기 전과 달라진 생각, 내 삶과 닮은 부분을 자유롭게 적어 보세요.\n\n멈추면 저절로 저장됩니다."
          }
          className="paper-lines min-h-[320px] font-serif text-[1.0625rem] [--line:1.9em]"
        />
        <p className="mt-2 text-right text-micro tabular text-subtle">{length > 0 ? `${length.toLocaleString()}자` : ""}</p>
      </CardBody>
    </Card>
  );
}

function SaveBadge({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  if (state === "saving")
    return (
      <span className="inline-flex items-center gap-1.5 text-micro text-subtle">
        <Spinner className="size-3" /> 저장 중
      </span>
    );
  if (state === "saved")
    return (
      <span className="inline-flex items-center gap-1 text-micro text-success">
        <Check className="size-3" /> 저장됨
      </span>
    );
  if (state === "error")
    return (
      <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 text-micro font-medium text-danger hover:underline">
        <CircleAlert className="size-3" /> 저장 실패 · 다시 시도
      </button>
    );
  return null;
}

/* ───────────────────────── AI 인사이트 정리 ───────────────────────── */

function InsightPanel({ book, notes, aiAvailable }: { book: BookRow; notes: BookNoteRow[]; aiAvailable: boolean }) {
  const toast = useToast();
  const generate = useGenerateBookInsight();
  const pending = useBookInsightPending().has(book.id);
  const insight = book.insight;
  const stale = insight ? insightStale(book, notes) : false;
  const ready = canSummarize(notes);

  function run() {
    generate.mutate(book.id, {
      onSuccess: () => toast.push({ tone: "success", title: "인사이트를 정리했어요", description: book.title }),
      onError: (e) => toast.push({ tone: "error", title: "정리하지 못했어요", description: e.message }),
    });
  }

  const button = (
    <Button
      variant={insight ? "secondary" : "accent"}
      size={insight ? "sm" : "md"}
      onClick={run}
      disabled={!ready || !aiAvailable || pending}
      loading={pending}
    >
      {insight ? <RotateCw className="size-3.5" /> : <Sparkles className="size-4" />}
      {insight ? (stale ? "바뀐 내용 반영하기" : "다시 정리") : "AI로 인사이트 정리하기"}
    </Button>
  );

  return (
    <Card className="overflow-hidden lg:sticky lg:top-6">
      <CardHeader
        title={
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="size-4 text-accent" /> AI 인사이트 정리
          </span>
        }
        description="내 구절과 생각, 독후감을 읽고 어떤 구절에서 어떤 인사이트를 얻었는지 정리합니다."
      />
      <CardBody className="space-y-5 pt-4">
        {pending ? (
          <div className="space-y-2 rounded-lg bg-accent-soft/60 px-4 py-5 text-center" aria-live="polite">
            <Spinner className="mx-auto size-5 text-accent" />
            <p className="text-caption font-medium text-foreground">구절 {notes.length}개와 생각을 읽는 중…</p>
            <p className="text-micro text-muted">30초 안팎 걸려요. 다른 화면에 다녀와도 끝나면 저장됩니다.</p>
          </div>
        ) : !insight ? (
          <div className="space-y-4">
            <ul className="space-y-2 text-caption text-muted">
              <li className="flex gap-2">
                <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-accent" /> 이 책이 나에게 남긴 것 한 문장
              </li>
              <li className="flex gap-2">
                <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-accent" /> 구절별로 얻은 인사이트와 삶에 옮길 점
              </li>
              <li className="flex gap-2">
                <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-accent" /> 붙든 주제와 앞으로 붙들고 갈 질문
              </li>
            </ul>
            {button}
            {!ready && (
              <p className="text-caption text-subtle">
                구절을 하나 이상 남기면 정리할 수 있어요.{" "}
                <Link href={`/library/${book.id}`} className="font-medium text-accent hover:underline">
                  구절 남기러 가기
                </Link>
              </p>
            )}
            {!aiAvailable && <p className="text-caption text-warning">OPENAI_API_KEY 가 설정되지 않아 정리할 수 없습니다.</p>}
          </div>
        ) : (
          <InsightBody book={book} />
        )}

        {insight && !pending && (
          <div
            className={cn(
              "flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4",
              stale && "rounded-lg border-t-0 bg-warning-soft px-3 py-2.5",
            )}
          >
            <p className={cn("text-micro", stale ? "text-foreground/85" : "text-subtle")}>
              {stale
                ? "정리한 뒤 구절이나 독후감이 바뀌었어요."
                : book.insight_at
                  ? `${formatDateTimeKo(book.insight_at)} 정리`
                  : ""}
            </p>
            {button}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function InsightBody({ book }: { book: BookRow }) {
  const insight = book.insight!;
  return (
    <div className="space-y-5 animate-fade-in">
      <p className="font-serif text-heading font-bold leading-snug text-foreground">{insight.headline}</p>
      {insight.themes.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {insight.themes.map((t) => (
            <span key={t} className="rounded-full bg-accent-soft px-2.5 py-0.5 text-micro font-semibold text-accent">
              {t}
            </span>
          ))}
        </div>
      )}
      <ol className="space-y-5">
        {insight.insights.map((it, i) => (
          <li key={it.note_id} className="space-y-2">
            <p className="flex items-baseline gap-2 text-body font-semibold">
              <span className="text-micro font-bold tabular text-accent">{String(i + 1).padStart(2, "0")}</span>
              {it.title}
            </p>
            <blockquote className="whitespace-pre-line border-l-2 border-border-strong pl-3 font-serif text-caption leading-[1.8] text-muted">
              {it.quote}
              {it.page && <span className="ml-1.5 text-micro text-subtle">p.{it.page.replace(/^p\.?\s*/i, "")}</span>}
            </blockquote>
            <p className="text-caption leading-relaxed text-foreground/90">{it.insight}</p>
            {it.apply && (
              <p className="flex gap-1.5 rounded-md bg-surface-2 px-3 py-2 text-caption text-foreground/90">
                <ArrowRight className="mt-0.5 size-3.5 shrink-0 text-accent" />
                {it.apply}
              </p>
            )}
          </li>
        ))}
      </ol>
      {insight.question && (
        <div className="rounded-lg border border-dashed border-accent/40 px-4 py-3">
          <p className="text-micro font-semibold text-accent">붙들고 갈 질문</p>
          <p className="mt-1 text-body font-medium leading-snug">{insight.question}</p>
        </div>
      )}
    </div>
  );
}

"use client";

import * as React from "react";
import { PenLine, Sparkles } from "lucide-react";
import { ZH_MAX_INPUT } from "@/lib/constants";
import { useCorrectZh, useZhWritings } from "@/lib/query/hooks";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Textarea } from "@/components/ui/input";
import { SectionTitle } from "@/components/ui/page-header";
import { PageSkeleton, QueryError } from "@/components/ui/query-state";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { WritingCard } from "./writing-card";

/** 틀이 테두리를 맡으므로 입력칸 자체는 맨몸으로 */
const PANE_FIELD =
  "rounded-none border-0 bg-transparent px-0 py-0 leading-relaxed shadow-none focus:ring-0 disabled:opacity-100";

/** 틀의 한쪽: 이름 · 글자 수 · 입력칸. 짧은 쪽의 빈 곳을 눌러도 그 칸에 쓸 수 있게 label 로 감싼다 */
function WritingPane({
  label,
  length,
  className,
  children,
}: {
  label: string;
  length: number;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={cn("block min-w-0 cursor-text space-y-2 px-4 py-3", className)}>
      <span className="flex items-baseline justify-between gap-2 text-micro text-subtle">
        <span className="font-medium text-muted">{label}</span>
        {length > 0 && (
          <span className="tabular">
            {length}/{ZH_MAX_INPUT}자
          </span>
        )}
      </span>
      {children}
    </label>
  );
}

/** 내 중국어 첨삭: 자유롭게 쓰기 → AI 선생님의 첨삭 → 쌓인 글 (docs/zh-writing.md) */
export function WritingPanel({
  showPinyin,
  pinyinToggle,
  aiAvailable,
}: {
  showPinyin: boolean;
  pinyinToggle: React.ReactNode;
  aiAvailable: boolean;
}) {
  const toast = useToast();
  const writings = useZhWritings();
  const correct = useCorrectZh();
  const inputRef = React.useRef<HTMLTextAreaElement>(null);
  const [text, setText] = React.useState("");
  const [intent, setIntent] = React.useState("");
  const [lastId, setLastId] = React.useState<string | null>(null);

  const trimmed = text.trim();

  function submit() {
    if (!trimmed || !aiAvailable || correct.isPending) return;
    correct.mutate(
      { body: trimmed, intent_ko: intent.trim() || null },
      {
        onSuccess: (w) => {
          setText("");
          setIntent("");
          setLastId(w.id);
        },
        onError: (e) => toast.push({ tone: "error", title: "첨삭하지 못했습니다", description: e.message }),
      },
    );
  }

  const submitOnKey = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      submit();
    }
  };

  /** 첨삭을 본 뒤 같은 내용을 처음부터 다시 써 보기: 하려던 말만 남기고 내 글은 비운다 */
  function rewrite(meaning: string) {
    setIntent(meaning.slice(0, ZH_MAX_INPUT));
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  return (
    <div className="space-y-8">
      <Card className="overflow-hidden">
        <CardBody className="space-y-4">
          {/* 두 글을 한 틀에 나란히: 어느 쪽이든 쓰는 만큼 틀이 함께 늘어나 두 글이 늘 다 보인다.
              좁은 화면은 한국어를 위에 두어, 중국어를 쓸 때 키보드에 가리지 않게 한다 */}
          <div
            className={cn(
              "grid rounded-md border border-border bg-surface shadow-sm transition-[border-color,box-shadow] md:grid-cols-2",
              "focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/15",
              correct.isPending && "opacity-50",
            )}
          >
            <WritingPane label="내가 쓴 중국어" length={text.length}>
              <Textarea
                ref={inputRef}
                autoResize
                lang="zh-CN"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={submitOnKey}
                maxLength={ZH_MAX_INPUT}
                disabled={correct.isPending}
                aria-label="내가 쓴 중국어"
                placeholder="예: 我今天很忙，没吃午饭了。 틀려도 괜찮아요. 모르는 단어는 한국어나 병음으로 섞어 쓰세요."
                className={cn(PANE_FIELD, "min-h-[120px] text-[1.125rem]")}
              />
            </WritingPane>
            <WritingPane
              label="하고 싶었던 말 (선택)"
              length={intent.length}
              className="order-first border-b border-border md:order-none md:border-b-0 md:border-l"
            >
              <Textarea
                autoResize
                value={intent}
                onChange={(e) => setIntent(e.target.value)}
                onKeyDown={submitOnKey}
                maxLength={ZH_MAX_INPUT}
                disabled={correct.isPending}
                aria-label="하고 싶었던 말 (선택)"
                placeholder="한국어로 먼저 써 두고, 보면서 중국어로 옮겨 보세요."
                className={cn(PANE_FIELD, "min-h-7 md:min-h-[120px]")}
              />
            </WritingPane>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-micro text-subtle">
              <span className="hidden sm:inline">⌘/Ctrl + Enter</span>
            </span>
            <Button onClick={submit} disabled={!trimmed || !aiAvailable} loading={correct.isPending}>
              {!correct.isPending && <Sparkles className="size-4" />} {correct.isPending ? "첨삭하는 중…" : "첨삭받기"}
            </Button>
          </div>
          {!aiAvailable && (
            <p className="text-caption text-warning">OPENAI_API_KEY 가 설정되지 않아 첨삭할 수 없습니다.</p>
          )}
        </CardBody>
      </Card>

      {writings.isError ? (
        <QueryError error={writings.error} onRetry={() => void writings.refetch()} />
      ) : !writings.data ? (
        <PageSkeleton />
      ) : (
        <section className="space-y-3">
          <SectionTitle action={pinyinToggle}>{`내가 쓴 글 ${writings.data.length}`}</SectionTitle>
          {writings.data.length === 0 ? (
            <EmptyState
              icon={<PenLine className="size-5" />}
              title="아직 쓴 글이 없습니다"
              description="지금 떠오르는 생각을 아는 중국어만으로 한 문장 써 보세요."
            />
          ) : (
            <div>
              <ul className="space-y-3">
                {writings.data.map((w) => (
                  <li key={w.id}>
                    <WritingCard
                      writing={w}
                      showPinyin={showPinyin}
                      highlight={w.id === lastId}
                      onRewrite={() => rewrite(w.intent_ko ?? w.feedback.meaning_ko)}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

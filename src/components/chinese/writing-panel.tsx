"use client";

import * as React from "react";
import { PenLine, Sparkles } from "lucide-react";
import { ZH_MAX_INPUT } from "@/lib/constants";
import { useCorrectZh, useZhWritings } from "@/lib/query/hooks";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Textarea } from "@/components/ui/input";
import { SectionTitle } from "@/components/ui/page-header";
import { PageSkeleton, QueryError } from "@/components/ui/query-state";
import { useToast } from "@/components/ui/toast";
import { WritingCard } from "./writing-card";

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
            className="min-h-[120px] text-[1.125rem] leading-relaxed"
          />
          <Input
            value={intent}
            onChange={(e) => setIntent(e.target.value)}
            onKeyDown={submitOnKey}
            maxLength={ZH_MAX_INPUT}
            disabled={correct.isPending}
            aria-label="하고 싶었던 말 (선택)"
            placeholder="하고 싶었던 말을 한국어로 (선택)"
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-micro text-subtle">
              {text.length > 0 ? `${text.length}/${ZH_MAX_INPUT}자` : ""}
              <span className="hidden sm:inline">{text.length > 0 ? " · " : ""}⌘/Ctrl + Enter</span>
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

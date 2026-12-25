"use client";

import * as React from "react";
import { Check, Undo2, WandSparkles } from "lucide-react";
import type { KoPolish } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * 다듬기 결과: 입력칸의 글은 이미 업그레이드한 글로 바뀌어 있다.
 * 무엇이 좋아졌는지와 원래 글을 보여 주고, 마음에 안 들면 되돌린다 (src/lib/ai/ko-polish.ts).
 */
export function PolishResult({ original, result, onUndo }: { original: string; result: KoPolish; onUndo: () => void }) {
  if (!result.changed) {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-surface-2/70 px-3.5 py-2.5 text-caption text-muted">
        <Check className="size-3.5 text-success" /> 이미 좋은 글이라 그대로 두었어요.
      </p>
    );
  }
  return (
    <div className="space-y-2.5 rounded-lg border border-accent/30 bg-accent-soft/25 px-4 py-3.5">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-caption font-semibold text-accent">
          <WandSparkles className="size-3.5" /> 글을 업그레이드했어요
        </p>
        <Button size="sm" variant="ghost" onClick={onUndo}>
          <Undo2 className="size-3.5" /> 되돌리기
        </Button>
      </div>
      {result.notes.length > 0 && (
        <ul className="space-y-1 text-caption text-foreground/85">
          {result.notes.map((n, i) => (
            <li key={i} className="flex gap-1.5">
              <Check className="mt-0.5 size-3.5 shrink-0 text-accent" /> {n}
            </li>
          ))}
        </ul>
      )}
      <p className="whitespace-pre-line border-t border-border pt-2.5 text-caption leading-relaxed text-subtle">
        <span className="mr-1.5 font-medium text-muted">원래 글</span>
        {original}
      </p>
    </div>
  );
}

/** 다듬기 버튼 (번역 버튼 옆) */
export function PolishButton({
  onClick,
  loading,
  disabled,
}: {
  onClick: () => void;
  loading: boolean;
  disabled: boolean;
}) {
  return (
    <Button
      variant="secondary"
      onClick={onClick}
      loading={loading}
      disabled={disabled}
      title="다듬기: 뜻과 말투는 그대로, 표현과 흐름을 더 좋은 글로 바꿔요"
      className={cn(loading && "pointer-events-none")}
    >
      {!loading && <WandSparkles className="size-4" />} 다듬기
    </Button>
  );
}

"use client";

import * as React from "react";
import { Check, Sparkles, WandSparkles, X } from "lucide-react";
import type { KoPolish } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * 번역 전 한국어 다듬기 제안: 다듬은 문장(바뀐 곳 표시) · 고친 점 · 바꾸기/그대로 두기.
 * 말투는 그대로 두고 맞춤법 · 띄어쓰기 · 어색한 문장 구조만 고친다 (src/lib/ai/ko-polish.ts).
 */
export function PolishSuggestion({
  original,
  result,
  onApply,
  onApplyAndTranslate,
  onDismiss,
}: {
  original: string;
  result: KoPolish;
  onApply: () => void;
  onApplyAndTranslate: () => void;
  onDismiss: () => void;
}) {
  if (!result.changed) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg bg-surface-2/70 px-3.5 py-2.5">
        <p className="flex items-center gap-2 text-caption text-muted">
          <Check className="size-3.5 text-success" />
          고칠 곳이 없어요. 그대로 번역해도 좋아요.
        </p>
        <button type="button" onClick={onDismiss} aria-label="닫기" className="text-subtle hover:text-foreground">
          <X className="size-3.5" />
        </button>
      </div>
    );
  }

  const parts = diffWords(original.trim(), result.polished);
  return (
    <div className="rounded-lg border border-accent/30 bg-accent-soft/25 px-4 py-3.5">
      <p className="flex items-center gap-1.5 text-micro font-semibold text-accent">
        <WandSparkles className="size-3.5" />
        다듬은 문장 · 말투는 그대로
      </p>
      <p className="mt-1.5 whitespace-pre-wrap break-words text-body leading-relaxed">
        {parts.map((p, i) =>
          p.changed ? (
            <mark key={i} className="rounded-sm bg-accent/20 px-0.5 text-foreground">
              {p.text}
            </mark>
          ) : (
            <React.Fragment key={i}>{p.text}</React.Fragment>
          ),
        )}
      </p>
      {result.notes.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {result.notes.map((n, i) => (
            <li key={i} className="rounded-full bg-surface px-2 py-0.5 text-micro text-muted">
              {n}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={onApplyAndTranslate}>
          <Sparkles className="size-3.5" /> 바꿔서 번역
        </Button>
        <Button size="sm" variant="secondary" onClick={onApply}>
          이 문장으로 바꾸기
        </Button>
        <Button size="sm" variant="ghost" onClick={onDismiss}>
          그대로 둘게요
        </Button>
      </div>
    </div>
  );
}

type Part = { text: string; changed: boolean };

/** 단어(띄어쓰기) 단위 비교: b 를 이어 쓰되 a 에 없던 단어를 표시한다 (공백은 맞추지 않는다) */
export function diffWords(a: string, b: string): Part[] {
  const x = a.match(/\S+/g) ?? [];
  const y = b.match(/\S+/g) ?? [];
  const n = x.length;
  const m = y.length;
  const keep = new Array<boolean>(m).fill(false);
  if (n && n * m <= 250_000) {
    // 뒤에서부터 LCS 길이
    const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--) dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (x[i] === y[j]) {
        keep[j] = true;
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
      else j++;
    }
  }

  // b 를 단어 · 공백 순서대로 다시 이으며 표시
  const raw: Part[] = [];
  let k = 0;
  for (const t of b.match(/\s+|\S+/g) ?? []) {
    if (/\S/.test(t)) raw.push({ text: t, changed: !keep[k++] });
    else raw.push({ text: t, changed: false });
  }
  // 바뀐 두 단어 사이의 공백도 함께 칠하고, 같은 상태끼리 잇는다
  const out: Part[] = [];
  raw.forEach((p, idx) => {
    const changed = /\S/.test(p.text) ? p.changed : !!raw[idx - 1]?.changed && !!raw[idx + 1]?.changed;
    const last = out[out.length - 1];
    if (last && last.changed === changed) last.text += p.text;
    else out.push({ text: p.text, changed });
  });
  return out;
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
      title="다듬기: 말투는 그대로 두고 맞춤법 · 띄어쓰기 · 어색한 문장만 고쳐요"
      className={cn(loading && "pointer-events-none")}
    >
      {!loading && <WandSparkles className="size-4" />} 다듬기
    </Button>
  );
}

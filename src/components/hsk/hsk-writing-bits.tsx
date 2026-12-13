"use client";

import * as React from "react";
import { ImageOff } from "lucide-react";
import type { HskSetRow } from "@/lib/types";
import { GRID_COLS, HSK_WRITE_TYPES, essayParagraphs, hskWritePartMeta, writeTypeByLabel } from "@/lib/hsk-writing";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

/* ───────── 네 칸 그림 ───────── */

/** 칸 번호 자리 (각 칸 오른쪽 위, 시험지처럼) */
const NUMBER_POS = [
  "right-[calc(50%+0.5rem)] top-2",
  "right-2 top-2",
  "right-[calc(50%+0.5rem)] top-[calc(50%+0.5rem)]",
  "right-2 top-[calc(50%+0.5rem)]",
];

/** 쓰기 1부분 그림: 2×2 한 장 위에 1~4 번호를 얹는다 (그림에는 글자가 없다) */
export function PanelImage({ setId, className }: { setId: string; className?: string }) {
  const [state, setState] = React.useState<"loading" | "ok" | "error">("loading");
  return (
    <div className={cn("relative aspect-square w-full overflow-hidden rounded-xl border border-border bg-surface-2", className)}>
      {state === "loading" && <Skeleton className="absolute inset-0 rounded-none" />}
      {state === "error" ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-caption text-subtle">
          <ImageOff className="size-5" /> 그림을 불러오지 못했어요
        </div>
      ) : (
        // 본인 확인 뒤 API 가 Storage 에서 내려 준다 (next/image 최적화를 거치지 않음)
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/api/hsk/sets/${setId}/image`}
          alt="네 칸 그림: 왼쪽 위 1, 오른쪽 위 2, 왼쪽 아래 3, 오른쪽 아래 4"
          decoding="async"
          onLoad={() => setState("ok")}
          onError={() => setState("error")}
          className={cn("size-full object-cover transition-opacity", state === "ok" ? "opacity-100" : "opacity-0")}
        />
      )}
      {state === "ok" &&
        NUMBER_POS.map((pos, i) => (
          <span
            key={i}
            aria-hidden
            className={cn(
              "absolute flex size-6 items-center justify-center border border-neutral-800 bg-white font-serif text-[0.8125rem] font-semibold text-neutral-900 shadow-sm sm:size-7",
              pos,
            )}
          >
            {i + 1}
          </span>
        ))}
    </div>
  );
}

/* ───────── 원고지 ───────── */

/** 줄 머리에 올 수 없는 문장부호 (앞 칸에 함께 쓴다) */
const NO_LINE_START = /^[，。、；：！？”’）》」』…,.;:!?)]$/u;

/**
 * 원고지 칸으로 나눈다: 단락마다 새 줄에서 두 칸 들여 쓰고, 한 칸에 한 글자(문장부호도 한 칸).
 * 줄 첫 칸에 올 문장부호는 앞 줄 마지막 칸에 함께 쓴다.
 */
export function gridCells(text: string, minRows = 0): string[][] {
  const cells: string[] = [];
  for (const p of essayParagraphs(text)) {
    while (cells.length % GRID_COLS) cells.push("");
    cells.push("", "");
    for (const ch of [...p.replace(/\s+/g, "")]) {
      if (cells.length % GRID_COLS === 0 && cells.length > 0 && NO_LINE_START.test(ch)) {
        cells[cells.length - 1] += ch;
        continue;
      }
      cells.push(ch);
    }
  }
  while (cells.length % GRID_COLS || cells.length < minRows * GRID_COLS) cells.push("");
  const rows: string[][] = [];
  for (let i = 0; i < cells.length; i += GRID_COLS) rows.push(cells.slice(i, i + GRID_COLS));
  return rows;
}

/** PBT 원고지 모양으로 보기 (교재 '원고지 작성 예시'처럼 세 줄마다 칸 수) */
export function ManuscriptGrid({ text, minChars, className }: { text: string; minChars?: number; className?: string }) {
  // 최소 글자 수를 다 채울 만큼은 빈 줄도 그린다 (얼마나 남았는지 보이게)
  const minRows = minChars ? Math.ceil((minChars + 2) / GRID_COLS) + 1 : 0;
  const rows = gridCells(text, minRows);
  return (
    <div className={cn("@container pr-7", className)}>
      <div lang="zh-CN" className="border-l border-t border-border-strong/60" aria-label="원고지">
        {rows.map((row, r) => (
          <div key={r} className="relative grid" style={{ gridTemplateColumns: `repeat(${GRID_COLS}, minmax(0, 1fr))` }}>
            {row.map((c, i) => (
              <span
                key={i}
                className={cn(
                  "flex aspect-square items-center justify-center border-b border-r border-border-strong/60 leading-none",
                  c.length > 1 ? "text-[3cqw] tracking-tighter" : "text-[3.9cqw]",
                )}
              >
                {c}
              </span>
            ))}
            {(r + 1) % 3 === 0 && (
              <span className="absolute -right-7 bottom-0 w-6 text-right text-[0.625rem] tabular text-subtle">
                {(r + 1) * GRID_COLS}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ───────── 머리 ───────── */

/**
 * 쓰기 문제 머리: 급수 · 부분. 제목은 두지 않는다 (실제 시험지처럼).
 * 유형(목표·선의 / 뜻밖의 문제 …)은 이야기를 짐작하게 하므로 쓰는 동안은 숨기고 채점 뒤에만 보인다.
 */
export function WritingHeader({
  set,
  right,
  badge,
  showType,
}: {
  set: HskSetRow;
  right?: React.ReactNode;
  badge?: React.ReactNode;
  showType?: boolean;
}) {
  const meta = hskWritePartMeta(set.part);
  const type = set.writing?.type ?? writeTypeByLabel(set.topic);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="accent">HSK {set.level}급</Badge>
          {showType && <Badge title={type ? HSK_WRITE_TYPES[type].book : undefined}>{set.topic}</Badge>}
          {badge}
        </div>
        <h2 className="mt-1.5 text-title font-semibold tracking-tight">
          쓰기 {meta.short} · {meta.label}
        </h2>
      </div>
      {right}
    </div>
  );
}

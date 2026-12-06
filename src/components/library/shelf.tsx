"use client";

import * as React from "react";
import Link from "next/link";
import { NotebookPen, Quote } from "lucide-react";
import { BOOK_STATUS_META, coverHue, coverUrl } from "@/lib/library";
import { cn } from "@/lib/utils";
import type { BookRow } from "@/lib/types";

/*
 * 서재 그림 조각: 책장(벽 + 옆판), 선반, 책등, 북엔드, 이름표.
 * 색은 globals.css 의 --shelf-* 토큰을 쓰므로 라이트·다크 모두 따라간다.
 */

/** 요소의 안쪽 너비 (줄마다 선반을 깔려면 한 줄에 몇 권 들어가는지 알아야 한다) */
export function useElementWidth<T extends HTMLElement>() {
  const [el, setEl] = React.useState<T | null>(null);
  const subscribe = React.useCallback(
    (notify: () => void) => {
      if (!el || typeof ResizeObserver === "undefined") return () => {};
      const ro = new ResizeObserver(notify);
      ro.observe(el);
      return () => ro.disconnect();
    },
    [el],
  );
  const width = React.useSyncExternalStore(
    subscribe,
    () => (el ? el.clientWidth : null),
    () => null,
  );
  return [setEl, width] as const;
}

/** 책장 틀: 나무 옆판·윗판 안에 벽. 안의 선반(Plank)은 옆판까지 닿도록 -mx-shelf 를 쓴다 */
export function Bookcase({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "shelf-wall overflow-hidden rounded-lg border-[6px] border-shelf-edge px-3.5 sm:border-[10px] sm:px-6",
        "shadow-[inset_0_1px_0_rgb(255_255_255/0.04),var(--shadow-md)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** 선반 한 장. Bookcase 안에서는 좌우 여백을 넘어 옆판까지 닿는다 */
export function Plank({ className, flush = true }: { className?: string; flush?: boolean }) {
  return <div aria-hidden className={cn("shelf-plank relative", flush && "-mx-3.5 sm:-mx-6", className)} />;
}

/**
 * 분류 카드: 책 사이에 세워 꽂은 종이 카드. 위에 상태 색 띠, 세로로 칸 이름과 권수.
 * 도서관 서가에서 분류가 바뀌는 자리에 끼워 두는 안내판처럼 쓴다.
 */
export const DIVIDER_W = 26;
const DIVIDER_TONE: Record<string, string> = {
  reading: "bg-accent",
  done: "bg-success",
  want: "bg-[var(--fg-subtle)]",
};
export function ShelfDivider({
  status,
  label,
  count,
  height,
}: {
  status: string;
  label: string;
  count: number;
  height: number;
}) {
  return (
    <span
      className="relative flex shrink-0 flex-col items-center overflow-hidden rounded-t-[4px] rounded-b-[1px] bg-[#f6f1e4] text-[#4a4033] shadow-[1px_0_0_rgb(0_0_0/0.12),0_6px_10px_-6px_rgb(0_0_0/0.45)] ring-1 ring-black/10 dark:bg-[#d9d0bc] dark:text-[#2e271d]"
      style={{ width: DIVIDER_W, height }}
    >
      <span aria-hidden className={cn("h-2 w-full shrink-0", DIVIDER_TONE[status])} />
      <span className="flex min-h-0 flex-1 flex-col items-center gap-1.5 overflow-hidden pt-2">
        <span className="overflow-hidden whitespace-nowrap font-serif text-[0.75rem] font-bold leading-none [writing-mode:vertical-rl]">
          {label}
        </span>
        <span className="text-[0.625rem] font-semibold leading-none tabular opacity-70">{count}</span>
      </span>
    </span>
  );
}

/** 책 크기: 같은 책은 늘 같은 두께·높이 (id 로 정한다) */
function hashOf(s: string) {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return h;
}
export function spineSize(book: Pick<BookRow, "id">) {
  const h = hashOf(book.id);
  return { w: 32 + (h % 6) * 3, h: 150 + ((h >>> 5) % 7) * 6 };
}
export const SPINE_GAP = 3;
export const BOOKEND_W = 16;

/**
 * 책을 줄로 나눈다: 줄 너비를 넘지 않게 앞에서부터 채운다.
 * keepWithNext 인 것(분류 카드)은 다음 책과 같은 줄에 들어갈 자리가 있을 때만 그 줄에 둔다.
 */
export function packRows<T>(
  items: T[],
  widthOf: (t: T) => number,
  available: number,
  gap: number,
  keepWithNext?: (t: T) => boolean,
): T[][] {
  const rows: T[][] = [];
  let row: T[] = [];
  let used = 0;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const w = widthOf(it);
    const after = keepWithNext?.(it) && items[i + 1] ? gap + widthOf(items[i + 1]) : 0;
    const next = row.length === 0 ? w : used + gap + w;
    if (row.length > 0 && next + after > available) {
      rows.push(row);
      row = [it];
      used = w;
      continue;
    }
    row.push(it);
    used = next;
  }
  if (row.length) rows.push(row);
  return rows;
}

export function spineLabel(book: BookRow, notes: number) {
  return [
    `『${book.title}』`,
    book.author,
    BOOK_STATUS_META[book.status].label,
    notes > 0 && `구절 ${notes}개`,
    book.review.trim() && "독후감 있음",
    book.insight && "AI 정리 있음",
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * 책등: 표지가 있으면 표지 색을 흐리게 깔고, 없으면 제목 색으로 칠한다.
 * 제목은 세로로, 아래에는 도서관 청구기호 자리처럼 구절 수 이름표를 붙인다.
 */
export function BookSpine({ book, notes, scale = 1 }: { book: BookRow; notes: number; scale?: number }) {
  const { w, h } = spineSize(book);
  const url = coverUrl(book);
  const [broken, setBroken] = React.useState<string | null>(null);
  const showImage = url && broken !== url;
  const hue = coverHue(book.title || "책");
  const review = !!book.review.trim();
  const label = spineLabel(book, notes);

  return (
    <Link
      href={`/library/${book.id}`}
      aria-label={label}
      title={label}
      className="group relative block shrink-0 outline-none"
      style={{ width: Math.round(w * scale), height: Math.round(h * scale) }}
    >
      <span className="absolute inset-0 transition-transform duration-200 ease-out group-hover:-translate-y-2.5 group-focus-visible:-translate-y-2.5">
        {/* 읽는 중: 위로 삐져나온 책갈피 */}
        {book.status === "reading" && (
          <span
            aria-hidden
            className="absolute -top-2.5 right-[24%] h-6 w-[7px] bg-accent [clip-path:polygon(0_0,50%_18%,100%_0,100%_100%,0_100%)]"
          />
        )}
        <span
          className="absolute inset-0 overflow-hidden rounded-t-[3px] rounded-b-[1px] shadow-[1px_0_0_rgb(0_0_0/0.25),0_6px_10px_-6px_rgb(0_0_0/0.5)] group-focus-visible:ring-2 group-focus-visible:ring-accent/70"
          style={{
            background: `linear-gradient(180deg, oklch(0.5 0.075 ${hue}), oklch(0.4 0.06 ${hue}))`,
          }}
        >
          {showImage && (
            // 표지 한가운데 색을 흐리게 펴서 책등 색으로 쓴다
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={url}
              alt=""
              loading="lazy"
              decoding="async"
              onError={() => setBroken(url)}
              className="absolute inset-0 size-full scale-[1.8] object-cover blur-[5px] saturate-[1.15]"
            />
          )}
          {/* 둥근 책등 음영 */}
          <span
            aria-hidden
            className="absolute inset-0 bg-[linear-gradient(90deg,rgb(0_0_0/0.34),rgb(255_255_255/0.14)_20%,rgb(255_255_255/0.02)_42%,rgb(0_0_0/0.06)_72%,rgb(0_0_0/0.36))]"
          />
          {/* 금박 띠 */}
          <span aria-hidden className="absolute inset-x-0 top-[6%] h-[3px] border-y border-[#f1dfae]/45" />
          <span aria-hidden className="absolute inset-x-0 bottom-[4%] h-[3px] border-y border-[#f1dfae]/45" />

          {/* 제목 띠: 어떤 표지 색 위에서도 읽히도록 어두운 바탕 */}
          <span className="absolute inset-x-[3px] top-[12%] bottom-[31%] flex justify-center">
            <span className="flex max-h-full flex-col items-center rounded-[2px] bg-black/38 px-[3px] py-1.5">
              <span
                className="max-h-full overflow-hidden text-ellipsis whitespace-nowrap font-serif font-semibold leading-none tracking-[0.04em] text-[#f6ead0] [writing-mode:vertical-rl]"
                style={{ fontSize: Math.max(10, Math.round(12 * scale)) }}
              >
                {book.title || "제목 없음"}
              </span>
            </span>
          </span>

          {/* 청구기호 이름표: 구절 수 · 독후감 */}
          {(notes > 0 || review) && (
            <span className="absolute inset-x-[4px] bottom-[9%] flex flex-col items-center gap-0.5 rounded-[2px] bg-[#f4efe3] py-1 text-[#3d3427] shadow-[0_1px_1px_rgb(0_0_0/0.3)]">
              {notes > 0 && (
                <span className="flex items-center gap-px text-[9px] font-bold leading-none tabular">
                  <Quote className="size-[7px]" strokeWidth={3} />
                  {notes}
                </span>
              )}
              {review && <NotebookPen className="size-[9px]" strokeWidth={2.5} />}
            </span>
          )}
          {book.insight && (
            <span aria-hidden className="absolute right-[3px] top-[8.5%] size-[5px] rounded-full bg-accent ring-1 ring-black/20" />
          )}
        </span>
      </span>
    </Link>
  );
}

/** 북엔드: 줄 끝에서 책을 받친다 */
export function Bookend({ scale = 1 }: { scale?: number }) {
  return (
    <span
      aria-hidden
      className="relative block shrink-0 rounded-tr-[10px] rounded-tl-[3px] bg-[linear-gradient(90deg,#8d7a52,#d6c08e_38%,#a8915f_70%,#7d6a45)] shadow-[2px_4px_8px_-3px_rgb(0_0_0/0.45)] ring-1 ring-black/10"
      style={{ width: BOOKEND_W, height: Math.round(96 * scale) }}
    />
  );
}

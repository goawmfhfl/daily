"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { coverHue, coverUrl } from "@/lib/library";
import type { BookRow } from "@/lib/types";

type CoverBook = Pick<BookRow, "id" | "title" | "author" | "cover_path">;

/**
 * 책 표지. 올린 이미지가 없으면 제목으로 색을 정한 글자 표지를 그린다.
 * preview: 아직 올리기 전의 미리보기 주소 (책 추가·표지 바꾸기)
 */
export function BookCover({
  book,
  preview,
  size = "md",
  className,
}: {
  book: CoverBook;
  preview?: string | null;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const url = preview ?? coverUrl(book);
  const [broken, setBroken] = React.useState<string | null>(null);
  const showImage = url && broken !== url;

  return (
    <div
      className={cn(
        "relative aspect-[2/3] shrink-0 overflow-hidden bg-surface-2",
        size === "sm" ? "rounded-[4px]" : "rounded-[6px]",
        "shadow-[0_1px_2px_rgb(0_0_0/0.12),0_10px_24px_-12px_rgb(0_0_0/0.45)]",
        className,
      )}
    >
      {showImage ? (
        // 비공개 표지는 본인 확인 뒤 API 가 내려 준다 (next/image 최적화를 거치지 않음)
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setBroken(url)}
          className="size-full object-cover"
        />
      ) : (
        <LetterCover title={book.title} author={book.author} size={size} />
      )}
      {/* 책등 그림자 */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-0 w-[7%] bg-gradient-to-r from-black/25 via-black/5 to-transparent"
      />
    </div>
  );
}

function LetterCover({ title, author, size }: { title: string; author: string; size: "sm" | "md" | "lg" }) {
  const hue = coverHue(title || "책");
  return (
    <div
      className="flex size-full flex-col justify-between text-white"
      style={{
        background: `linear-gradient(160deg, oklch(0.52 0.07 ${hue}), oklch(0.36 0.06 ${hue}))`,
        padding: size === "sm" ? "10% 10% 9% 14%" : "12% 11% 10% 15%",
      }}
    >
      {size === "sm" ? (
        <span className="line-clamp-4 text-[0.625rem] font-semibold leading-tight">{title}</span>
      ) : (
        <>
          <span
            className={cn(
              "line-clamp-5 font-semibold leading-snug tracking-tight [overflow-wrap:anywhere]",
              size === "lg" ? "text-[1.15rem]" : "text-[0.95rem]",
            )}
          >
            {title || "제목 없음"}
          </span>
          <span className="space-y-1.5">
            <span aria-hidden className="block h-px w-6 bg-white/50" />
            {author && <span className="line-clamp-2 block text-[0.7rem] text-white/80">{author}</span>}
          </span>
        </>
      )}
    </div>
  );
}

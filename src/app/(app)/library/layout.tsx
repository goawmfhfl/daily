import type * as React from "react";
import { Noto_Serif_KR } from "next/font/google";
import { cn } from "@/lib/utils";

/** 책 글씨(제목·구절·독후감)에 쓰는 명조. 한글 조각이 많아 미리 받지 않고 쓰는 글자만 받는다 */
const bookSerif = Noto_Serif_KR({
  variable: "--font-book",
  display: "swap",
  preload: false,
});

/** 도서관 공간: 탭 막대와 같은 폭 */
export default function LibraryLayout({ children }: { children: React.ReactNode }) {
  return <div className={cn("mx-auto max-w-5xl", bookSerif.variable)}>{children}</div>;
}

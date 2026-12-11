import type * as React from "react";

/** 도서관 공간: 탭 막대와 같은 폭. 책 글씨 명조(--font-book)는 루트 레이아웃이 불러온다 */
export default function LibraryLayout({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-5xl">{children}</div>;
}

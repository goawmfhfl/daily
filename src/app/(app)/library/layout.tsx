import type * as React from "react";

/** 도서관 공간: 탭 막대와 같은 폭 */
export default function LibraryLayout({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-5xl">{children}</div>;
}

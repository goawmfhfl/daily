import type * as React from "react";

/** 중국어 공간: 세 탭이 같은 폭을 쓴다 (탭 막대와 맞춤) */
export default function ChineseLayout({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-3xl">{children}</div>;
}

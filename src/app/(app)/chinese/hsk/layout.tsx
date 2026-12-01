import type * as React from "react";
import { HskShell } from "@/components/hsk/hsk-shell";

/** HSK 탭: 영역(독해 · 듣기 · 쓰기 · 말하기)을 오가도 제목과 영역 탭은 그대로 */
export default function HskLayout({ children }: { children: React.ReactNode }) {
  return <HskShell>{children}</HskShell>;
}

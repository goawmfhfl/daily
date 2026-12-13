import type { Metadata } from "next";
import { ZhWritingView } from "@/components/views/chinese-view";

export const metadata: Metadata = { title: "HSK 쓰기 · 중국어" };

/** HSK 쓰기 */
export default function HskWritingPage() {
  return <ZhWritingView />;
}

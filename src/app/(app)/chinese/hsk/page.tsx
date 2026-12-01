import type { Metadata } from "next";
import { ZhReadingView } from "@/components/views/chinese-view";

export const metadata: Metadata = { title: "HSK 독해 · 중국어" };

/** HSK 첫 영역: 독해 */
export default function HskReadingPage() {
  return <ZhReadingView />;
}

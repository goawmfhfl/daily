import type { Metadata } from "next";
import { ZhListeningView } from "@/components/views/chinese-view";

export const metadata: Metadata = { title: "HSK 듣기 · 중국어" };

/** HSK 듣기 */
export default function HskListeningPage() {
  return <ZhListeningView />;
}

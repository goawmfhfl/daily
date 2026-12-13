import type { Metadata } from "next";
import { ZhSpeakingView } from "@/components/views/chinese-view";

export const metadata: Metadata = { title: "HSK 말하기 · 중국어" };

/** HSK 말하기 (타이핑으로 답하기) */
export default function HskSpeakingPage() {
  return <ZhSpeakingView />;
}

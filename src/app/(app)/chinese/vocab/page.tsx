import type { Metadata } from "next";
import { ZhVocabView } from "@/components/views/chinese-view";

export const metadata: Metadata = { title: "단어장 · 중국어" };

export default function ChineseVocabPage() {
  return <ZhVocabView />;
}

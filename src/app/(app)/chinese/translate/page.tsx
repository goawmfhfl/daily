import type { Metadata } from "next";
import { ZhTranslateView } from "@/components/views/chinese-view";

export const metadata: Metadata = { title: "번역 · 중국어" };

export default function ChineseTranslatePage() {
  return <ZhTranslateView />;
}

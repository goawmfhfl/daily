import type { Metadata } from "next";
import { ZhReadingView } from "@/components/views/chinese-view";

export const metadata: Metadata = { title: "독해 · 중국어" };

export default function ChineseReadingPage() {
  return <ZhReadingView />;
}

import type { Metadata } from "next";
import { TalkHome } from "@/components/talk/talk-home";

export const metadata: Metadata = { title: "회화 · 중국어" };

export default function ChineseTalkPage() {
  return <TalkHome />;
}

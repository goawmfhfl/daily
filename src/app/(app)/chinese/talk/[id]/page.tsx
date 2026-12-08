import type { Metadata } from "next";
import { TalkSessionView } from "@/components/talk/talk-session";

export const metadata: Metadata = { title: "회화 연습 · 중국어" };

// 화면 틀은 id 와 무관하므로 정적으로 만들고, 내용은 캐시(없으면 API)에서 가져온다
export const dynamic = "force-static";

export default async function ChineseTalkSessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TalkSessionView id={id} />;
}

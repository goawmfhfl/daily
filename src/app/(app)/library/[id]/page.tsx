import type { Metadata } from "next";
import { BookNotesView } from "@/components/views/book-view";

export const metadata: Metadata = { title: "구절과 생각 · 도서관" };

// 화면 틀은 id 와 무관하므로 정적으로 만들고, 내용은 캐시(없으면 API)에서 가져온다
export const dynamic = "force-static";

export default async function BookNotesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BookNotesView id={id} />;
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { NotesView } from "@/components/views/notes-view";
import { PageSkeleton } from "@/components/ui/query-state";

export const metadata: Metadata = { title: "활동 메모" };

export default function NotesPage() {
  // 고른 활동은 URL 검색어(useSearchParams)로 클라이언트에서 처리 → 정적 페이지 유지
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NotesView />
    </Suspense>
  );
}

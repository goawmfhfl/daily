import type { Metadata } from "next";
import { Suspense } from "react";
import { TimelineView } from "@/components/views/timeline-view";
import { PageSkeleton } from "@/components/ui/query-state";

export const metadata: Metadata = { title: "타임라인" };

export default function TimelinePage() {
  // 기간·거르기는 URL 검색어(useSearchParams)로 클라이언트에서 처리 → 정적 페이지 유지
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TimelineView />
    </Suspense>
  );
}

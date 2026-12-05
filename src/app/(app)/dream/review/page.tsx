import type { Metadata } from "next";
import { Suspense } from "react";
import { ReviewView } from "@/components/dream/review-view";
import { PageSkeleton } from "@/components/ui/query-state";

export const metadata: Metadata = { title: "꿈 · 돌아보기" };

export default function DreamReviewPage() {
  // 주/월 · 기간은 URL 검색어로 → 정적 페이지 유지
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ReviewView />
    </Suspense>
  );
}

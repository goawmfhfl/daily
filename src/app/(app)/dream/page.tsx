import type { Metadata } from "next";
import { Suspense } from "react";
import { MandalartView } from "@/components/dream/mandalart-view";
import { PageSkeleton } from "@/components/ui/query-state";

export const metadata: Metadata = { title: "꿈 · 만다라트" };

export default function DreamPage() {
  // 확대한 카테고리(?c=)·보관한 판(?board=)은 URL 검색어로 클라이언트에서 처리 → 정적 페이지 유지
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MandalartView />
    </Suspense>
  );
}

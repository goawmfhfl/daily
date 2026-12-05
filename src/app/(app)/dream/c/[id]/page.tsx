import { Suspense } from "react";
import type { Metadata } from "next";
import { CategoryDetailView } from "@/components/dream/category-detail-view";
import { PageSkeleton } from "@/components/ui/query-state";

export const metadata: Metadata = { title: "꿈 · 카테고리" };

// 화면 틀은 id 와 무관하므로 정적으로 만들고, 내용은 캐시(없으면 API)에서 가져온다
export const dynamic = "force-static";

export default async function DreamCategoryPage({ params }: PageProps<"/dream/c/[id]">) {
  const { id } = await params;
  // ?board= (보관한 판) 를 읽으므로 Suspense 로 감싼다
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CategoryDetailView id={id} />
    </Suspense>
  );
}

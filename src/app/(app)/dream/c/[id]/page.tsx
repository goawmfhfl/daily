import type { Metadata } from "next";
import { CategoryDetailView } from "@/components/dream/category-detail-view";

export const metadata: Metadata = { title: "꿈 · 카테고리" };

// 화면 틀은 id 와 무관하므로 정적으로 만들고, 내용은 캐시(없으면 API)에서 가져온다
export const dynamic = "force-static";

export default async function DreamCategoryPage({ params }: PageProps<"/dream/c/[id]">) {
  const { id } = await params;
  return <CategoryDetailView id={id} />;
}

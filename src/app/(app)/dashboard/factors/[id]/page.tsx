import type { Metadata } from "next";
import { FactorDetailView } from "@/components/views/factor-detail-view";

export const metadata: Metadata = { title: "감정 요인" };

// 화면 틀은 id 와 무관하므로 정적으로 만들고, 내용은 캐시(없으면 API)에서 가져온다
export const dynamic = "force-static";

export default async function FactorDetailPage({ params }: PageProps<"/dashboard/factors/[id]">) {
  const { id } = await params;
  return <FactorDetailView id={id} />;
}

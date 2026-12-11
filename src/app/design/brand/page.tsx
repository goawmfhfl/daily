import type { Metadata } from "next";
import { NotebookBoard } from "@/components/brand/notebook-board";

export const metadata: Metadata = { title: "브랜드" };

/** 브랜드 "관찰 노트" 가이드. 글꼴(함렛 · IBM Plex Mono · Noto Serif KR)은 루트 레이아웃이 불러온다 */
export default function BrandPage() {
  return <NotebookBoard />;
}

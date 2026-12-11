import type { Metadata } from "next";
import { Gowun_Batang, Outfit } from "next/font/google";
import { BrandBoard } from "@/components/brand/brand-board";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "브랜드 시안" };

/** 글자 로고 · 숫자 */
const brandSans = Outfit({ subsets: ["latin"], variable: "--font-brand", display: "swap" });

/** 시안 '따뜻한 밤'의 제목 글꼴. 한글 조각이 많아 미리 받지 않는다 */
const warmSerif = Gowun_Batang({
  weight: ["400", "700"],
  variable: "--font-warm",
  display: "swap",
  preload: false,
});

export default function BrandPage() {
  return (
    <div className={cn(brandSans.variable, warmSerif.variable)}>
      <BrandBoard />
    </div>
  );
}

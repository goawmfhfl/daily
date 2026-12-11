import type { Metadata } from "next";
import { Gowun_Batang, Outfit } from "next/font/google";
import { BrandBoard } from "@/components/brand/brand-board";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "이전 시안 B" };

/** 시안 B 글자 로고 · 숫자 */
const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit", display: "swap" });

/** 시안 '따뜻한 밤'의 제목 글꼴. 한글 조각이 많아 미리 받지 않는다 */
const warmSerif = Gowun_Batang({
  weight: ["400", "700"],
  variable: "--font-warm",
  display: "swap",
  preload: false,
});

export default function DotBrandPage() {
  return (
    <div className={cn(outfit.variable, warmSerif.variable)}>
      <BrandBoard />
    </div>
  );
}

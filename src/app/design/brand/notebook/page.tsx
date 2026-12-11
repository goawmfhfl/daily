import type { Metadata } from "next";
import { Hahmlet, IBM_Plex_Mono, Noto_Serif_KR } from "next/font/google";
import { NotebookBoard } from "@/components/brand/notebook-board";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "브랜드 시안 A" };

/** 시안 A 글자 로고: 함렛 (daily 라틴 글자만 쓴다) */
const serif = Hahmlet({ subsets: ["latin"], variable: "--font-nb-serif", display: "swap" });

/** 시안 A 한글 제목: 도서관과 같은 명조. 한글 조각이 많아 미리 받지 않는다 */
const serifKo = Noto_Serif_KR({ variable: "--font-nb-ko", display: "swap", preload: false });

/** 시안 A 숫자 · 라벨 */
const mono = IBM_Plex_Mono({ weight: ["400", "500"], subsets: ["latin"], variable: "--font-nb-mono", display: "swap" });

export default function NotebookBrandPage() {
  return (
    <div className={cn(serif.variable, serifKo.variable, mono.variable)}>
      <NotebookBoard />
    </div>
  );
}

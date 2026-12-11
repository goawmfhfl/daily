import { cn } from "@/lib/utils";
import { BrandMark } from "./marks";

/**
 * 앱 로고: 궤도(지나온 날들의 원 + 오늘의 노을 점)
 * 주요 버튼 색 바탕 위에 올린다 → 라이트에선 밤 타일, 다크에선 별빛 타일
 * small: 24px 이하에서 선 · 점을 키운 판
 */
export function Logo({ className, small }: { className?: string; small?: boolean }) {
  return (
    <span
      className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-[28%] bg-primary", className)}
      aria-hidden
    >
      <BrandMark id="orbit" ink="var(--primary-fg)" dot="var(--brand)" small={small} className="size-[80%]" />
    </span>
  );
}

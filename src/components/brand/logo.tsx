import { cn } from "@/lib/utils";
import { NbMark, NbWordmark } from "./notebook-marks";

/**
 * 앱 로고: 모눈 위의 점 (모눈에 그린 기록의 선 + 그 끝에 형광펜으로 찍은 오늘)
 * 주요 버튼 색 바탕 위에 올린다 → 라이트에선 잉크 타일, 다크에선 종이 타일.
 * 종이 타일에선 형광펜 점이 안 보여(1.4:1) --mark-ring 으로 잉크 테두리를 두른다
 * small: 24px 이하에서 모눈을 빼고 선 · 점을 키운 판
 */
export function Logo({ className, small }: { className?: string; small?: boolean }) {
  return (
    <span
      className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-[24%] bg-primary", className)}
      aria-hidden
    >
      <NbMark
        id="plot"
        ink="var(--primary-fg)"
        hi="var(--brand)"
        ring="var(--mark-ring)"
        small={small}
        className="size-[80%]"
      />
    </span>
  );
}

/** 글자 로고: 함렛 daily + 기준선의 형광펜 한 줄 */
export const Wordmark = NbWordmark;

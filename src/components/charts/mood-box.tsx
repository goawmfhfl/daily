import type { MoodSide } from "@/lib/habit-stats";
import { cn } from "@/lib/utils";

/** 작은 숫자 칸 (지속 활동 · 할 일 인사이트) */
export function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg bg-surface-2/60 px-3 py-2.5">
      <dt className="text-micro text-subtle">{label}</dt>
      <dd className="mt-0.5 text-heading font-semibold tabular">{value}</dd>
      {hint && <dd className="text-micro text-muted">{hint}</dd>}
    </div>
  );
}

/** 어떤 날들의 에너지 · 스트레스 · 자주 느낀 감정 */
export function MoodBox({ title, side, tone }: { title: string; side: MoodSide; tone: "accent" | "muted" }) {
  return (
    <div className={cn("rounded-lg border px-3.5 py-3", tone === "accent" ? "border-accent/30 bg-accent-soft/30" : "border-border")}>
      <p className="text-micro font-semibold text-muted">
        {title} <span className="font-normal tabular">{side.days}일</span>
      </p>
      <dl className="mt-1.5 grid grid-cols-2 gap-x-2 text-caption">
        <dt className="text-subtle">에너지</dt>
        <dd className="text-right font-medium tabular">{side.energy ?? "-"}</dd>
        <dt className="text-subtle">스트레스</dt>
        <dd className="text-right font-medium tabular">{side.stress ?? "-"}</dd>
      </dl>
      {side.emotions.length > 0 && (
        <p className="mt-1.5 truncate text-micro text-muted">주로 {side.emotions.map(([k]) => k).join(" · ")}</p>
      )}
    </div>
  );
}

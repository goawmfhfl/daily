"use client";

import { EVENT_GROUPS, EVENT_HINT } from "@/lib/constants";
import { Chip } from "@/components/ui/chip";

/**
 * 사건 유형 고르기 (여러 개). 일·배움 · 사람 · 몸 · 생활 · 나로 묶어 보여 준다.
 * isAi: AI 가 고른 값이면 칩에 AI 표시
 */
export function EventPicker({
  value,
  onToggle,
  isAi,
}: {
  value: string[];
  onToggle: (v: string) => void;
  isAi?: (v: string) => boolean;
}) {
  return (
    <div className="space-y-1.5">
      {EVENT_GROUPS.map((g) => (
        <div key={g.label} className="flex items-start gap-2">
          <span className="w-12 shrink-0 pt-1.5 text-micro text-subtle">{g.label}</span>
          <div className="flex min-w-0 flex-wrap gap-1.5">
            {g.types.map((ev) => {
              const on = value.includes(ev);
              return (
                <Chip key={ev} size="sm" title={`${ev}: ${EVENT_HINT[ev]}`} selected={on} ai={on && !!isAi?.(ev)} onClick={() => onToggle(ev)}>
                  {ev}
                </Chip>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

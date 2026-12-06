"use client";

import * as React from "react";
import { Minus, Plus } from "lucide-react";
import { HABIT_PERIODS, PERIOD_MAX, PERIOD_UNIT, isCountHabit } from "@/lib/habit-goal";
import type { HabitPeriod } from "@/lib/types";
import { cn } from "@/lib/utils";
import { WeekdayPicker } from "./weekday-picker";

export interface HabitScheduleValue {
  weekdays: number[];
  period: HabitPeriod | null;
  target: number | null;
}

const PERIOD_HINT: Record<HabitPeriod, string> = { week: "월~일 한 주에", month: "한 달에", year: "한 해에" };

/**
 * 지속활동 일정: "요일 정해서" (월·수·금) 또는 "횟수로" (주 2회 · 월 1회 · 연 6회).
 * 횟수로 바꾸면 요일은 그대로 두었다가 요일로 돌아올 때 다시 쓴다.
 */
export function HabitSchedulePicker({
  value,
  onChange,
  disabled,
  presets = false,
  size = "md",
  className,
}: {
  value: HabitScheduleValue;
  onChange: (v: HabitScheduleValue) => void;
  disabled?: boolean;
  /** 요일에 매일 · 평일 · 주말 바로 고르기 */
  presets?: boolean;
  size?: "sm" | "md";
  className?: string;
}) {
  const count = isCountHabit(value);
  // 요일 수를 그대로 횟수로 (월·수·금 → 주 3회). 매일이었으면 주 3회부터
  const firstTarget = value.weekdays.length && value.weekdays.length < 7 ? value.weekdays.length : 3;

  return (
    <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-2", className)}>
      <div role="radiogroup" aria-label="정하는 방식" className="inline-flex shrink-0 gap-0.5 rounded-full bg-surface-2 p-0.5">
        <ModeButton on={!count} disabled={disabled} onClick={() => count && onChange({ ...value, period: null, target: null })}>
          요일
        </ModeButton>
        <ModeButton on={count} disabled={disabled} onClick={() => !count && onChange({ ...value, period: "week", target: firstTarget })}>
          횟수
        </ModeButton>
      </div>
      {count ? (
        <CountPicker
          period={value.period!}
          target={value.target!}
          disabled={disabled}
          onChange={(period, target) => onChange({ ...value, period, target })}
        />
      ) : (
        <WeekdayPicker
          value={value.weekdays.length ? value.weekdays : [0, 1, 2, 3, 4, 5, 6]}
          onChange={(weekdays) => onChange({ ...value, weekdays })}
          disabled={disabled}
          presets={presets}
          size={size}
        />
      )}
    </div>
  );
}

function ModeButton({ on, disabled, onClick, children }: { on: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "h-7 rounded-full px-3 text-micro font-medium transition-colors disabled:opacity-50",
        on ? "bg-surface text-foreground shadow-sm" : "text-subtle hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

/** 주·월·연 고르기 + 횟수. 숫자는 직접 적거나 −/+ 로 */
function CountPicker({
  period,
  target,
  disabled,
  onChange,
}: {
  period: HabitPeriod;
  target: number;
  disabled?: boolean;
  onChange: (period: HabitPeriod, target: number) => void;
}) {
  const max = PERIOD_MAX[period];
  const [draft, setDraft] = React.useState(String(target));
  const [shown, setShown] = React.useState(target);
  // 밖에서 값이 바뀌면 (저장 후 · 다른 활동) 적던 숫자도 맞춘다
  if (shown !== target) {
    setShown(target);
    setDraft(String(target));
  }

  function commit(n: number, p: HabitPeriod = period) {
    const next = Math.max(1, Math.min(PERIOD_MAX[p], Math.round(n)));
    setDraft(String(next));
    if (next !== target || p !== period) onChange(p, next);
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <div className="flex gap-0.5" role="group" aria-label="기간">
        {HABIT_PERIODS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={p === period}
            disabled={disabled}
            onClick={() => p !== period && commit(target, p)}
            className={cn(
              "size-7 rounded-full text-micro font-medium transition-colors disabled:opacity-50",
              p === period ? "bg-accent text-accent-foreground" : "border border-border bg-surface text-muted hover:text-foreground",
            )}
            title={PERIOD_HINT[p]}
          >
            {PERIOD_UNIT[p]}
          </button>
        ))}
      </div>
      <div className="inline-flex h-7 items-center rounded-full border border-border bg-surface">
        <button
          type="button"
          aria-label="한 번 줄이기"
          disabled={disabled || target <= 1}
          onClick={() => commit(target - 1)}
          className="flex size-7 items-center justify-center rounded-full text-muted transition-colors hover:text-foreground disabled:opacity-40"
        >
          <Minus className="size-3" />
        </button>
        <label className="flex items-baseline text-caption font-semibold tabular">
          <input
            inputMode="numeric"
            aria-label={`${PERIOD_HINT[period]} 몇 번`}
            value={draft}
            disabled={disabled}
            onChange={(e) => setDraft(e.target.value.replace(/\D/g, "").slice(0, 3))}
            onBlur={() => commit(Number(draft) || target)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit(Number(draft) || target);
              }
            }}
            className="w-[3ch] bg-transparent text-right outline-none"
          />
          <span className="pl-0.5 text-micro font-medium text-muted">회</span>
        </label>
        <button
          type="button"
          aria-label="한 번 늘리기"
          disabled={disabled || target >= max}
          onClick={() => commit(target + 1)}
          className="flex size-7 items-center justify-center rounded-full text-muted transition-colors hover:text-foreground disabled:opacity-40"
        >
          <Plus className="size-3" />
        </button>
      </div>
    </div>
  );
}

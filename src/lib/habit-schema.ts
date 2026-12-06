import { z } from "zod";
import { PERIOD_MAX } from "@/lib/habit-goal";
import type { HabitPeriod } from "@/lib/types";

/** 지속활동 API 공통 입력: 요일 · 횟수 목표 */

export const Weekdays = z
  .array(z.number().int().min(0).max(6))
  .min(1)
  .max(7)
  .transform((a) => [...new Set(a)].sort());

/** 횟수 목표. period 를 null 로 보내면 요일 활동으로 돌아간다 (target 도 함께 비운다) */
export const frequencyFields = {
  period: z.enum(["week", "month", "year"]).nullable().optional(),
  target: z.number().int().min(1).max(366).nullable().optional(),
};

type Frequency = { period?: HabitPeriod | null; target?: number | null };

/** 둘 다 없음(그대로) · period null(요일로) · 둘 다 있고 기간 최대 이하 */
export function validFrequency(d: Frequency) {
  if (d.period === undefined) return d.target === undefined;
  if (d.period === null) return d.target == null;
  return d.target != null && d.target <= PERIOD_MAX[d.period];
}

export const FREQUENCY_ERROR = "횟수는 주 7번 · 월 31번 · 연 366번까지 정할 수 있어요.";

/** DB 에 쓸 칼럼 */
export function frequencyColumns(d: Frequency): { period?: HabitPeriod | null; target?: number | null } {
  if (d.period === undefined) return {};
  if (d.period === null) return { period: null, target: null };
  return { period: d.period, target: d.target ?? null };
}

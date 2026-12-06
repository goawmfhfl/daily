import { z } from "zod";
import { fail } from "@/lib/api-server";
import { FREQUENCY_ERROR, Weekdays, frequencyFields, validFrequency } from "@/lib/habit-schema";

/** 꿈 만다라트 API 공통 입력 규칙 */

export const DateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const Slot = z.number().int().min(0).max(7);
export const Emoji = z.string().trim().min(1).max(16).nullable();
export const Color = z.string().trim().max(20).nullable();

/** 반복 칸의 지속활동: 새로 만들기 / 이미 있는 것 잇기 / 끊기 */
export const HabitLink = z.discriminatedUnion("mode", [
  z
    .object({ mode: z.literal("new"), weekdays: Weekdays, emoji: Emoji.optional(), ...frequencyFields })
    .refine(validFrequency, { message: FREQUENCY_ERROR }),
  z.object({ mode: z.literal("link"), habit_id: z.string().uuid() }),
  z.object({ mode: z.literal("unlink") }),
]);

/** 실천 칸 칼럼 (만들기·고치기 공통) */
export const CellFields = z.object({
  title: z.string().trim().min(1).max(40),
  kind: z.enum(["note", "habit", "task", "number"]),
  note: z.string().trim().max(500).nullable().optional(),
  due_on: DateKey.nullable().optional(),
  unit: z.string().trim().max(10).nullable().optional(),
  start_value: z.number().finite().nullable().optional(),
  target_value: z.number().finite().nullable().optional(),
  measure: z.enum(["sum", "latest"]).nullable().optional(),
});

/** Postgres 오류를 사용자 문장으로 */
export function dbFail(error: { code?: string; message: string }) {
  if (error.code === "23505") {
    if (error.message.includes("one_habit")) return fail("그 지속활동은 이미 다른 칸에 이어져 있어요.", 409);
    if (error.message.includes("one_active")) return fail("이미 쓰는 판이 있어요.", 409);
    return fail("그 자리는 이미 차 있어요. 화면을 지금 모습으로 다시 맞췄으니 확인해 주세요.", 409);
  }
  if (error.code === "23514") return fail("입력이 올바르지 않습니다.", 400);
  return fail(error.message, 500);
}

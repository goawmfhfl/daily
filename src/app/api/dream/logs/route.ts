import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { normLog } from "@/lib/dream-server";
import { DateKey, dbFail } from "@/lib/dream-api";
import type { DreamLogRow } from "@/lib/types";

const Body = z
  .object({
    cell_id: z.string().uuid(),
    log_date: DateKey,
    value: z.number().finite().nullable().optional(),
    note: z.string().trim().max(200).nullable().optional(),
  })
  .refine((b) => (b.value !== null && b.value !== undefined) || !!b.note, "값이나 메모를 입력하세요.");

/** POST /api/dream/logs — 숫자 칸 값 · 칸 메모 남기기 */
export const POST = handler(async (req) => {
  const { supabase, user } = await requireUser();
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "입력이 올바르지 않습니다.");
  const { data: cell } = await supabase.from("dream_cells").select("id").eq("id", parsed.data.cell_id).maybeSingle();
  if (!cell) return fail("칸을 찾지 못했어요.", 404);
  const { data, error } = await supabase
    .from("dream_logs")
    .insert({
      user_id: user.id,
      cell_id: parsed.data.cell_id,
      log_date: parsed.data.log_date,
      value: parsed.data.value ?? null,
      note: parsed.data.note || null,
    })
    .select("*")
    .single();
  if (error) return dbFail(error);
  return json({ log: normLog(data as DreamLogRow) });
});

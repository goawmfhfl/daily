import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { dbFail } from "@/lib/dream-api";

const Patch = z.object({
  dream: z.string().trim().max(200).optional(),
  note: z.string().trim().max(2000).nullable().optional(),
});

/** PATCH /api/dream/boards/[id] — 가운데 꿈 문장·메모 */
export const PATCH = handler(async (req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const parsed = Patch.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  const { data, error } = await supabase
    .from("dream_boards")
    .update({ ...parsed.data, ...(parsed.data.note === "" ? { note: null } : {}) })
    .eq("id", id)
    .is("archived_at", null)
    .select("*")
    .single();
  if (error) return dbFail(error);
  return json({ board: data });
});

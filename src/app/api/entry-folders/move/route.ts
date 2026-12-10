import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";

const Body = z.object({
  entry_ids: z.array(z.string().uuid()).min(1).max(200),
  /** null 이면 폴더에서 뺀다 */
  folder_id: z.string().uuid().nullable(),
});

/** POST /api/entry-folders/move — 기록을 폴더에 담거나 뺀다 (본문 · 태그 · 요인은 건드리지 않는다) */
export const POST = handler(async (req) => {
  const { supabase } = await requireUser();
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  const { entry_ids, folder_id } = parsed.data;

  // 내 폴더인지 확인 (RLS 로 남의 폴더는 안 보인다)
  if (folder_id) {
    const { data: folder } = await supabase.from("entry_folders").select("id").eq("id", folder_id).maybeSingle();
    if (!folder) return fail("폴더를 찾을 수 없어요.", 404);
  }
  const { data, error } = await supabase
    .from("entries")
    .update({ folder_id })
    .in("id", entry_ids)
    .select("id");
  if (error) return fail(error.message, 500);
  return json({ moved: (data ?? []).map((r) => r.id as string) });
});

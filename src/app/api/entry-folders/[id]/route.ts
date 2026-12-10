import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import type { EntryFolderRow } from "@/lib/types";

const Patch = z.object({ name: z.string().trim().min(1).max(30) });

/** PATCH /api/entry-folders/[id] — 이름 바꾸기 */
export const PATCH = handler(async (req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const parsed = Patch.safeParse(await req.json());
  if (!parsed.success) return fail("폴더 이름은 1~30자로 적어 주세요.");
  const { data, error } = await supabase
    .from("entry_folders")
    .update({ name: parsed.data.name })
    .eq("id", id)
    .select("*")
    .maybeSingle<EntryFolderRow>();
  if (error?.code === "23505") return fail("같은 이름의 폴더가 이미 있어요.", 409);
  if (error) return fail(error.message, 500);
  if (!data) return fail("폴더를 찾을 수 없어요.", 404);
  return json({ folder: data });
});

/** DELETE /api/entry-folders/[id] — 폴더만 지운다. 담겨 있던 기록은 "폴더 없음"으로 (FK on delete set null) */
export const DELETE = handler(async (_req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const { error } = await supabase.from("entry_folders").delete().eq("id", id);
  if (error) return fail(error.message, 500);
  return json({ ok: true });
});

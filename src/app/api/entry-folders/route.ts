import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import type { EntryFolderRow } from "@/lib/types";

const Body = z.object({ name: z.string().trim().min(1).max(30) });

/** GET /api/entry-folders — 내 기록 폴더 (만든 순서) */
export const GET = handler(async () => {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("entry_folders")
    .select("*")
    .order("created_at", { ascending: true })
    .returns<EntryFolderRow[]>();
  if (error) return fail(error.message, 500);
  return json({ folders: data ?? [] });
});

/** POST /api/entry-folders — 폴더 만들기 */
export const POST = handler(async (req) => {
  const { supabase, user } = await requireUser();
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return fail("폴더 이름은 1~30자로 적어 주세요.");
  const { data, error } = await supabase
    .from("entry_folders")
    .insert({ user_id: user.id, name: parsed.data.name })
    .select("*")
    .single<EntryFolderRow>();
  if (error?.code === "23505") return fail("같은 이름의 폴더가 이미 있어요.", 409);
  if (error || !data) return fail(error?.message ?? "폴더를 만들지 못했어요.", 500);
  return json({ folder: data });
});

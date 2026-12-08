import { handler, requireUser, json, fail } from "@/lib/api-server";
import type { TalkSessionRow } from "@/lib/types";

/** GET /api/talk/[id] — 연습 하나 (대화 포함) */
export const GET = handler(async (_req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const { data } = await supabase.from("talk_sessions").select("*").eq("id", id).maybeSingle<TalkSessionRow>();
  if (!data) return fail("연습을 찾지 못했어요.", 404);
  return json({ session: data });
});

/** DELETE /api/talk/[id] */
export const DELETE = handler(async (_req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const { error } = await supabase.from("talk_sessions").delete().eq("id", id);
  if (error) return fail(error.message, 500);
  return json({ ok: true });
});

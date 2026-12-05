import { handler, requireUser, json } from "@/lib/api-server";
import { dbFail } from "@/lib/dream-api";

/** DELETE /api/dream/logs/[id] */
export const DELETE = handler(async (_req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const { error } = await supabase.from("dream_logs").delete().eq("id", id);
  if (error) return dbFail(error);
  return json({ ok: true });
});

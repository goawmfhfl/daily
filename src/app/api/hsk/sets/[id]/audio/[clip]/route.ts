import { handler, requireUser, fail } from "@/lib/api-server";
import { getClipAudio } from "@/lib/ai/hsk-audio";
import { CLIP_ID } from "@/lib/hsk-listening";
import type { HskSetRow } from "@/lib/types";

export const maxDuration = 60;

/**
 * GET /api/hsk/sets/[id]/audio/[clip] — 듣기 세트 · 말하기 1부분 지문의 문장 음성 (mp3).
 * 세트를 만들 때 미리 저장해 두고, 빠진 것만 여기서 만들어 저장한다. 바뀌지 않으므로 브라우저가 오래 캐시한다.
 */
export const GET = handler(async (_req, { params }) => {
  const { id, clip } = await params;
  if (!CLIP_ID.test(clip)) return fail("없는 음성입니다.", 404);
  const { supabase } = await requireUser();
  const { data: set } = await supabase
    .from("hsk_sets")
    .select("id, user_id, section, script, blanks")
    .eq("id", id)
    .maybeSingle<Pick<HskSetRow, "id" | "user_id" | "section" | "script" | "blanks">>();
  // 듣기 세트, 그리고 말하기 1부분(들려주는 지문)
  if (!set?.script || (set.section !== "listening" && set.section !== "speaking")) return fail("듣기 세트를 찾을 수 없습니다.", 404);

  const buf = await getClipAudio(supabase, { ...set, script: set.script }, clip);
  if (!buf) return fail("없는 음성입니다.", 404);
  return new Response(buf, {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=31536000, immutable" },
  });
});

import { handler, requireUser, fail } from "@/lib/api-server";
import { IMAGE_BUCKET } from "@/lib/ai/hsk-image";
import type { HskSetRow } from "@/lib/types";

/**
 * GET /api/hsk/sets/[id]/image — 쓰기 1부분의 네 칸 그림 · 말하기 2부분의 사진 세 장 (jpeg).
 * 세트를 만들 때 저장해 두고 바뀌지 않으므로 브라우저가 오래 캐시한다.
 */
export const GET = handler(async (_req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const { data: set } = await supabase
    .from("hsk_sets")
    .select("id, section, writing, speaking")
    .eq("id", id)
    .maybeSingle<Pick<HskSetRow, "id" | "section" | "writing" | "speaking">>();
  const path = set?.section === "writing" ? set.writing?.image?.path : set?.section === "speaking" ? set.speaking?.image?.path : null;
  if (!path) return fail("그림이 없는 세트입니다.", 404);

  const { data, error } = await supabase.storage.from(IMAGE_BUCKET).download(path);
  if (error || !data) return fail("그림을 불러오지 못했습니다.", 404);
  return new Response(await data.arrayBuffer(), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable" },
  });
});

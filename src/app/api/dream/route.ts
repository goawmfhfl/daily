import { z } from "zod";
import { handler, requireUser, json } from "@/lib/api-server";
import { loadDream } from "@/lib/dream-server";
import type { DreamData } from "@/lib/types";

/**
 * GET /api/dream — 쓰는 만다라트 판과 그 판의 카테고리·칸(보관 포함)·칸 기록·돌아보기·요인 잇기.
 * 클라이언트가 한 번 받아 두고 지속활동 체크와 이어 진척을 센다. ?board=<id> 면 보관한 판.
 */
export const GET = handler(async (req) => {
  const { supabase } = await requireUser();
  const board = z.string().uuid().safeParse(new URL(req.url).searchParams.get("board"));
  return json<DreamData>(await loadDream(supabase, board.success ? board.data : undefined));
});

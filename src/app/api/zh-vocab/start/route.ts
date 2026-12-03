import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { startFields } from "@/lib/zh-review";
import type { ZhVocabRow } from "@/lib/types";

/** 한 번에 옮길 수 있는 최대 개수 (단어장 전체를 넉넉히 덮는다) */
const MAX_IDS = 1000;

const Body = z.object({
  ids: z.array(z.string().uuid()).min(1).max(MAX_IDS),
  /** 기기 기준 오늘 (외우는 중의 복습 날짜) */
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

/**
 * POST /api/zh-vocab/start — 외우지 않음 단어 여러 개를 한 번에 외우는 중으로 (외우기 시작).
 * 카드 하나의 "외우기 시작"(again)과 같은 값이 된다. 이미 외우기 시작한 단어는 건드리지 않는다.
 */
export const POST = handler(async (req) => {
  const { supabase } = await requireUser();
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  const { ids, today } = parsed.data;

  const { data, error } = await supabase
    .from("zh_vocab")
    .update(startFields(today))
    .in("id", ids)
    // 외우지 않음만 (그사이 다른 기기에서 시험 본 단어는 그대로 둔다)
    .eq("stage", 0)
    .eq("review_count", 0)
    .select("*");
  if (error) return fail(error.message, 500);
  return json({ items: (data ?? []) as ZhVocabRow[] });
});

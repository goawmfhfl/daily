import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { ZH_EXAMPLES_BATCH } from "@/lib/constants";
import { makeClozeExamples, mergeExamples } from "@/lib/ai/zh-examples";
import { hasOpenAI } from "@/lib/openai";
import { needsMoreClozes } from "@/lib/zh-answer";
import type { ZhVocabRow } from "@/lib/types";

/** 단어 몇 개의 예문을 한 번에 만들어 길게는 수십 초 */
export const maxDuration = 120;

const Body = z.object({ ids: z.array(z.string().uuid()).min(1).max(ZH_EXAMPLES_BATCH) });

/**
 * POST /api/zh-vocab/examples — 단어 시험의 빈칸 예문을 더 만들어 카드에 붙인다.
 * 이미 넉넉한 단어는 건너뛴다. 암기 상태와 있던 예문은 그대로 둔다.
 */
export const POST = handler(async (req) => {
  const { supabase } = await requireUser();
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  if (!hasOpenAI()) return fail("OPENAI_API_KEY 가 설정되지 않았습니다.", 503);

  const read = async (ids: string[]) => {
    const { data, error } = await supabase
      .from("zh_vocab")
      .select("id, kind, hanzi, pinyin, meaning, examples")
      .in("id", ids);
    if (error) throw new Error(error.message);
    return (data ?? []) as Pick<ZhVocabRow, "id" | "kind" | "hanzi" | "pinyin" | "meaning" | "examples">[];
  };

  const words = (await read(parsed.data.ids)).filter(needsMoreClozes);
  if (!words.length) return json({ items: [] });
  const made = await makeClozeExamples(words);

  // 만드는 사이 카드를 다시 만들었거나 다른 기기가 먼저 채웠을 수 있어, 지금 값에 붙인다
  const items: Pick<ZhVocabRow, "id" | "examples">[] = [];
  for (const cur of await read(words.map((w) => w.id))) {
    const examples = mergeExamples(cur.hanzi, cur.examples, made.get(cur.id) ?? []);
    if (examples.length > cur.examples.length) {
      const { error } = await supabase.from("zh_vocab").update({ examples }).eq("id", cur.id);
      if (error) return fail(error.message, 500);
    }
    items.push({ id: cur.id, examples });
  }
  return json({ items });
});

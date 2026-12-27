import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { ZH_MAX_INPUT } from "@/lib/constants";
import { correctChinese, type ZhWritingHistory } from "@/lib/ai/zh-writing";
import { hasOpenAI } from "@/lib/openai";
import type { ZhFeedback, ZhWritingRow } from "@/lib/types";

/** 긴 글(400자쯤)은 첨삭과 단어 분절까지 1분 30초쯤 걸린다 */
export const maxDuration = 300;

/** GET /api/zh-writings — 내가 쓴 중국어와 첨삭 목록, 최신순 */
export const GET = handler(async () => {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("zh_writings")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) return fail(error.message, 500);
  return json({ writings: (data ?? []) as ZhWritingRow[] });
});

const Body = z.object({
  body: z.string().trim().min(1).max(ZH_MAX_INPUT),
  /** 하고 싶었던 말 (한국어, 선택) */
  intent_ko: z.string().trim().max(ZH_MAX_INPUT).nullable().optional(),
});

/** 되풀이되는 실수를 찾으려고 함께 보는 지난 글 · 고친 곳 수 */
const HISTORY_WRITINGS = 30;
const HISTORY_CORRECTIONS = 80;

type Supabase = Awaited<ReturnType<typeof requireUser>>["supabase"];

/** 지난 첨삭에서 고친 곳과 추천한 표현. 같은 글을 다시 보낸 것은 되풀이한 실수로 세지 않는다. 못 읽어도 첨삭은 한다 */
async function loadHistory(supabase: Supabase, body: string): Promise<ZhWritingHistory> {
  const { data } = await supabase
    .from("zh_writings")
    .select("feedback")
    .neq("body", body)
    .order("created_at", { ascending: false })
    .limit(HISTORY_WRITINGS)
    .returns<{ feedback: ZhFeedback }[]>();
  const past = (data ?? []).map((w) => w.feedback);
  return {
    corrections: past
      .flatMap((f) => f.corrections)
      .filter((c) => c.kind !== "punctuation")
      .slice(0, HISTORY_CORRECTIONS),
    suggested: [...new Set(past.flatMap((f) => (f.study ?? []).map((s) => s.hanzi)))].slice(0, 60),
  };
}

/** POST /api/zh-writings — 내가 쓴 중국어를 첨삭하고 저장 (첨삭이 실패하면 저장하지 않는다) */
export const POST = handler(async (req) => {
  const { supabase, user } = await requireUser();
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail(`중국어를 1~${ZH_MAX_INPUT}자로 써 주세요.`);
  const { body } = parsed.data;
  const intent_ko = parsed.data.intent_ko || null;
  // 한국어 · 병음을 섞어 써도 되지만, 한국어뿐이면 번역이 맞다
  if (!/[\p{Script=Han}A-Za-z]/u.test(body)) {
    return fail("중국어가 한 글자도 없어요. 아는 단어만이라도 중국어나 병음으로 써 보세요.");
  }
  if (!hasOpenAI()) return fail("OPENAI_API_KEY 가 설정되지 않았습니다.", 503);

  const { feedback, model } = await correctChinese(body, intent_ko, await loadHistory(supabase, body));
  const { data, error } = await supabase
    .from("zh_writings")
    .insert({ user_id: user.id, body, intent_ko, feedback, model })
    .select("*")
    .single<ZhWritingRow>();
  if (error || !data) return fail(error?.message ?? "저장 실패", 500);
  return json({ writing: data });
});

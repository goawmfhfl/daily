import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { buildHskSet } from "@/lib/ai/hsk";
import { prepareAudio } from "@/lib/ai/hsk-audio";
import { IMAGE_BUCKET, panelsPath } from "@/lib/ai/hsk-image";
import { HSK_LEVEL_SPEC, HSK_PARTS, hskSetOpening, type HskLevel, type HskPart } from "@/lib/hsk";
import { HSK_LISTEN_LEVELS, HSK_LISTEN_PARTS } from "@/lib/hsk-listening";
import { HSK_WRITE_LEVELS, HSK_WRITE_PARTS } from "@/lib/hsk-writing";
import { HSK_SPEAK_LEVELS, HSK_SPEAK_PARTS } from "@/lib/hsk-speaking";
import { hasOpenAI } from "@/lib/openai";
import type { HskSetRow } from "@/lib/types";

/** 출제 + 블라인드 검수 (+ 재시도) 에 1~3분 걸릴 수 있다. 듣기 · 말하기 1부분은 음성까지, 쓰기 1부분 · 말하기 2부분은 그림까지 만든다 */
export const maxDuration = 300;

const Body = z.object({
  section: z.enum(["reading", "listening", "writing", "speaking"]).default("reading"),
  level: z.number().int().refine((n) => n in HSK_LEVEL_SPEC, "아직 열지 않은 급수입니다."),
  part: z.number().int().refine((n) => n in HSK_PARTS, "아직 열지 않은 부분입니다.").default(1),
  /** 독해 · 듣기는 주제, 쓰기 · 말하기는 유형 이름 */
  topic: z.string().max(20).nullable().optional(),
  /** 비슷한 문제: 정답으로 꼭 쓸 단어 */
  focus_words: z.array(z.string().max(12)).max(5).optional(),
  /** true 면 바로 풀 세트(꺼낸 것으로 표시), false 면 풀에 쌓기 */
  serve: z.boolean().default(false),
  /** 비슷한 문제로 만들기 (2부분은 단어 대신 같은 주제·형식으로). 지금 화면에서는 쓰지 않는다 */
  similar: z.boolean().optional(),
});

/** POST /api/hsk/generate — 세트를 새로 만든다 */
export const POST = handler(async (req) => {
  const { supabase, user } = await requireUser();
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "입력이 올바르지 않습니다.");
  if (!hasOpenAI()) return fail("OPENAI_API_KEY 가 설정되지 않았습니다.", 503);
  const { section, level, part, topic, focus_words, serve } = parsed.data;
  if (section === "listening" && (!HSK_LISTEN_LEVELS.includes(level) || !(part in HSK_LISTEN_PARTS))) {
    return fail("아직 열지 않은 듣기 급수 · 부분입니다.");
  }
  if (section === "writing" && (!HSK_WRITE_LEVELS.includes(level) || !(part in HSK_WRITE_PARTS))) {
    return fail("아직 열지 않은 쓰기 급수 · 부분입니다.");
  }
  if (section === "speaking" && (!HSK_SPEAK_LEVELS.includes(level) || !(part in HSK_SPEAK_PARTS))) {
    return fail("아직 열지 않은 말하기 급수 · 부분입니다.");
  }
  const began = Date.now();

  // 최근에 낸 지문과 소재가 겹치지 않게 (같은 영역 · 부분에서, 첫 문장으로 알려 준다)
  const { data: recent } = await supabase
    .from("hsk_sets")
    .select("section, level, part, passage, choices, script, writing, speaking")
    .eq("section", section)
    .eq("part", part)
    .order("created_at", { ascending: false })
    .limit(10);

  const built = await buildHskSet({
    section,
    level: level as HskLevel,
    part: part as HskPart,
    topic,
    focusWords: focus_words,
    avoidRecent: ((recent ?? []) as HskSetRow[])
      .map((r) =>
        section === "writing" ? (r.writing?.gist_ko ?? "") : section === "speaking" ? (r.speaking?.gist_ko ?? "") : hskSetOpening(r, 40),
      )
      .filter(Boolean),
  });
  const { image, ...row } = built;

  // 듣기: 풀에 넣기 전에 음성을 미리 만든다 (못 만든 문장은 처음 들을 때 만든다)
  const id = crypto.randomUUID();
  if (row.script) {
    const t0 = Date.now();
    const audio = await prepareAudio(
      supabase,
      { id, user_id: user.id, script: row.script, blanks: row.blanks },
      { deadline: began + 275_000 },
    );
    console.info(`[hsk-audio] ${audio.done}/${audio.total}개 ${Date.now() - t0}ms`);
  }

  // 쓰기 1부분 네 칸 그림 · 말하기 2부분 사진 세 장을 저장한다 (그림 없이는 풀 수 없으니 실패하면 세트도 만들지 않는다)
  if (image && (row.writing?.image || row.speaking?.image)) {
    const path = panelsPath(user.id, id);
    const { error: upErr } = await supabase.storage
      .from(IMAGE_BUCKET)
      .upload(path, new Blob([new Uint8Array(image)], { type: "image/jpeg" }), { contentType: "image/jpeg", upsert: true });
    if (upErr) return fail(`그림을 저장하지 못했습니다: ${upErr.message}`, 500);
    if (row.writing?.image) row.writing = { ...row.writing, image: { ...row.writing.image, path } };
    if (row.speaking?.image) row.speaking = { ...row.speaking, image: { ...row.speaking.image, path } };
  }

  const { data: set, error } = await supabase
    .from("hsk_sets")
    .insert({
      id,
      user_id: user.id,
      ...row,
      origin: focus_words?.length || parsed.data.similar ? "similar" : "pool",
      focus_words: focus_words ?? [],
      served_at: serve ? new Date().toISOString() : null,
    })
    .select("*")
    .single<HskSetRow>();
  if (error || !set) return fail(error?.message ?? "저장하지 못했습니다.", 500);
  return json({ set });
});

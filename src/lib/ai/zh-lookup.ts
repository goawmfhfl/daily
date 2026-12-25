import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { pinyin as toPinyin } from "pinyin-pro";
import { openai, MODELS, reasoning } from "@/lib/openai";
import { isKoreanText } from "@/lib/zh-lang";
import type { ZhLookup } from "@/lib/types";
import { tidyPinyin } from "./zh-pinyin";

/*
 * 드래그한 중국어 바로 풀기: 병음 · 품사 · 문맥 속 뜻 · 문장 해석 (단어장 카드보다 훨씬 가볍게, 1~3초).
 * 병음은 문장 문맥으로 pinyin-pro 가 단다 (多音字를 문맥으로 고른다), AI 는 뜻만.
 */

const LookupSchema = z.object({
  part_of_speech: z.string().describe("품사 한 단어, 한국어(명사·동사·성어 등). 구나 문장이면 빈 문자열"),
  meaning: z.string().describe("이 문맥에서의 뜻, 한국어. 구·문장이면 자연스러운 해석"),
  sentence_ko: z.string().describe("문맥 문장 전체의 한국어 해석. 문맥 문장이 없으면 빈 문자열"),
});

const SYSTEM = `
당신은 한국어 화자를 위한 중국어 사전입니다. 학습자가 글을 읽다가 드래그한 중국어를 바로 풀어 줍니다.
- part_of_speech: 단어·성어면 품사 한 단어(명사, 동사, 형용사, 부사, 양사, 개사, 접속사, 조사, 성어, 관용구). 구·문장이면 빈 문자열.
- meaning: 문맥 문장에서 쓰인 뜻을 한국어로 짧게(2~15자). 흔히 쓰는 다른 뜻이 있으면 "; " 뒤에 하나만 덧붙인다.
  구·문장이면 자연스러운 한국어 해석 한 문장.
- sentence_ko: 문맥 문장 전체를 자연스러운 한국어로 해석한다. 문맥 문장이 없거나 이미 한국어 설명이면 빈 문자열.
- 한국어로만 쓴다. 중국어를 섞지 않는다. 지어낸 뜻을 쓰지 않는다.
`.trim();

/** 문맥 문장 안에서 읽은 병음 (없으면 글만으로) */
function pinyinInContext(text: string, context: string | null) {
  const at = context ? context.indexOf(text) : -1;
  if (context && at >= 0) {
    const all = toPinyin(context, { type: "array" });
    // pinyin-pro 배열은 글자마다 한 칸 (문장부호 포함)
    if (all.length === [...context].length) {
      const from = [...context.slice(0, at)].length;
      return tidyPinyin(all.slice(from, from + [...text].length).join(" "));
    }
  }
  return tidyPinyin(toPinyin(text, { type: "array" }).join(" "));
}

export async function lookupZh(text: string, context: string | null): Promise<ZhLookup> {
  const pinyin = pinyinInContext(text, context);
  const res = await openai().responses.parse({
    model: MODELS.fast,
    ...reasoning(MODELS.fast, "minimal"),
    input: [
      { role: "system", content: SYSTEM },
      { role: "user", content: context ? `[드래그한 글] ${text}\n[문맥 문장] ${context}` : `[드래그한 글] ${text}` },
    ],
    text: { format: zodTextFormat(LookupSchema, "zh_lookup") },
  });
  const out = res.output_parsed;
  if (!out) throw new Error("뜻을 찾지 못했어요.");
  const meaning = out.meaning.trim();
  const pos = out.part_of_speech.trim();
  const sentence = context ? out.sentence_ko.trim() : "";
  return {
    text,
    pinyin,
    part_of_speech: isKoreanText(pos) ? pos : "",
    meaning: isKoreanText(meaning) ? meaning : "",
    sentence_ko: isKoreanText(sentence) ? sentence : "",
  };
}

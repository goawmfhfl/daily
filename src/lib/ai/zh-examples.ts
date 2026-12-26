import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { openai, MODELS, reasoning } from "@/lib/openai";
import type { ZhExample, ZhVocabRow } from "@/lib/types";
import { CLOZE_TARGET, listClozes } from "@/lib/zh-answer";
import { isKoreanText } from "@/lib/zh-lang";
import { verifyPinyin } from "./zh-pinyin";

/* 단어 시험의 빈칸 예문을 여러 개로 늘린다. 스키마·프롬프트는 이 기능 안에서만 쓴다 */

const Schema = z.object({
  items: z.array(
    z.object({
      no: z.number().int().describe("단어 번호"),
      examples: z.array(
        z.object({
          hanzi: z.string().describe("중국어 예문. 단어가 글자 그대로 들어 있다"),
          pinyin: z.string().describe("병음, 성조 기호. 낱말이어도 붙여 쓰지 않고 글자마다 띄어 쓴다 (wǒ men kāi shǐ)"),
          ko: z.string().describe("예문의 한국어 해석. 반드시 한국어로"),
        }),
      ),
    }),
  ),
});

const SYSTEM_PROMPT = `
당신은 한국어 화자를 위한 중국어 선생님입니다. 단어 시험의 빈칸 문제에 쓸 예문을 만듭니다.
학습자가 늘 같은 예문만 보고 답을 외워 버려서, 단어마다 서로 다른 예문이 여러 개 필요합니다.

[입력] 번호 붙은 단어마다 한자, 병음, 뜻, 이미 있는 예문, 새로 만들 개수.

[예문 규칙]
- 단어를 글자 그대로, 끊지 않고 넣는다. 글자를 바꾸거나 사이에 다른 말을 끼우지 않는다. 한 예문에 한 번만 쓴다.
- 적힌 뜻으로 쓴다. 뜻이 여럿이면 뜻마다 고루 나눈다.
- 이미 있는 예문과도, 새 예문끼리도 장면·주어·앞뒤 낱말이 겹치지 않게 한다. 낱말 하나만 바꾼 문장은 안 된다.
  집, 일, 친구, 여행, 건강, 물건 사기, 공부, 날씨처럼 장면을 바꾸고 평서문·의문문·부정문과 문장 속 위치도 섞는다.
- 앞뒤 문맥이 뜻을 받쳐 주어, 그 자리에 이 단어가 들어가는 이유가 분명해야 한다.
- 중국 대륙 사람이 실제로 쓰는 자연스러운 간체자 문장. 8~22자, 나머지 낱말은 HSK 4~5급 안에서 쉽게.
- pinyin: 성조 기호를 쓰고 한 글자마다 공백으로 띄운다(lái bu jí). 낱말끼리 붙여 쓰지 않는다. 문장부호는 뺀다.
  여러 읽기가 있는 글자는 문맥에 맞게 읽는다. 예) 부사 뒤 地 de, 동사 뒤 得 de, 자라다 长 zhǎng, 길다 长 cháng.
- ko: 자연스러운 한국어 해석. 중국어 글자나 병음을 섞지 않는다.
`.trim();

type Word = Pick<ZhVocabRow, "id" | "hanzi" | "pinyin" | "meaning" | "examples">;

/** 비교용: 글자만 남긴 문장 */
const key = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, "");

/**
 * 단어마다 빈칸 예문이 CLOZE_TARGET 개가 되게 새 예문을 만든다 (id → 새 예문).
 * 단어가 그대로 들어 있지 않거나, 해석이 한국어가 아니거나, 있던 예문과 같은 것은 버린다.
 */
export async function makeClozeExamples(words: Word[]): Promise<Map<string, ZhExample[]>> {
  const res = await openai().responses.parse({
    model: MODELS.fast,
    ...reasoning(MODELS.fast, "low"),
    input: [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: words
          .map((w, i) =>
            [
              `${i + 1}. ${w.hanzi} (${w.pinyin})`,
              `뜻: ${w.meaning}`,
              `이미 있는 예문: ${w.examples.map((e) => e.hanzi).join(" / ") || "없음"}`,
              `새로 만들 개수: ${CLOZE_TARGET - listClozes(w.hanzi, w.examples).length}`,
            ].join("\n"),
          )
          .join("\n\n"),
      },
    ],
    text: { format: zodTextFormat(Schema, "zh_cloze_examples") },
  });

  const made = new Map<string, ZhExample[]>();
  for (const { no, examples } of res.output_parsed?.items ?? []) {
    const word = words[no - 1];
    if (!word) continue;
    made.set(
      word.id,
      examples
        .map((e) => {
          const hanzi = e.hanzi.trim();
          return { hanzi, pinyin: verifyPinyin(hanzi, e.pinyin), ko: e.ko.trim() };
        })
        .filter((e) => e.ko && isKoreanText(e.ko) && listClozes(word.hanzi, [e]).length > 0),
    );
  }
  return made;
}

/** 있던 예문 뒤에 새 예문을 붙인다. 같은 문장은 빼고, 빈칸 예문이 CLOZE_TARGET 개가 되면 멈춘다 */
export function mergeExamples(hanzi: string, current: ZhExample[], added: ZhExample[]): ZhExample[] {
  const out = [...current];
  const seen = new Set(current.map((e) => key(e.hanzi)));
  let room = CLOZE_TARGET - listClozes(hanzi, current).length;
  for (const e of added) {
    if (room <= 0) break;
    if (seen.has(key(e.hanzi))) continue;
    seen.add(key(e.hanzi));
    out.push(e);
    room--;
  }
  return out;
}

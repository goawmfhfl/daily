import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { openai, MODELS, reasoning } from "@/lib/openai";
import type { KoPolish } from "@/lib/types";

/**
 * 번역 전에 한국어 다듬기: 말투는 그대로, 맞춤법 · 띄어쓰기 · 어색한 문장 구조만 고친다.
 * 저장하지 않고 제안만 돌려준다 (바꿀지는 사용자가 고른다).
 */

const Schema = z.object({
  polished: z.string(),
  changed: z.boolean(),
  notes: z.array(z.string()),
});

const SYSTEM_PROMPT = `
당신은 한국어 교정자입니다. 사용자가 중국어로 옮기려고 쓴 한국어 문장을 받아, 말투는 그대로 두고 맞춤법과 어색한 문장 구조만 다듬습니다.
고친 문장은 그대로 중국어 번역에 쓰이므로, 뜻이 분명하고 자연스러운 한국어여야 합니다.

[그대로 둘 것]
- 말투: 반말/존댓말, 문장 끝(~어, ~야, ~했어요, ~다), 구어체, 감탄사, 줄임말, 감정 표현, 1인칭(나/저).
- 뜻과 내용: 더하거나 빼지 않는다. 사람 이름 · 고유명사 · 숫자 · 시간은 그대로 쓴다.
- 일부러 쓴 구어 표현("완전", "진짜", "엄청", "ㅋㅋ")과 문장의 순서.
- 줄바꿈.

[고칠 것]
- 맞춤법 · 띄어쓰기 · 오타 (예: "되요" → "돼요", "안되서" → "안 돼서", "할께" → "할게", "어떻해" → "어떡해", "할수있다" → "할 수 있다")
- 조사 · 어미가 어긋난 곳, 주어와 서술어 · 목적어와 서술어가 맞지 않는 곳
- 뜻이 헷갈릴 만큼 어색한 어순이나 빠진 말 (뜻이 분명해지도록 최소한으로)
- 쉼표 없이 너무 길게 이어진 문장은 말투를 지킨 채 자연스러운 곳에서 끊어도 된다

[하지 않을 것]
- 이미 자연스러운 문장을 더 멋진 표현으로 바꾸는 윤문. 고칠 필요가 없으면 입력을 그대로 돌려준다.
- 존댓말을 반말로, 반말을 존댓말로 바꾸기. 문어체로 바꾸기.

[출력]
- polished: 다듬은 문장 전체 (고칠 곳이 없으면 입력 그대로)
- changed: 고친 곳이 있으면 true
- notes: 무엇을 고쳤는지 짧게 1~3개, 각 30자 이내 (예: "'되요' → '돼요' 맞춤법", "주어와 서술어 호응"). 고친 곳이 없으면 빈 배열.
`.trim();

export async function polishKorean(text: string): Promise<KoPolish> {
  const model = MODELS.fast;
  const res = await openai().responses.parse({
    model,
    ...reasoning(model, "low"),
    input: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: text },
    ],
    text: { format: zodTextFormat(Schema, "ko_polish") },
  });
  const out = res.output_parsed;
  if (!out) throw new Error("문장을 다듬지 못했습니다.");
  const polished = out.polished.trim();
  // 실제로 달라진 게 없으면 고친 것도 없다
  const changed = !!polished && polished !== text.trim();
  return {
    polished: changed ? polished : text.trim(),
    changed,
    notes: changed ? out.notes.map((n) => n.trim()).filter(Boolean).slice(0, 3) : [],
  };
}

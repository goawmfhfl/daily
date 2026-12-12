import OpenAI from "openai";

let client: OpenAI | null = null;

export function openai() {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY 가 설정되지 않았습니다.");
  }
  if (!client) client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  return client;
}

/**
 * OpenAI가 종료한 모델 → OpenAI가 권장하는 대체 모델.
 * 환경 변수(.env.local, 배포 설정)에 옛 이름이 남아 있어도 404로 멈추지 않게 여기서 바꿔 부른다.
 * gpt-5 · gpt-5-mini · gpt-5-nano: 2026-12-11 종료 (https://platform.openai.com/docs/deprecations)
 */
const RETIRED: Record<string, string> = {
  "gpt-5": "gpt-6.2-sol",
  "gpt-5-2025-08-07": "gpt-6.2-sol",
  "gpt-5-mini": "gpt-6.1-terra",
  "gpt-5-mini-2025-08-07": "gpt-6.1-terra",
  "gpt-5-nano": "gpt-6-luna",
  "gpt-5-nano-2025-08-07": "gpt-6-luna",
};

function pickModel(value: string | undefined, fallback: string) {
  const model = value?.trim() || fallback;
  return RETIRED[model] ?? model;
}

export const MODELS = {
  fast: pickModel(process.env.OPENAI_MODEL_FAST, "gpt-6.1-terra"),
  report: pickModel(process.env.OPENAI_MODEL_REPORT, "gpt-6.2-sol"),
  embedding: process.env.OPENAI_MODEL_EMBEDDING || "text-embedding-3-small",
};

export type ReasoningEffort = "minimal" | "low" | "medium";

/**
 * 추론 모델(gpt-5·gpt-6·o 계열)에만 reasoning 옵션을 붙인다.
 * 'minimal'은 처음 gpt-5 세 모델만 받고, gpt-6.x는 400으로 거절한다 → 그 밖의 모델에는 'low'로 보낸다.
 * (gpt-6.1-terra는 none/low/medium…, gpt-6.2-sol은 low/medium…만 받는다)
 */
export function reasoning(model: string, effort: ReasoningEffort): { reasoning?: { effort: ReasoningEffort } } {
  if (!/^(gpt-5|gpt-6|o\d)/.test(model)) return {};
  const takesMinimal = /^gpt-5(-mini|-nano)?(-\d{4}-\d{2}-\d{2})?$/.test(model);
  return { reasoning: { effort: effort === "minimal" && !takesMinimal ? "low" : effort } };
}

export function hasOpenAI() {
  return Boolean(process.env.OPENAI_API_KEY);
}

export async function embed(text: string): Promise<number[] | null> {
  if (!hasOpenAI()) return null;
  try {
    const res = await openai().embeddings.create({
      model: MODELS.embedding,
      input: text.slice(0, 8000),
      dimensions: 1536,
    });
    return res.data[0]?.embedding ?? null;
  } catch (e) {
    console.error("[embed] failed", e);
    return null;
  }
}

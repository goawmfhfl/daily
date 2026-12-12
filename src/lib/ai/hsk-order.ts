import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { openai, MODELS, reasoning, type ReasoningEffort } from "@/lib/openai";
import { HSK_LEVEL_SPEC, HSK_TOPICS, type HskLevel } from "@/lib/hsk";
import type { HskBlank, HskChoice } from "@/lib/types";
import type { BuiltSet } from "./hsk";

/*
 * HSK 3.0 5급 독해 2부분 · 단락 배열 (排列顺序)
 * 한 편의 글을 단락 몇 개로 나눠 섞고, 원래 순서대로 맞추게 한다.
 * 교재 유형 01(키워드: 되풀이되는 말 · 这/那/此 + 앞 단락의 말) · 02(문맥: 시간 · 원인→결과 · 포괄→구체)를 세트마다 하나 골라 쓴다.
 * 저장은 2부분 형식을 그대로 쓴다: choices = 섞인 단락(A~E, keywords = 이어 주는 말), blanks = 자리(1~n), answer = 그 자리에 올 단락 번호.
 * 출제 → 형식 검사 → 섞기 → 블라인드 검수(정답 없이 순서를 맞춰 보게) → 하나라도 다르면 새로 쓴다.
 */

const GenSchema = z.object({
  title: z.string(),
  /** 원래 순서대로 */
  paragraphs: z.array(z.object({ text: z.string(), note: z.string(), keywords: z.array(z.string()) })),
  translation_ko: z.string(),
});
type Generated = z.infer<typeof GenSchema>;

const VerifySchema = z.object({
  positions: z.array(
    z.object({
      no: z.number().int(),
      choice: z.number().int(),
      acceptable: z.array(z.number().int()),
      reason: z.string(),
    }),
  ),
});
type VerifyRow = z.infer<typeof VerifySchema>["positions"][number];

const effort = (model: string, e: ReasoningEffort) => reasoning(model, e);

const TIME_BUDGET_MS = 230_000;

function orderSpec(level: HskLevel) {
  const p2 = HSK_LEVEL_SPEC[level].part2;
  if (p2.format !== "order") throw new Error(`HSK ${level}급 2부분은 단락 배열이 아닙니다.`);
  return p2;
}

function genSystem(level: HskLevel) {
  const spec = HSK_LEVEL_SPEC[level];
  const p2 = orderSpec(level);
  const n = p2.paragraphs;
  return `
당신은 HSK ${level}급 독해 문제 출제위원입니다. 한국어 화자를 위한 연습 문제를 새로 만듭니다.
형식: 독해 2부분 단락 배열(排列顺序). 한 편의 글을 단락 ${n}개로 나누고, 수험생은 섞인 단락을 원래 순서대로 맞춥니다.
${spec.guide ? `\n${spec.guide}\n` : ""}
[글]
- 간체자, 중국 대륙 표준어. 단락 정확히 ${n}개, 단락마다 ${p2.length[0]}~${p2.length[1]}자(문장 2~3개).
- 처음부터 끝까지 흐름이 하나인 글. 글의 종류와 배열 단서 유형은 사용자가 정해 준 대로. 실제 기출 지문을 베끼지 말고 새로 쓴다. 사실 관계가 틀린 내용은 쓰지 않는다.
- 순서가 하나로만 정해지게, 아래 두 가지 단서로 단락을 잇는다 (교재 유형 01 · 02):
  [유형 01 키워드로 순서 배열]
  - 한 단락에 나온 특정 표현을 다음 단락이 그대로 쓰거나 같은 화제로 받는다 (예: 앞 단락 「准备好相关材料」 → 다음 단락 「准备好所有材料后」).
  - 대사 这 / 那 / 此 뒤에 앞 단락의 말을 받는다 (这种做法 / 这个问题 / 那位老人 / 此后). 그 말이 대사 없이 처음 나온 단락이 앞이다.
  [유형 02 문맥으로 순서 배열]
  - 시간의 흐름: 과거 → 현재 → 미래, 사건이 일어나는 자연스러운 차례 (小时候 → 长大后 → 成为…后 → 晚年).
  - 원인이 되는 단락 → 결과가 되는 단락.
  - 포괄적인 내용의 단락 → 구체적인 내용의 단락.
  - 첫 단락: 화제를 처음 꺼낸다. 앞 내용을 가리키는 말(这 / 他 / 此外 / 另外 / 因此 / 后来 …)로 시작하지 않는다.
  - 마지막 단락: 결과 · 결론 · 소감 · 덧붙임 (总之 / 可见 / 从此 / 如今 / 另外 …).
  - 어떤 두 단락을 서로 바꿔도 말이 되는 일이 없게 한다. 首先 / 其次 / 最后 같은 번호 표지는 많아야 한 번.
- paragraphs: 원래 순서대로 정확히 ${n}개. text 는 단락 본문(번호나 기호 없이).
- note: 한국어 1~2문장, 교재 해설처럼. 첫 단락이면 무엇을 처음 꺼내서 시작인지, 아니면 바로 앞 단락의 어떤 말을 이 단락의 어떤 말이 받는지 둘 다 「」로 인용한다 (예: "앞 단락의 「准备好相关材料」를 「准备好所有材料后」로 이어받는다."). 단락 기호(A~E)는 쓰지 않는다 (나중에 섞인다). '~다' 평서체.
- keywords: 이 단락에서 앞뒤 단락과 이어 주는 말 1~3개를 단락 본문에서 글자 그대로 (예: 入职手续 / 准备好所有材料后 / 小时候 / 这种精神). 채점 화면에서 형광펜으로 칠한다.
- title: 글 제목(중국어, 짧게).

[번역]
- translation_ko: 올바른 순서로 이은 글 전체의 한국어 번역 (단락 사이는 줄바꿈).

[출력 언어]
- title, paragraphs.text, keywords 는 중국어. note, translation_ko 는 한국어.
`.trim();
}

const VERIFY_SYSTEM = `
당신은 중국어 원어민 교사이자 HSK 문제 검수자입니다. 단락 배열 문제를 정답 없이 받아 실제 수험생처럼 풉니다.
단락은 0번부터 번호가 붙어 섞여 있습니다. 글의 원래 순서를 맞춥니다. 각 단락은 한 자리에만 씁니다.
각 자리(no: 1이 첫 단락)에 대해:
- choice: 그 자리에 올 단락 번호. 자리끼리 같은 단락을 고르지 않는다 (전체가 일대일).
- acceptable: 소거하기 전, 앞뒤 흐름만 보고 그 자리에 올 수 있다고 본 단락 번호 (참고용).
- reason: 한국어 한 문장 (어떤 단서로 판단했는지).
`.trim();

function checkShape(g: Generated, n: number, length: readonly [number, number]): string | null {
  if (g.paragraphs.length !== n) return `단락 ${g.paragraphs.length}개`;
  const texts = g.paragraphs.map((p) => p.text.trim());
  if (texts.some((t) => !t) || new Set(texts).size !== n) return "단락 중복";
  for (const [i, t] of texts.entries()) {
    const len = [...t.replace(/\s+/g, "")].length;
    // 지시보다 조금 짧거나 길어도 받는다
    if (len < length[0] * 0.6 || len > length[1] * 1.6) return `${i + 1}번째 단락 ${len}자`;
  }
  if (!g.title.trim()) return "제목 없음";
  return null;
}

/** 단락을 A~E 로 섞는다 (제자리에 남는 단락은 많아야 하나). blanks[k] = k+1번째 자리 */
function arrange(paragraphs: Generated["paragraphs"]): { choices: HskChoice[]; blanks: HskBlank[] } {
  const n = paragraphs.length;
  let order = paragraphs.map((_, i) => i);
  for (let t = 0; t < 50; t++) {
    const o = paragraphs.map((_, i) => i);
    for (let i = o.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [o[i], o[j]] = [o[j], o[i]];
    }
    order = o;
    if (o.filter((k, i) => k === i).length <= 1) break;
  }
  const choices = order.map((k) => {
    const text = paragraphs[k].text.trim();
    // 본문에 그대로 있는 말만 (칠할 수 있게), 긴 것부터 겹치지 않게
    const keywords = [...new Set(paragraphs[k].keywords.map((w) => w.trim()).filter((w) => w.length >= 2 && text.includes(w)))]
      .sort((a, b) => b.length - a.length)
      .filter((w, i, all) => !all.slice(0, i).some((x) => x.includes(w)))
      .slice(0, 3);
    return { text, note: paragraphs[k].note.trim(), keywords };
  });
  const blanks: HskBlank[] = Array.from({ length: n }, (_, pos) => {
    const idx = order.indexOf(pos);
    return {
      no: pos + 1,
      kind: "order",
      options: [],
      option_notes: [],
      answer: idx,
      explanation: choices[idx].note,
    };
  });
  return { choices, blanks };
}

async function generateOnce(level: HskLevel, topic: string, avoidTitles: string[]) {
  const model = MODELS.report;
  const variants = HSK_LEVEL_SPEC[level].orderVariants;
  const variant = variants?.length ? variants[Math.floor(Math.random() * variants.length)] : "";
  const res = await openai().responses.parse({
    model,
    ...effort(model, "low"),
    input: [
      { role: "system", content: genSystem(level) },
      {
        role: "user",
        content: [
          `주제: ${topic}`,
          variant ? `이번 글의 종류와 배열 단서: ${variant}` : "",
          avoidTitles.length ? `최근 출제한 제목과 겹치지 않게: ${avoidTitles.join(" / ")}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      },
    ],
    text: { format: zodTextFormat(GenSchema, "hsk_order_set") },
  });
  if (!res.output_parsed) throw new Error("출제 결과를 해석하지 못했습니다.");
  return { g: res.output_parsed, model };
}

async function verifyBlind(title: string, choices: HskChoice[]) {
  const model = MODELS.report;
  const res = await openai().responses.parse({
    model,
    ...effort(model, "low"),
    input: [
      { role: "system", content: VERIFY_SYSTEM },
      { role: "user", content: [`제목: ${title}`, "", ...choices.map((c, i) => `${i}) ${c.text}`)].join("\n") },
    ],
    text: { format: zodTextFormat(VerifySchema, "hsk_order_verify") },
  });
  if (!res.output_parsed) throw new Error("검수 결과를 해석하지 못했습니다.");
  return res.output_parsed.positions;
}

/** 검수자가 정답 없이 맞춘 순서가 정답과 자리마다 같아야 통과 */
function failed(blanks: HskBlank[], result: VerifyRow[]) {
  return blanks
    .filter((b) => {
      const v = result.find((r) => r.no === b.no);
      return !v || v.choice !== b.answer;
    })
    .map((b) => b.no);
}

export async function buildOrderSet(opts: {
  level: HskLevel;
  topic?: string | null;
  avoidTitles?: string[];
}): Promise<BuiltSet> {
  const p2 = orderSpec(opts.level);
  const n = p2.paragraphs;
  const topic = opts.topic || HSK_TOPICS[Math.floor(Math.random() * HSK_TOPICS.length)];
  const problems: string[] = [];
  const began = Date.now();
  const left = () => TIME_BUDGET_MS - (Date.now() - began);
  let calls = 0;

  // 순서가 하나로 모이지 않으면 고치기보다 새로 쓰는 편이 빠르다
  for (let attempt = 1; attempt <= 3 && left() > 70_000; attempt++) {
    const t0 = Date.now();
    const { g, model } = await generateOnce(opts.level, topic, opts.avoidTitles ?? []);
    calls++;
    const shape = checkShape(g, n, p2.length);
    if (shape) {
      problems.push(`형식: ${shape}`);
      console.info(`[hsk2o] 출제#${attempt} ${Date.now() - t0}ms, 형식 탈락: ${shape}`);
      continue;
    }
    const { choices, blanks } = arrange(g.paragraphs);
    const t1 = Date.now();
    const result = await verifyBlind(g.title.trim(), choices);
    calls++;
    const bad = failed(blanks, result);
    console.info(`[hsk2o] 출제#${attempt} ${t1 - t0}ms, 검수 ${Date.now() - t1}ms, 걸림 [${bad.join(",")}]`);
    if (bad.length) {
      problems.push(`검수: ${bad.join(",")}번째 자리가 하나로 모이지 않음`);
      continue;
    }
    console.info(`[hsk2o] 완성 ${Date.now() - began}ms, 호출 ${calls}회`);
    return {
      level: opts.level,
      part: 2,
      topic,
      title: g.title.trim(),
      // 자리마다 한 줄: 풀이 화면에서 단락이 차례로 채워진다
      passage: blanks.map((b) => `{{${b.no}}}`).join("\n"),
      translation_ko: g.translation_ko.trim(),
      blanks,
      choices,
      verify: { attempts: calls, result: result.sort((a, b) => a.no - b.no) },
      model,
    };
  }
  throw new Error(`좋은 문제를 만들지 못했습니다. 잠시 뒤 다시 시도하세요. (${problems.join(" / ") || "시간 초과"})`);
}

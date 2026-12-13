import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { openai, MODELS, reasoning, type ReasoningEffort } from "@/lib/openai";
import { HSK_LEVEL_SPEC, HSK_TOPICS, type HskLevel, type HskPart } from "@/lib/hsk";
import type { HskBlank, HskChoice, HskListenScript, HskSection, HskSpeakingTask, HskWritingTask } from "@/lib/types";
import { buildSentenceSet } from "./hsk-sentence";
import { buildReadingSet } from "./hsk-reading";
import { buildOrderSet } from "./hsk-order";
import { buildListeningSet } from "./hsk-listening";
import { buildWritingSet } from "./hsk-writing";
import { buildSpeakingSet } from "./hsk-speaking";

/* ───────── 출제 ───────── */

/** 1부분 빈칸 유형: 어휘(호응·유의어·성어·접속어) + 문장 채우기(5급) */
const BLANK_KINDS = ["collocation", "synonym", "idiom", "connective", "sentence"] as const;

const GenSchema = z.object({
  passage: z.string(),
  translation_ko: z.string(),
  blanks: z.array(
    z.object({
      no: z.number().int(),
      kind: z.enum(BLANK_KINDS),
      options: z.array(z.string()),
      answer: z.number().int(),
      explanation: z.string(),
      option_notes: z.array(z.string()),
    }),
  ),
});
type Generated = z.infer<typeof GenSchema>;

function genSystem(level: HskLevel) {
  const spec = HSK_LEVEL_SPEC[level];
  const sentences = spec.sentenceBlanks;
  const words = spec.blanks - sentences;
  const mid = level === 5;
  return `
당신은 HSK ${level}급 독해 문제 출제위원입니다. 한국어 화자를 위한 연습 문제를 새로 만듭니다.
형식: 지문 1개에 빈칸 ${spec.blanks}개, 빈칸마다 보기 4개 (${sentences ? `어휘 채우기 ${words}개 + 문장 채우기 ${sentences}개` : "选词填空"}).

[지문]
- 간체자, 중국 대륙 표준어. 길이 ${spec.passage[0]}~${spec.passage[1]}자(문장부호 포함).
- 설명문·논설문·이야기 등 HSK ${level}급 독해에 나올 법한 글. 실제 기출 지문을 베끼지 말고 새로 쓴다. 사실 관계가 틀린 내용은 쓰지 않는다.
- 빈칸 자리는 {{1}}, {{2}} … {{${spec.blanks}}} 로 표시한다. 번호 순서대로 각각 정확히 한 번씩. 빈칸 표시 바로 앞뒤에 정답 단어의 일부를 남기지 않는다.${
    sentences
      ? `
- 문장 채우기 빈칸은 쉼표나 마침표로 나뉜 구절(分句) 하나, 또는 짧은 문장 하나가 통째로 들어갈 자리다. 빈칸 앞뒤의 문장부호(，。)는 지문에 그대로 둔다. 글의 맨 처음과 맨 끝은 피하고, 앞뒤에 단서가 있는 가운데에 둔다.`
      : ""
  }
- 어휘는 HSK ${level}급 공식 어휘 범위 안에서 쓴다.
- 글마다 구성을 다르게 한다. '为了{{n}}…' 꼴의 빈칸은 쓰지 않고, 맺음말도 '这个例子说明' 같은 틀로 끝내지 않는다.
- 정답이 세트마다 비슷해지지 않게 减少 / 提高 / 解决 / 调整 같은 아주 흔한 동사는 정답으로 쓰지 않는다.
${spec.guide ? `\n${spec.guide}\n` : ""}
[빈칸과 보기 — 공통]
- 정답은 정확히 하나. 나머지 세 보기는 문법·호응(搭配)·의미·논리 가운데 하나 이상에서 분명히 틀려야 한다. 원어민 교사가 봐도 다른 보기가 들어갈 여지가 없어야 한다.
- 빈칸 주변 문맥만으로 풀 수 있어야 한다. 정답의 단서(호응하는 말, 짝이 되는 연결어, 앞뒤 문장의 논리)가 지문 안에 실제로 있어야 한다.
- answer: 정답 보기 번호 (0~3).
- explanation: 왜 정답인지 한국어 2~3문장. 단서가 되는 빈칸 앞뒤의 말을 「 」로 인용하고, 어떤 호응이나 논리 관계인지 근거를 든다.
- option_notes: 보기 4개 각각에 대해 한국어 한두 문장. "뜻 — 맞거나 틀린 이유" 형식. options 와 같은 순서.
- explanation 과 option_notes 는 '~다'로 끝나는 평서체로 통일한다 ('~입니다' 체를 섞지 않는다).

[어휘 채우기${sentences ? ` — ${words}개` : ""}]
- 한 빈칸의 보기 4개는 같은 품사, 같은 글자 수로 맞춘다 (2자 단어끼리, 4자 성어끼리).${
    mid
      ? `
- 보기는 5급 어휘에서 고른다. 뜻이 서로 다른 단어여도 되고 한 글자를 공유하는 단어여도 된다. 빈칸 앞뒤 말과의 호응으로 하나만 맞아야 한다.
- collocation · synonym 빈칸의 option_notes 뜻 풀이에는 한자 뜻을 짧게 짚어 모르는 단어를 짐작하는 요령이 되게 한다 (예: 吸取 — 吸 빨아들이다 + 取 취하다 → 교훈·경험을 받아들이다). 접속어·부사와 문장 보기에는 붙이지 않는다.`
      : `
- 뜻이 비슷한 유의어나 한 글자를 공유하는 단어로 헷갈리게 만든다.`
  }
- 빈칸 유형을 섞는다: kind
  - collocation: 동사·명사·형용사의 호응 (예: 提高 水平 / 改善 条件 / 采取 措施)${
    mid
      ? `
  - synonym: 뜻이 겹치는 유의어 4개 (经历 / 经验, 及时 / 按时 같은 관계. 예시 단어는 쓰지 말고 지문 문맥에 맞는 새 묶음으로). 뜻만으로는 헷갈리지만 쓰임(호응하는 대상, 문법 기능, 긍정·부정 어감)으로 하나만 맞는다. 나머지 셋은 이 문장에 넣으면 원어민이 바로 어색하다고 느껴야 한다. explanation 에 유의어끼리의 차이를 짚는다.`
      : ""
  }${
    mid
      ? ""
      : `
  - idiom: 4자 성어`
  }
  - connective: 보기 4개 모두 접속어·부사. 빈칸 주변에서 짝으로 쓰이는 말(${mid ? "虽然…但是 / 不仅…而且 / 即使…也 / 既然…就 / 只有…才" : "尽管…却 / 何况 / 反而 / 毕竟"})이나 앞뒤 문장의 논리 관계(전환·인과·점층·조건)로 하나만 맞는다.
  ${spec.kindMix}
${
    sentences
      ? `
[문장 채우기 — ${sentences}개, kind: sentence]
- 빈칸 앞뒤 문장의 논리 관계를 파악해서 푸는 문제. 정답 구절은 빈칸 앞뒤를 자연스럽게 잇고, 다음 흐름 가운데 하나가 분명해야 한다:
  - 원인 → 결과, 조건 → 결과
  - 포괄적 내용 → 구체적 내용 (앞의 일반적인 말을 뒤에서 구체화하거나, 그 반대)
  - 전환 (흔한 생각 → 실제 사실), 점층
- 정답 구절 안이나 빈칸 앞뒤에 짝으로 쓰이는 연결어(因此 / 为此 / 而 / 但是 / 甚至 / 其实 …)나 가리키는 말(这 / 这样 / 其中)을 두어 단서가 되게 한다.
- 보기 4개는 6~16자의 구절. 길이를 서로 비슷하게(가장 긴 것과 짧은 것의 차이 6자 이내) 맞추고, 끝에 문장부호를 붙이지 않는다.
- 네 보기 모두 지문과 같은 화제의 말(지문에 나온 단어를 섞어)로 써서 얼핏 다 그럴듯해 보이게 한다.
- 오답 셋은 넣어 보면 문법은 맞아도 흐름이 분명히 깨져야 한다. 아래 방식을 섞는다:
  - 빈칸 앞이나 뒤 문장의 내용과 모순된다
  - 논리 관계가 맞지 않는다 (결과가 와야 할 자리에 원인, 전환이 와야 할 자리에 같은 방향의 말, 짝이 안 맞는 연결어)
  - 화제와 관련은 있지만 빈칸 앞뒤와 이어지지 않는다 (지문에 근거가 없는 내용)
- 예 (형식만 참고하고 그대로 쓰지 말 것):
  지문 "…很多人以为睡得越多越好。{{2}}，研究发现，每天睡九个小时以上的人，白天反而更容易感到累。…"
  보기: 其实并非如此 (정답: 앞의 흔한 생각을 뒤의 연구 결과로 뒤집는 전환) / 所以要早点儿上床 (인과가 맞지 않음) / 这是一个很好的习惯 (뒤의 「反而…累」와 모순) / 睡眠时间越来越短 (앞뒤 어디에도 근거가 없음)
- option_notes: 보기마다 "한국어 뜻 — 맞거나 틀린 이유". 오답은 지문의 어느 말과 어떻게 어긋나는지까지 쓴다.
`
      : ""
  }
[번역]
- translation_ko: 정답을 채운 지문 전체의 자연스러운 한국어 번역.

[출력 언어]
- passage, options 만 중국어. explanation, option_notes, translation_ko 는 한국어 (중국어 표현은 인용할 때만).
`.trim();
}

/* ───────── 블라인드 검수: 정답을 숨기고 직접 풀게 한다 ───────── */

const VerifySchema = z.object({
  blanks: z.array(
    z.object({
      no: z.number().int(),
      choice: z.number().int(),
      /** 문법·의미상 들어갈 수 있는 보기 전부 */
      acceptable: z.array(z.number().int()),
      reason: z.string(),
    }),
  ),
});
export type VerifyResult = z.infer<typeof VerifySchema>;

const VERIFY_SYSTEM = `
당신은 중국어 원어민 교사이자 HSK 문제 검수자입니다. 빈칸 채우기 문제를 정답 없이 받습니다.
각 빈칸에 대해:
- choice: 가장 알맞은 보기 번호 (0~3).
- acceptable: 문법·호응·의미·문맥상 자연스럽게 들어갈 수 있는 보기 번호를 모두. 조금이라도 원어민이 쓸 만하면 넣는다. 엄격하게 판단한다.
- reason: 한국어 한 문장.
보기가 구절·문장인 빈칸은 빈칸 앞뒤 문장과의 논리 관계(원인→결과, 조건→결과, 포괄→구체, 전환)와 짝이 되는 연결어까지 따져서 판단한다.
`.trim();

/* ───────── 실행 ───────── */

export interface BuiltSet {
  /** 없으면 독해 */
  section?: HskSection;
  level: number;
  part: number;
  topic: string;
  passage: string;
  translation_ko: string;
  blanks: HskBlank[];
  /** 2부분 공용 보기. 1부분은 null */
  choices: HskChoice[] | null;
  /** 듣기 대본 */
  script?: HskListenScript | null;
  /** 쓰기 문제 (제시문 · 모범답안 …) */
  writing?: HskWritingTask | null;
  /** 말하기 문제 (지시문 · 질문 · 모범답변 …) */
  speaking?: HskSpeakingTask | null;
  /** 쓰기 1부분 그림 · 말하기 2부분 사진 (저장 전, DB 에는 넣지 않는다) */
  image?: Buffer;
  verify: { attempts: number; result: VerifyResult["blanks"] };
  model: string;
}

/** 보기 다듬기: 앞뒤 공백, 문장 채우기 보기 끝의 문장부호 */
const cleanOption = (kind: string, o: string) => (kind === "sentence" ? o.trim().replace(/[，。,.；;！!？?、\s]+$/u, "") : o.trim());

/** 보기 4개가 그 유형에 맞는지. 어휘는 같은 글자 수, 문장은 6~16자 안팎으로 길이가 비슷하게 */
function optionsProblem(kind: string, options: string[], notes: string[]): string | null {
  if (options.length !== 4 || notes.length !== 4) return "보기 수";
  const opts = options.map((o) => cleanOption(kind, o));
  if (new Set(opts).size !== 4 || opts.some((o) => !o)) return "보기 중복";
  if (opts.some((o) => o.includes("{{"))) return "보기에 빈칸 표시";
  const lens = opts.map((o) => [...o].length);
  if (kind === "sentence") {
    if (Math.min(...lens) < 5 || Math.max(...lens) > 20) return "문장 보기 길이";
    if (Math.max(...lens) - Math.min(...lens) > 7) return "문장 보기 길이 차이";
  } else if (new Set(lens).size !== 1) return "보기 글자 수";
  return null;
}

/** 형식 검사. 문제가 있으면 이유를, 없으면 null */
function checkShape(g: Generated, blanksWanted: number, sentencesWanted: number): string | null {
  if (g.blanks.length !== blanksWanted) return `빈칸 ${g.blanks.length}개`;
  const markers = [...g.passage.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
  const expected = Array.from({ length: blanksWanted }, (_, i) => i + 1);
  if (markers.join(",") !== expected.join(",")) return `빈칸 표시 ${markers.join(",")}`;
  const sentences = g.blanks.filter((b) => b.kind === "sentence").length;
  if (sentences !== sentencesWanted) return `문장 빈칸 ${sentences}개`;
  for (const [i, b] of g.blanks.entries()) {
    if (b.no !== i + 1) return `빈칸 번호 ${b.no}`;
    const bad = optionsProblem(b.kind, b.options, b.option_notes);
    if (bad) return `${b.no}번 ${bad}`;
    if (!(b.answer >= 0 && b.answer <= 3)) return `${b.no}번 정답 번호`;
  }
  return null;
}

/** 정답 위치가 한쪽에 몰리지 않게 보기를 섞는다 (설명도 같이) */
function shuffleBlank(b: Generated["blanks"][number]): HskBlank {
  const order = [0, 1, 2, 3];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return {
    no: b.no,
    kind: b.kind,
    options: order.map((k) => cleanOption(b.kind, b.options[k])),
    option_notes: order.map((k) => b.option_notes[k].trim()),
    answer: order.indexOf(b.answer),
    explanation: b.explanation.trim(),
  };
}

export const effort = (model: string, e: ReasoningEffort) => reasoning(model, e);

async function generateOnce(level: HskLevel, topic: string, focusWords: string[], avoidRecent: string[]) {
  const model = MODELS.report;
  const { kindVariants: variants, connectiveVariants: connectives, genreVariants: genres } = HSK_LEVEL_SPEC[level];
  const pick = (list: readonly string[]) => list[Math.floor(Math.random() * list.length)];
  const res = await openai().responses.parse({
    model,
    ...effort(model, "low"),
    input: [
      { role: "system", content: genSystem(level) },
      {
        role: "user",
        content: [
          `주제: ${topic}`,
          focusWords.length
            ? `다음 단어를 정답으로 꼭 포함하세요 (각각 한 어휘 빈칸의 정답): ${focusWords.join(", ")}`
            : "",
          avoidRecent.length ? `최근에 낸 지문의 첫 문장 (같은 소재 · 같은 이야기는 피한다): ${avoidRecent.join(" / ")}` : "",
          // 유형이 한쪽으로 쏠리지 않게 세트마다 어휘 빈칸 구성을 골라 준다
          variants?.length ? `이번 세트의 어휘 빈칸 구성: ${pick(variants)}` : "",
          connectives?.length ? `이번 세트의 connective 빈칸 정답은 이 관계의 말로: ${pick(connectives)}` : "",
          genres?.length ? `이번 글의 종류: ${pick(genres)}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      },
    ],
    text: { format: zodTextFormat(GenSchema, "hsk_set") },
  });
  if (!res.output_parsed) throw new Error("출제 결과를 해석하지 못했습니다.");
  return { g: res.output_parsed, model };
}

/** 블라인드 검수. only 를 주면 그 빈칸들만 묻는다 (지문 전체는 문맥으로 준다) */
async function verifyBlind(passage: string, blanks: HskBlank[], only?: number[]) {
  const model = MODELS.report;
  const asked = only ? blanks.filter((b) => only.includes(b.no)) : blanks;
  const problem = [
    passage,
    "",
    only ? `아래 빈칸만 답하세요: ${only.join(", ")}번` : "",
    ...asked.map((b) => `${b.no}. ${b.options.map((o, i) => `${i}) ${o}`).join("  ")}`),
  ]
    .filter((l, i) => l !== "" || i === 1)
    .join("\n");
  const res = await openai().responses.parse({
    model,
    ...effort(model, "low"),
    input: [
      { role: "system", content: VERIFY_SYSTEM },
      { role: "user", content: problem },
    ],
    text: { format: zodTextFormat(VerifySchema, "hsk_verify") },
  });
  if (!res.output_parsed) throw new Error("검수 결과를 해석하지 못했습니다.");
  return res.output_parsed.blanks;
}

/** 검수에서 정답이 하나로 모이지 않은 빈칸 번호 */
function failedBlanks(blanks: HskBlank[], result: VerifyResult["blanks"], only?: number[]) {
  return blanks
    .filter((b) => !only || only.includes(b.no))
    .filter((b) => {
      const v = result.find((r) => r.no === b.no);
      return !v || v.choice !== b.answer || v.acceptable.some((a) => a !== b.answer);
    })
    .map((b) => b.no);
}

/* ───────── 고치기: 걸린 빈칸의 보기만 다시 만든다 ───────── */

const RepairSchema = z.object({
  blanks: z.array(
    z.object({
      no: z.number().int(),
      kind: z.enum(BLANK_KINDS),
      options: z.array(z.string()),
      answer: z.number().int(),
      explanation: z.string(),
      option_notes: z.array(z.string()),
    }),
  ),
});

async function repairBlanks(level: HskLevel, passage: string, blanks: HskBlank[], result: VerifyResult["blanks"], nos: number[]) {
  const model = MODELS.report;
  const feedback = nos
    .map((no) => {
      const b = blanks.find((x) => x.no === no)!;
      const v = result.find((r) => r.no === no);
      const also = v ? v.acceptable.filter((a) => a !== b.answer).map((a) => b.options[a]) : [];
      return [
        `${no}번 — 정답: ${b.options[b.answer]} / 보기: ${b.options.join(", ")}`,
        v && v.choice !== b.answer ? `  검수자는 ${b.options[v.choice]}를 골랐음.` : "",
        also.length ? `  검수자가 함께 가능하다고 본 보기: ${also.join(", ")}` : "",
        v ? `  검수 의견: ${v.reason}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n");
  const res = await openai().responses.parse({
    model,
    ...effort(model, "low"),
    input: [
      { role: "system", content: genSystem(level) },
      {
        role: "user",
        content: [
          "아래 지문의 일부 빈칸이 검수에서 정답이 하나로 모이지 않았습니다. 지문은 그대로 두고, 지적된 빈칸의 보기만 다시 만드세요.",
          "- 정답 단어는 문맥에 확실히 맞으면 그대로 두고, 애매하면 더 분명한 단어로 바꾼다.",
          "- 오답 보기는 같은 품사·같은 글자 수·비슷한 모양을 유지하되, 이 문맥에서는 호응·의미·논리상 분명히 들어갈 수 없는 단어로 고른다. 검수자가 가능하다고 본 단어는 빼고 다른 단어로.",
          "- 문장 채우기(kind: sentence) 빈칸은 kind 를 그대로 두고, 비슷한 길이의 구절 4개로 다시 만든다. 오답은 빈칸 앞뒤 문장과 모순되거나 논리 관계가 어긋나서 분명히 들어갈 수 없어야 한다.",
          "- 지적된 빈칸만 blanks 에 담는다.",
          "",
          "[지문]",
          passage,
          "",
          "[검수 결과]",
          feedback,
        ].join("\n"),
      },
    ],
    text: { format: zodTextFormat(RepairSchema, "hsk_repair") },
  });
  const out = res.output_parsed?.blanks ?? [];
  // 형식이 맞는 것만 받아들인다. 유형은 원래 빈칸 것을 그대로 쓴다 (문장 빈칸 수가 바뀌지 않게)
  return out
    .filter((b) => nos.includes(b.no))
    .map((b) => ({ ...b, kind: blanks.find((x) => x.no === b.no)!.kind as Generated["blanks"][number]["kind"] }))
    .filter((b) => !optionsProblem(b.kind, b.options, b.option_notes) && b.answer >= 0 && b.answer <= 3);
}

/** 생성 한 건에 쓸 수 있는 시간 (서버 제한 300초 안에서 여유를 둔다) */
export const TIME_BUDGET_MS = 230_000;

/**
 * 세트 하나를 만든다: 출제 → 형식 검사 → 보기 섞기 → 블라인드 검수.
 * 검수에 걸린 빈칸은 버리지 않고 그 빈칸의 보기만 고쳐서 다시 검수한다 (최대 2번).
 * 그래도 안 되거나 형식이 틀리면 새로 출제한다. 시간 예산을 넘기면 멈춘다.
 */
export async function buildHskSet(opts: {
  section?: HskSection;
  level: HskLevel;
  part: HskPart;
  topic?: string | null;
  focusWords?: string[];
  avoidRecent?: string[];
}): Promise<BuiltSet> {
  if (opts.section === "writing") return buildWritingSet(opts);
  if (opts.section === "speaking") return buildSpeakingSet(opts);
  if (opts.section === "listening") return buildListeningSet(opts);
  if (opts.part === 3) return buildReadingSet(opts);
  if (opts.part === 2) {
    return HSK_LEVEL_SPEC[opts.level].part2.format === "order" ? buildOrderSet(opts) : buildSentenceSet(opts);
  }
  return buildWordSet(opts);
}

/** 1부분: 단어 빈칸 */
async function buildWordSet(opts: {
  level: HskLevel;
  topic?: string | null;
  focusWords?: string[];
  avoidRecent?: string[];
}): Promise<BuiltSet> {
  const spec = HSK_LEVEL_SPEC[opts.level];
  const topic = opts.topic || HSK_TOPICS[Math.floor(Math.random() * HSK_TOPICS.length)];
  const problems: string[] = [];
  const began = Date.now();
  const left = () => TIME_BUDGET_MS - (Date.now() - began);
  let calls = 0;

  for (let attempt = 1; attempt <= 2 && left() > 90_000; attempt++) {
    const t0 = Date.now();
    const { g, model } = await generateOnce(opts.level, topic, opts.focusWords ?? [], opts.avoidRecent ?? []);
    calls++;
    const shape = checkShape(g, spec.blanks, spec.sentenceBlanks);
    if (shape) {
      problems.push(`형식: ${shape}`);
      console.info(`[hsk] 출제#${attempt} ${Date.now() - t0}ms, 형식 탈락: ${shape}`);
      continue;
    }
    let blanks = g.blanks.map(shuffleBlank);
    const t1 = Date.now();
    let result = await verifyBlind(g.passage, blanks);
    calls++;
    let bad = failedBlanks(blanks, result);
    console.info(`[hsk] 출제#${attempt} ${t1 - t0}ms, 검수 ${Date.now() - t1}ms, 걸림 [${bad.join(",")}]`);

    for (let round = 1; bad.length && round <= 2 && left() > 45_000; round++) {
      const t2 = Date.now();
      const fixed = await repairBlanks(opts.level, g.passage, blanks, result, bad).catch(() => []);
      calls++;
      if (!fixed.length) break;
      blanks = blanks.map((b) => {
        const f = fixed.find((x) => x.no === b.no);
        return f ? shuffleBlank({ ...f, no: b.no }) : b;
      });
      const recheck = await verifyBlind(g.passage, blanks, bad);
      calls++;
      result = [...result.filter((r) => !bad.includes(r.no)), ...recheck];
      bad = failedBlanks(blanks, result);
      console.info(`[hsk]  고치기#${round} ${Date.now() - t2}ms, 걸림 [${bad.join(",")}]`);
    }

    if (bad.length) {
      problems.push(`검수: ${bad.join(",")}번 정답이 하나로 모이지 않음`);
      continue;
    }
    console.info(`[hsk] 완성 ${Date.now() - began}ms, 호출 ${calls}회`);
    return {
      level: opts.level,
      part: 1,
      topic,
      passage: g.passage.trim(),
      translation_ko: g.translation_ko.trim(),
      blanks,
      choices: null,
      verify: { attempts: calls, result: result.sort((a, b) => a.no - b.no) },
      model,
    };
  }
  throw new Error(`좋은 문제를 만들지 못했습니다. 잠시 뒤 다시 시도하세요. (${problems.join(" / ") || "시간 초과"})`);
}

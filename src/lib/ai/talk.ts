import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { openai, MODELS } from "@/lib/openai";
import { TALK_LEVEL_META, hanCount, talkStats, userMessages } from "@/lib/talk";
import type {
  TalkAiMessage,
  TalkCorrection,
  TalkExpression,
  TalkFeedback,
  TalkFix,
  TalkLevel,
  TalkMessage,
  TalkScenario,
  TalkSessionRow,
  TalkWord,
} from "@/lib/types";
import { isKoreanText } from "@/lib/zh-lang";
import { joinSegmentsPinyin, verifyPinyin, verifySegments } from "./zh-pinyin";

/*
 * 중국어 회화 롤플레잉: 상황·첫 말 만들기, 상대 답, 힌트, 피드백.
 * 스키마·프롬프트는 이 기능 안에서만 쓰므로 함께 둔다 (Structured Outputs strict).
 * 프롬프트는 고정 부분(역할·장면)을 앞에 두어 같은 연습 안에서는 접두사 캐시가 걸리게 한다.
 */

type Effort = "minimal" | "low" | "medium";

function reasoning(model: string, effort: Effort) {
  return model.startsWith("gpt-5") || model.startsWith("o") ? { reasoning: { effort } } : {};
}

const KO = "반드시 한국어로.";

const Segment = z.object({
  hanzi: z.string(),
  pinyin: z.string().describe("성조 기호, 글자마다 한 음절 공백 구분. 문장부호는 그 기호 그대로"),
  ko: z.string().describe(`이 단어의 짧은 뜻. ${KO} 문장부호는 빈 문자열`),
});

const Line = z.object({
  hanzi: z.string().describe("상대가 하는 말 (간체자, 중국어 문장부호)"),
  segments: z.array(Segment).describe("hanzi 를 단어(词) 단위로 순서대로. 이어 붙이면 hanzi 와 글자 하나까지 같아야 한다"),
  ko: z.string().describe(`hanzi 를 그대로 옮긴 자연스러운 한국어 번역 (설명·요약이 아니라 그 말 자체). ${KO}`),
});

const Expression = z.object({
  hanzi: z.string().describe("중국어 문장 (간체자, 중국어 문장부호)"),
  pinyin: z.string().describe("성조 기호, 글자마다 한 음절 공백 구분"),
  ko: z.string().describe(`그 말의 뜻을 옮긴 한국어 번역. 발음을 한글로 적지 않는다(예: 我有预订 → "예약했어요"). ${KO}`),
});

const LEVEL_RULES: Record<TalkLevel, string> = {
  beginner:
    "HSK 1~2급 어휘만 쓴다. 한 번에 1~2문장, 문장마다 12자 안팎. 기본 어순, 성어·복잡한 보어·긴 수식은 쓰지 않는다. 질문은 예/아니오나 둘 중 고르기처럼 답하기 쉽게 한다.",
  intermediate:
    "HSK 3~4급 어휘 중심. 한 번에 1~3문장. 일상 구어(吧·呢·啊·嘛), 흔한 결과보어·방향보어, 자연스러운 생략을 쓴다.",
  advanced:
    "어휘 제한 없음. 원어민이 그 상황에서 실제로 하는 말투와 속도로, 어울리면 관용 표현·줄임말도 쓴다. 한 번에 1~3문장.",
};

const LINE_RULES = `
[말 한 마디의 출력 형식: hanzi · segments · ko]
- hanzi: 그 말 전체. 간체자, 중국어 문장부호(，。？！), 띄어쓰기 없음.
- segments: hanzi 를 사전에 실리는 단어(词) 단위로 처음부터 끝까지 순서대로 나눈다. 문장부호도 따로 한 segment. 모든 segments 의 hanzi 를 이어 붙이면 hanzi 와 글자 하나까지 같아야 한다.
  두 글자 이상 단어는 한 덩어리로(欢迎 / 光临 / 请问 / 什么). 각 segment 의 pinyin 은 글자마다 한 음절, ko 는 그 단어의 짧은 한국어 뜻(문장부호는 빈 문자열).
- ko: hanzi 를 그대로 옮긴 한국어 번역. 한국어 띄어쓰기를 지킨다. 상황 설명이나 의도 설명을 쓰지 않는다. 예) 欢迎光临，请问要点什么？ → 어서 오세요, 무엇을 드릴까요?
`.trim();

function scenarioBlock(s: TalkScenario, level: TalkLevel) {
  const meta = TALK_LEVEL_META[level];
  return [
    `[상황] ${s.title}`,
    `[장면] ${s.setting}`,
    `[상대 역할(AI)] ${s.ai_role} (${s.ai_gender === "male" ? "남성" : "여성"})`,
    `[학습자 역할] ${s.user_role}`,
    `[학습자 미션]`,
    ...s.goals.map((g, i) => `  ${i}. ${g}`),
    s.target_words.length ? `[학습자가 써 보려는 단어] ${s.target_words.map((w) => `${w.hanzi}(${w.meaning})`).join(", ")}` : "",
    `[난이도] ${meta.label} (${meta.hsk}): ${LEVEL_RULES[level]}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** 한자 사이의 공백은 뺀다 (중국어는 띄어 쓰지 않는다) */
const squeeze = (t: string) => t.replace(/\s+/g, (m, i: number, all: string) => {
  const a = all[i - 1] ?? "";
  const b = all[i + m.length] ?? "";
  return /[A-Za-z0-9]/.test(a) && /[A-Za-z0-9]/.test(b) ? " " : "";
}).trim();

const isPunct = (ch: string) => !/[\p{Script=Han}A-Za-z0-9]/u.test(ch);

/**
 * 가벼운 모델은 분절에서 문장부호(특히 끝의 。？)를 빠뜨리곤 한다.
 * 원문을 따라가며 빠진 문장부호만 끼워 넣는다. 글자가 어긋나면 손대지 않는다 (verifySegments 가 글자 단위로 나눈다).
 */
function repairSegments<T extends { hanzi: string; pinyin: string; ko: string }>(hanzi: string, segs: T[]) {
  const out: { hanzi: string; pinyin: string; ko: string }[] = [];
  let pos = 0;
  for (const g of segs) {
    while (pos < hanzi.length && !hanzi.startsWith(g.hanzi, pos) && isPunct(hanzi[pos])) {
      out.push({ hanzi: hanzi[pos], pinyin: hanzi[pos], ko: "" });
      pos += 1;
    }
    if (!hanzi.startsWith(g.hanzi, pos)) return segs;
    out.push(g);
    pos += g.hanzi.length;
  }
  while (pos < hanzi.length && isPunct(hanzi[pos])) {
    out.push({ hanzi: hanzi[pos], pinyin: hanzi[pos], ko: "" });
    pos += 1;
  }
  return pos === hanzi.length ? out : segs;
}

function tidyLine(raw: z.infer<typeof Line>, at: string): TalkAiMessage {
  const hanzi = squeeze(raw.hanzi);
  const segs = repairSegments(
    hanzi,
    raw.segments.map((g) => ({ ...g, hanzi: squeeze(g.hanzi) })).filter((g) => g.hanzi),
  );
  if (segs.map((g) => g.hanzi).join("") !== hanzi) {
    console.info(`[talk] 분절이 원문과 다름: "${hanzi}" ← ${JSON.stringify(segs.map((g) => g.hanzi))}`);
  }
  const segments = verifySegments(hanzi, segs);
  return { role: "ai", hanzi, pinyin: joinSegmentsPinyin(segments), segments, ko: raw.ko.trim(), at };
}

function tidyExpression(e: z.infer<typeof Expression>): TalkExpression {
  const hanzi = squeeze(e.hanzi);
  return { hanzi, pinyin: verifyPinyin(hanzi, e.pinyin), ko: e.ko.trim() };
}

/* ───────────────────────── 시작: 상황 · 첫 말 · 표현 ───────────────────────── */

const OPENING_LINE_RULES = `
[첫 말 opening]
- 상대 역할로서 장면에 맞게 먼저 말을 건다. 인사와 함께 학습자가 바로 대답할 수 있는 질문 하나로 끝낸다.
- 난이도 규칙을 지킨다.
${LINE_RULES}
`.trim();

const EXPRESSION_RULES = `
[미리 보는 표현 expressions] 5개
- 이 상황에서 학습자(손님·여행자 등 학습자 역할)가 미션을 하려면 말해야 할 핵심 문장·표현. 학습자 입장의 말이어야 한다(상대 역할의 말이 아님).
- 난이도에 맞춘다. 미션 순서대로, 서로 겹치지 않게. 가게·사람 이름 같은 고유명사는 지어내지 않는다.
- 한 문장으로 짧게. 고급이어도 25자 안팎을 넘기지 않는다 (외워서 바로 말할 수 있게).
- 써 보려는 단어가 있으면 그 단어를 쓴 표현을 우선한다.
- hanzi 는 띄어쓰기 없이 중국어 문장부호로 끝맺는다. pinyin 은 글자마다 한 음절.
- ko 는 그 말의 뜻을 옮긴 한국어 번역이다. 중국어 발음을 한글로 적은 것(워 여우 …)이 아니다. 예) 我有预订。 → 예약했어요.
`.trim();

const OpeningSchema = z.object({ opening: Line });
const ExpressionsSchema = z.object({ expressions: z.array(Expression) });

const ScenarioSchema = z.object({
  title: z.string().describe(`상황 제목 15자 이내 (예: 중고폰 직거래하기). ${KO}`),
  setting: z.string().describe(`장면 설명 2~3문장, 2인칭("당신은 …" 생략 가능). ${KO}`),
  ai_role: z.string().describe(`상대 역할. 괄호·마침표 없는 짧은 명사구, 띄어쓰기는 평소처럼 (예: 중고폰 판매자). ${KO}`),
  user_role: z.string().describe(`장면 속 학습자의 역할. 괄호·마침표 없는 짧은 명사구 (예: 구매자, 여행객). "학습자"라고 쓰지 않는다. ${KO}`),
  ai_gender: z.enum(["female", "male"]),
  goals: z.array(z.string()).describe(`학습자 미션 3개. "~하기" 꼴의 한국어 (예: 가격 흥정하기). ${KO}`),
});

export interface TalkStart {
  scenario: TalkScenario;
  opening: TalkAiMessage;
  expressions: TalkExpression[];
  model: string;
}

/** 상황이 정해지면 첫 말과 표현을 만든다 (둘을 나란히 만들어 기다림을 줄인다) */
export async function startPreset(scenario: TalkScenario, level: TalkLevel): Promise<TalkStart> {
  const model = MODELS.fast;
  const base = `당신은 한국어 화자를 위한 중국어 회화 연습에서 상대역을 맡습니다. 중국어는 간체자, 중국 대륙 표준어 구어입니다.\n\n${scenarioBlock(scenario, level)}`;
  const [a, b] = await Promise.all([
    openai().responses.parse({
      model,
      ...reasoning(model, "minimal"),
      input: [
        { role: "system", content: `${base}\n\n${OPENING_LINE_RULES}` },
        { role: "user", content: "첫 말을 만들어 주세요." },
      ],
      text: { format: zodTextFormat(OpeningSchema, "talk_opening") },
    }),
    openai().responses.parse({
      model,
      ...reasoning(model, "minimal"),
      input: [
        { role: "system", content: `${base}\n\n${EXPRESSION_RULES}` },
        { role: "user", content: "미리 보는 표현을 만들어 주세요." },
      ],
      text: { format: zodTextFormat(ExpressionsSchema, "talk_expressions") },
    }),
  ]);
  const opening = a.output_parsed?.opening;
  if (!opening) throw new Error("대화를 시작하지 못했어요. 다시 시도해 주세요.");
  return {
    scenario,
    opening: await ensureKorean(tidyLine(opening, new Date().toISOString())),
    expressions: (b.output_parsed?.expressions ?? []).slice(0, 5).map(tidyExpression),
    model,
  };
}

/**
 * 직접 받는 상황: 원하는 장면(없으면 AI가 고름)·써 볼 단어로 상황을 먼저 만들고(한국어),
 * 그다음 첫 말과 표현을 나란히 만든다. 한 번에 다 만들게 하면 느리고 상황 설명이 중국어로 새기 쉽다.
 */
export async function startCustom(
  level: TalkLevel,
  theme: string | null,
  words: TalkWord[],
  avoid: string[],
): Promise<TalkStart> {
  const model = MODELS.fast;
  const meta = TALK_LEVEL_META[level];
  const system = `
당신은 한국어 화자를 위한 중국어 회화 연습 상황을 만듭니다. 학습자는 이 상황에서 AI 상대역과 중국어로 대화하게 됩니다.

[상황 만들기]
- 중국(대륙)에서 실제로 겪을 법한 구체적인 장면 하나. 장소·시간·이유가 드러나게 2~3문장.
- 상대 역할은 그 장면의 사람 한 명(AI가 연기), 학습자 역할은 그 장면 속 사람(손님, 지원자, 이웃 등).
- 미션 3개: 대화 안에서 학습자가 직접 해내야 하는 일. 짧고 구체적으로(예: "크기와 온도 말하기"), 순서대로 자연스럽게 이어지게.
- 난이도 ${meta.label} (${meta.hsk})에 맞는 장면과 미션. 입문이면 단순한 일상 장면.
- 학습자가 원하는 장면이 있으면 그것을 따른다. 없으면 일상·여행·사람·일 중에서 고르되 흔한 카페 주문·택시 같은 장면 말고 조금 새로운 것.
- 써 보려는 단어가 있으면, 학습자가 그 단어들을 자연스럽게 말하게 되는 장면과 미션으로 만든다. 단어끼리 어울리지 않으면 억지로 엮지 말고, 실제로 그 말들이 오갈 법한 대화 주제를 고른다.
- 학습자에게 위험하거나 불쾌한 장면, 실존 인물은 쓰지 않는다.

[출력]
- 모든 칸을 한국어로 쓴다. 이 단계에서는 중국어 문장을 쓰지 않는다.
- ai_role · user_role 은 사람을 가리키는 짧은 명사구(예: 중고폰 판매자 / 구매자). 설명·지시문·괄호를 쓰지 않는다.
`.trim();

  const ask = (feedback?: string) =>
    openai().responses.parse({
      model,
      ...reasoning(model, "low"),
      input: [
        { role: "system", content: system },
        {
          role: "user",
          content: [
            theme ? `원하는 장면: ${theme}` : "원하는 장면: 없음 (알아서 골라 주세요)",
            words.length ? `써 보려는 단어: ${words.map((w) => `${w.hanzi}(${w.meaning})`).join(", ")}` : "",
            avoid.length ? `최근에 한 상황(겹치지 않게): ${avoid.join(", ")}` : "",
            feedback ?? "",
          ]
            .filter(Boolean)
            .join("\n"),
        },
      ],
      text: { format: zodTextFormat(ScenarioSchema, "talk_scenario") },
    });

  // 상황 설명이 한국어가 아니거나 역할이 설명문처럼 길면 한 번 더 만든다
  const bad = (o: z.infer<typeof ScenarioSchema>) =>
    [o.title, o.setting, o.ai_role, o.user_role, ...o.goals].some((t) => !t.trim() || !isKoreanText(t)) ||
    o.ai_role.length > 20 ||
    o.user_role.length > 20 ||
    o.goals.length < 3;
  let out = (await ask()).output_parsed;
  if (out && bad(out)) {
    console.info("[talk] 상황이 형식에 맞지 않아 다시 만든다", out.title, out.ai_role);
    out =
      (await ask("직전 결과가 형식에 맞지 않았습니다(한국어가 아니거나 역할이 너무 김). 모든 칸을 한국어로, 역할은 짧은 명사구로 쓰세요."))
        .output_parsed ?? out;
  }
  if (!out) throw new Error("상황을 만들지 못했어요. 다시 시도해 주세요.");

  const role = (t: string) => t.replace(/\(.*?\)|[.。]$/g, "").trim();
  const scenario: TalkScenario = {
    title: out.title.trim(),
    setting: out.setting.trim(),
    ai_role: role(out.ai_role),
    user_role: role(out.user_role),
    ai_gender: out.ai_gender,
    goals: out.goals.map((g) => g.trim()).filter(Boolean).slice(0, 3),
    target_words: words,
  };
  return startPreset(scenario, level);
}

/* ───────────────────────── 대화: 상대 답 ───────────────────────── */

function roleSystem(s: TalkScenario, level: TalkLevel) {
  return `
당신은 한국어 화자의 중국어 회화 연습에서 상대역을 연기합니다. 학습자와 실제 그 장면 속 사람처럼 대화합니다.
중국어는 간체자, 중국 대륙 표준어 구어입니다.

${scenarioBlock(s, level)}

[reply: 상대의 다음 말]
${LINE_RULES}
- 언제나 상대 역할로서, 중국어로만 말한다. 역할에서 벗어나 선생님처럼 가르치거나 칭찬·문법 설명을 하지 않는다.
- 학습자 말에 실제 사람처럼 자연스럽게 반응하고, 대화가 이어지게 대개 질문 하나로 끝낸다.
- 아직 이루지 않은 미션 쪽으로 자연스럽게 이끈다(예: 결제가 남았으면 "怎么付？"). 미션을 대신 해 주지는 않는다.
- 미션은 학습자가 할 말이다. 학습자가 물어야 할 것을 상대가 먼저 묻거나 답을 미리 말하지 않는다.
  예) 미션이 "조식 시간 묻기"면 "早餐几点？"라고 묻거나 "早餐七点开始"라고 먼저 말하지 말고, "还有什么需要吗？"처럼 말할 기회를 준다.
- 중급·고급이면 장면에 어울리는 작은 변수(품절, 다른 선택지 제안 등)를 가끔 넣어도 된다.
- 학습자 말이 알아듣기 어려우면 그 장면의 사람처럼 짧게 되묻는다(不好意思，您说什么？).
- 학습자가 한국어로 말하면, 그 뜻을 알아들은 것으로 치고 중국어로 이어서 답한다.
- 난이도 규칙을 반드시 지킨다. 길게 말하지 않는다.
- 상대를 불쾌하게 하거나 위험한 방향으로 흐르면 그 장면의 사람답게 정중히 화제를 돌린다.
`.trim();
}

/** 학습자의 방금 말 살피기: 고칠 말 · 이룬 미션 · 대화가 끝났는지 (상대 답과 나란히 만든다) */
function assessSystem(s: TalkScenario, level: TalkLevel) {
  return `
당신은 한국어 화자의 중국어 회화 연습을 지켜보는 선생님입니다. 롤플레잉 대화에서 학습자의 마지막 말을 살핍니다.
중국어는 간체자, 중국 대륙 표준어 구어 기준입니다.

${scenarioBlock(s, level)}

[fix: 학습자의 마지막 말 고치기]
- 다음 중 하나면 고친다: 문법·어휘·어순·양사 오류가 있다 / 병음 입력기로 소리가 같거나 비슷한 다른 글자를 골랐다(예: 再→在) / 뜻은 통해도 원어민이 그렇게 말하지 않는다 / 한국어로 말했다(한국어가 조금이라도 섞였다).
  hanzi = 학습자의 뜻을 살린 자연스러운 중국어 한 문장(난이도에 맞게), pinyin = 소문자로 성조 기호를 붙여 글자마다 한 음절, note = 무엇이 달라졌는지 한국어 한 줄(40자 이내).
  note 는 반드시 한국어다. 예) "'在来' 대신 '再来': 再는 '한 번 더'예요." / 한국어로 말했으면 "중국어로는 이렇게 말해요".
- 자연스럽고 맞는 중국어면 null. 문장부호·띄어쓰기 같은 사소한 것은 고치지 않는다.

[goals_done]
- 대화 처음부터 지금까지 학습자가 중국어로 말해서 해낸 미션 번호 전부(누적). 마지막 말까지 포함해서 본다.
- 오류가 있어도 뜻이 통했으면 이룬 것이다. 미션 하나를 여러 말에 걸쳐 해냈어도 이룬 것이다.
- 한국어로만 말한 것, 상대가 대신 말해 준 것, 아직 말하지 않은 것은 넣지 않는다.

[ended]
- 학습자의 마지막 말이 작별·감사 인사로 장면을 끝맺는 말이면 true. 그 외에는 false.
`.trim();
}

const ReplySchema = z.object({ reply: Line });

const AssessSchema = z.object({
  fix: z
    .object({
      hanzi: z.string(),
      pinyin: z.string().describe("소문자 병음, 성조 기호, 글자마다 한 음절"),
      note: z.string().describe(`무엇이 달라졌는지 한국어 한 줄. 중국어 문장으로 쓰지 않는다. ${KO}`),
    })
    .nullable(),
  goals_done: z.array(z.number().int()),
  ended: z.boolean(),
});

function historyInput(messages: TalkMessage[]) {
  return messages.map((m) =>
    m.role === "ai"
      ? { role: "assistant" as const, content: m.hanzi }
      : { role: "user" as const, content: m.text },
  );
}

/** 선생님이 읽을 대화 (학습자 말에 번호) */
function numbered(messages: TalkMessage[]) {
  let u = 0;
  return messages
    .map((m) => (m.role === "ai" ? `[상대] ${m.hanzi}` : `[학습자 ${++u}] ${m.text}`))
    .join("\n");
}

/** 가벼운 모델이 해석(ko)을 중국어로 쓰거나 띄어쓰기를 빼먹는 일이 있어, 그러면 따로 옮긴다 */
async function ensureKorean(line: TalkAiMessage): Promise<TalkAiMessage> {
  // 한국어이고 띄어쓰기도 되어 있으면 그대로 (긴 문장에 공백이 하나도 없으면 다시 옮긴다)
  const spaced = line.ko.length <= 12 || /\s/.test(line.ko);
  if (line.ko && isKoreanText(line.ko) && spaced) return line;
  try {
    const model = MODELS.fast;
    const res = await openai().responses.create({
      model,
      ...reasoning(model, "minimal"),
      input: [
        { role: "system", content: "다음 중국어 말을 자연스러운 한국어 구어로 옮기세요. 번역문만 쓰세요." },
        { role: "user", content: line.hanzi },
      ],
    });
    const ko = res.output_text.trim();
    return ko ? { ...line, ko } : line;
  } catch (e) {
    console.error("[talk] 해석 보충 실패", e);
    return line;
  }
}

export interface TalkReply {
  reply: TalkAiMessage;
  fix: TalkFix | null;
  goals_done: number[];
  ended: boolean;
}

/** messages 는 학습자의 새 말까지 포함한 대화 전체. 상대 답(빠르게)과 살피기(조금 더 생각)를 나란히 */
export async function talkReply(
  scenario: TalkScenario,
  level: TalkLevel,
  messages: TalkMessage[],
  goalsDone: number[],
): Promise<TalkReply> {
  const model = MODELS.fast;
  const left = scenario.goals.map((g, i) => ({ g, i })).filter(({ i }) => !goalsDone.includes(i));
  const [r, a] = await Promise.all([
    openai().responses.parse({
      model,
      // 살피기(low)와 나란히 가므로 같은 만큼 생각해도 기다림은 늘지 않는다 (역할 혼동이 줄어든다)
      ...reasoning(model, "low"),
      input: [
        { role: "system", content: roleSystem(scenario, level) },
        ...historyInput(messages),
        {
          role: "system",
          content: `남은 미션: ${
            left.length ? left.map(({ g, i }) => `${i}. ${g}`).join(" / ") : "없음 (자연스럽게 마무리해도 됨)"
          }`,
        },
      ],
      text: { format: zodTextFormat(ReplySchema, "talk_reply") },
    }),
    openai()
      .responses.parse({
        model,
        ...reasoning(model, "low"),
        input: [
          { role: "system", content: assessSystem(scenario, level) },
          {
            role: "user",
            content: `[대화]\n${numbered(messages)}\n\n지금까지 이룬 것으로 본 미션: ${
              goalsDone.length ? goalsDone.join(", ") : "없음"
            }\n마지막 말(학습자 ${messages.filter((m) => m.role === "user").length})을 살펴 주세요.`,
          },
        ],
        text: { format: zodTextFormat(AssessSchema, "talk_assess") },
      })
      // 살피기가 실패해도 대화는 이어 간다
      .catch((e) => {
        console.error("[talk] 살피기 실패", e);
        return null;
      }),
  ]);
  const out = r.output_parsed;
  if (!out) throw new Error("상대가 답하지 못했어요. 다시 보내 주세요.");
  const reply = await ensureKorean(tidyLine(out.reply, new Date().toISOString()));

  const as = a?.output_parsed;
  const last = messages.at(-1);
  const valid = (i: number) => Number.isInteger(i) && i >= 0 && i < scenario.goals.length;
  // 한 번 이룬 미션은 되돌리지 않는다. 한자가 하나도 없는 말(한국어로만 말함)로는 새 미션을 이루지 않는다
  const spokeChinese = last?.role === "user" && hanCount(last.text) > 0;
  const goals = spokeChinese
    ? [...new Set([...goalsDone, ...(as?.goals_done ?? []).filter(valid)])].sort((x, y) => x - y)
    : goalsDone;
  const fixHanzi = as?.fix ? squeeze(as.fix.hanzi) : "";
  return {
    reply,
    fix:
      as?.fix && fixHanzi && fixHanzi !== (last?.role === "user" ? squeeze(last.text) : "")
        ? {
            hanzi: fixHanzi,
            pinyin: verifyPinyin(fixHanzi, as.fix.pinyin),
            // 설명이 중국어로 왔으면 싣지 않는다 (고친 문장만 보여 준다)
            note: isKoreanText(as.fix.note) ? as.fix.note.trim() : "",
          }
        : null,
    goals_done: goals,
    ended: as?.ended ?? false,
  };
}

/* ───────────────────────── 힌트 ───────────────────────── */

const HintSchema = z.object({ hints: z.array(Expression) });

export async function talkHints(
  scenario: TalkScenario,
  level: TalkLevel,
  messages: TalkMessage[],
  goalsDone: number[],
): Promise<TalkExpression[]> {
  const model = MODELS.fast;
  const left = scenario.goals.filter((_, i) => !goalsDone.includes(i));
  const res = await openai().responses.parse({
    model,
    ...reasoning(model, "minimal"),
    input: [
      { role: "system", content: roleSystem(scenario, level) },
      ...historyInput(messages),
      {
        role: "system",
        content: `
이번에는 상대역이 아니라 학습자를 돕는 선생님으로서 답합니다.
학습자가 상대의 마지막 말에 이어 지금 할 수 있는 말 3개를 hints 로 주세요.
- 학습자 역할의 말. 상대의 마지막 말에 바로 이어지는 대답이어야 한다.
- 남은 미션(${left.length ? left.join(" / ") : "없음: 마무리 인사"})을 이루는 쪽으로.
- 첫째는 가장 짧고 쉬운 말, 둘째는 조금 더 갖춘 말, 셋째는 상대에게 되묻거나 다른 길로 가는 말.
- 난이도 규칙을 지킨다. ko 는 한국어 뜻.
`.trim(),
      },
    ],
    text: { format: zodTextFormat(HintSchema, "talk_hints") },
  });
  const out = res.output_parsed;
  if (!out) throw new Error("힌트를 만들지 못했어요.");
  return out.hints.slice(0, 3).map(tidyExpression);
}

/* ───────────────────────── 피드백 ───────────────────────── */

const FeedbackSchema = z.object({
  summary: z.string().describe(`총평 2~3문장. ${KO}`),
  scores: z.object({
    task: z.number().int().describe("미션 달성·의사 전달 1~5"),
    accuracy: z.number().int().describe("문법·어휘 정확성 1~5"),
    fluency: z.number().int().describe("자연스러움·문장 길이·스스로 말한 정도 1~5"),
  }),
  goals: z.array(z.object({ done: z.boolean(), note: z.string().describe(`한 줄. ${KO}`) })),
  strengths: z.array(z.string().describe(`잘한 점 한 문장, 학습자가 실제로 한 말을 따옴표로 인용. ${KO}`)),
  corrections: z.array(
    z.object({
      turn: z.number().int().describe("학습자 말 번호 (U 뒤의 숫자)"),
      hanzi: z.string().describe("고친 자연스러운 중국어 문장"),
      pinyin: z.string().describe("소문자 병음, 성조 기호, 글자마다 한 음절"),
      why: z.string().describe(`무엇을 왜 고쳤는지 1~2문장. ${KO}`),
      kind: z.enum(["grammar", "word", "natural", "char"]),
    }),
  ),
  expressions: z.array(
    z.object({
      hanzi: z.string(),
      pinyin: z.string(),
      ko: z.string().describe(`뜻. ${KO}`),
      when: z.string().describe(`언제 쓰면 좋은지 한 줄. ${KO}`),
    }),
  ),
  since_last: z.string().describe(`지난번 집중할 점을 이번에 어떻게 했는지 한 문장. 지난번 정보가 없으면 빈 문자열. ${KO}`),
  next_focus: z.string().describe(`다음 연습에서 집중할 것 하나, 구체적으로 한 문장. ${KO}`),
});

function feedbackSystem(level: TalkLevel) {
  const meta = TALK_LEVEL_META[level];
  return `
당신은 한국어 화자를 가르치는 중국어 회화 선생님입니다. 학습자가 방금 끝낸 롤플레잉 대화를 읽고 피드백을 씁니다.
학습자가 고른 난이도는 ${meta.label} (${meta.hsk})입니다. 점수와 지적은 이 난이도에서 기대하는 수준을 기준으로 합니다.

[읽는 법]
- [U번호] 가 학습자의 말이다. 학습자는 병음 입력기로 중국어를 직접 쳐서 대화했다(막히면 한국어로 쓰기도 한다).

[점수] 1~5 정수
- task: 1 미션을 거의 못 하고 뜻이 잘 안 통함 · 3 일부 미션이나 도움을 받아 전달 · 5 모든 미션을 스스로 분명하게
- accuracy: 문법·어휘·양사·어순 오류의 양과 무게
- fluency: 문장 길이와 연결, 구어다운 자연스러움, 한국어·힌트에 기대지 않고 스스로 말한 정도

[쓰는 법]
- summary: 이번 대화를 한눈에. 무엇을 해냈고 무엇이 가장 아쉬웠는지.
- goals: 미션 순서대로 하나씩, 실제로 해냈는지와 한 줄 이유.
- strengths: 2~3개. 학습자가 실제로 한 말을 인용해 구체적으로.
- corrections: 고칠 말 최대 6개. 의사소통에 영향이 크거나 되풀이된 오류부터. 같은 오류는 한 번만.
  - turn 은 그 말의 U 번호. hanzi 는 학습자의 뜻을 살린 자연스러운 문장(난이도에 맞게), why 는 무엇을 왜 고쳤는지.
  - 한국어로 말한 부분은 중국어로 어떻게 말하는지 알려 준다(kind=word).
  - kind=char 는 병음 입력기로 소리가 같거나 비슷한 다른 글자를 고른 경우(예: 再→在, 的·得·地, 做→作). 뜻이 통해도 글자가 틀렸으면 짚어 주고, why 에 두 글자의 차이를 쓴다.
  - 사소한 문장부호·띄어쓰기는 고치지 않는다. 고칠 것이 없으면 빈 배열.
- expressions: 3~4개. 이 상황에서 학습자가 쓰지 않았지만 쓰면 좋았을 표현, 난이도보다 반 단계 위까지.
- since_last: 지난 연습의 "다음에 집중할 것"이 주어졌으면 이번 대화에서 그것을 어떻게 했는지 한 문장. 없으면 빈 문자열.
- next_focus: 다음에 집중할 것 하나. 이번 대화에서 가장 효과가 클 것으로.

[규칙]
- hanzi·pinyin 외에는 모두 한국어로 쓴다. 중국어 표현을 언급할 때만 따옴표로 인용한다.
- 대화에 없는 내용을 지어내지 않는다. 학습자 말이 적으면 그만큼 짧게 쓴다.
- 격려하되 과장하지 않는다. 사실대로, 존댓말로.
`.trim();
}

function transcript(s: TalkSessionRow) {
  let u = 0;
  return s.messages
    .map((m) => {
      if (m.role === "ai") return `[상대] ${m.hanzi}`;
      u += 1;
      return `[U${u}] ${m.text}`;
    })
    .join("\n");
}

export async function talkFeedback(
  s: TalkSessionRow,
  lastFocus: string | null,
): Promise<TalkFeedback> {
  const model = MODELS.report;
  const stats = talkStats(s);
  const mine = userMessages(s);
  const res = await openai().responses.parse({
    model,
    ...reasoning(model, "low"),
    input: [
      { role: "system", content: feedbackSystem(s.level) },
      {
        role: "user",
        content: [
          `[상황] ${s.scenario.title}: ${s.scenario.setting}`,
          `[역할] 상대 ${s.scenario.ai_role} / 학습자 ${s.scenario.user_role}`,
          `[미션]`,
          ...s.scenario.goals.map((g, i) => `${i + 1}. ${g}${s.goals_done.includes(i) ? " (대화 중 이룸으로 표시됨)" : ""}`),
          s.scenario.target_words.length
            ? `[써 보려던 단어] ${s.scenario.target_words.map((w) => w.hanzi).join(", ")} · 실제로 말한 것: ${stats.usedWords.join(", ") || "없음"}`
            : "",
          `[힌트를 본 횟수] ${s.hints_used}`,
          `[지난 연습의 다음에 집중할 것] ${lastFocus ?? "없음"}`,
          "",
          "[대화]",
          transcript(s),
        ]
          .filter((l) => l !== "")
          .join("\n"),
      },
    ],
    text: { format: zodTextFormat(FeedbackSchema, "talk_feedback") },
  });
  const out = res.output_parsed;
  if (!out) throw new Error("피드백을 만들지 못했어요. 다시 시도해 주세요.");

  const clamp = (n: number) => Math.min(5, Math.max(1, Math.round(n)));
  const seen = new Set<string>();
  const corrections: TalkCorrection[] = [];
  for (const c of out.corrections) {
    const m = mine[c.turn - 1];
    const hanzi = c.hanzi.trim();
    if (!m || !hanzi || hanzi === m.text.trim() || seen.has(hanzi)) continue;
    seen.add(hanzi);
    corrections.push({
      turn: c.turn - 1,
      original: m.text,
      hanzi,
      pinyin: verifyPinyin(hanzi, c.pinyin),
      why: c.why.trim(),
      kind: c.kind,
    });
    if (corrections.length >= 6) break;
  }

  corrections.sort((a, b) => a.turn - b.turn);

  return {
    summary: out.summary.trim(),
    scores: { task: clamp(out.scores.task), accuracy: clamp(out.scores.accuracy), fluency: clamp(out.scores.fluency) },
    goals: s.scenario.goals.map((_, i) => ({
      done: out.goals[i]?.done ?? s.goals_done.includes(i),
      note: out.goals[i]?.note.trim() ?? "",
    })),
    strengths: out.strengths.map((t) => t.trim()).filter(Boolean).slice(0, 3),
    corrections,
    expressions: out.expressions.slice(0, 4).map((e) => ({ ...tidyExpression(e), when: e.when.trim() })),
    since_last: lastFocus ? out.since_last.trim() : "",
    next_focus: out.next_focus.trim(),
    model,
    created_at: new Date().toISOString(),
  };
}

import { z } from "zod";
import { zodTextFormat } from "openai/helpers/zod";
import { openai, MODELS } from "@/lib/openai";
import { EMOTIONS, FACTOR_KINDS, FACTOR_KIND_LABEL, type Emotion, type FactorKind } from "@/lib/constants";
import type { EntryWithTags } from "@/lib/types";
import { SAFETY_RULES } from "./prompts";
import { serializeEntries } from "./report";

/**
 * 기록별 감정 요인 뽑기.
 * 기록에 태그된 감정마다 "무엇 때문에 그 감정을 느꼈는지"를 찾고, 요인 사전의 이름으로 묶는다.
 * 프롬프트를 바꾸면 버전을 올린다 → 예전 버전으로 뽑은 기록은 다시 뽑을 대상이 된다.
 */
export const FACTOR_PROMPT_VERSION = 1;

/** 한 번에 넘길 사전 크기 (최근·자주 나온 순으로 자른다) */
export const FACTOR_DICT_LIMIT = 200;

export interface DictItem {
  id: string;
  kind: FactorKind;
  name: string;
  aliases: string[];
}

export interface ExtractedFactor {
  emotion: Emotion;
  kind: FactorKind;
  /** 사전에 있던 요인이면 그 id, 새 요인이면 null */
  entityId: string | null;
  /** 요인 이름 (사전에 있던 것이면 그 이름) */
  name: string;
  label: string;
  quote: string;
}

/* Structured Outputs strict: optional 대신 nullable */
const FactorOut = z.object({
  emotion: z.enum(EMOTIONS),
  kind: z.enum(FACTOR_KINDS),
  entity: z.number().int().nullable(),
  name: z.string(),
  label: z.string(),
  quote: z.string(),
});

const ExtractSchema = z.object({
  entries: z.array(z.object({ ref: z.number().int(), factors: z.array(FactorOut) })),
});

const KIND_GUIDE = FACTOR_KINDS.map((k) => `${k}(${FACTOR_KIND_LABEL[k]})`).join(" / ");

const SYSTEM_PROMPT = `
당신은 개인 기록 앱 "Daily"의 감정 요인 분석가입니다. 기록을 읽고, 그 기록에 태그된 감정마다 "무엇 때문에 그 감정을 느꼈는지"(요인)를 찾습니다.
찾은 요인은 몇 주·몇 달에 걸쳐 쌓여 "나는 무엇에서 어떤 감정을 느끼는가"를 보여 주는 데 쓰입니다. 그래서 같은 것은 언제나 같은 이름으로 불러야 합니다.

[입력]
- 요인 사전: 지금까지 찾은 요인 목록. 한 줄에 "[E번호] 종류 · 이름 (다른 표현들)".
- 기록: "[#번호]"로 시작한다. 그다음 줄의 "감정:"이 그 기록에 태그된 감정이다.

[출력] entries: 입력의 기록마다 하나씩 (ref = 기록 번호)
- factors: 태그된 감정마다 그 감정을 만든 요인 0~3개 (보통 1~2개).
  - emotion: 그 기록에 태그된 감정 중 하나. 태그에 없는 감정은 쓰지 않는다.
  - kind: ${KIND_GUIDE}
    - situation: 일어난 일·처한 상황 (업무 마감, 회의, 이사 준비)
    - thought: 마음속 생각·걱정·다짐 (미래에 대한 걱정, 남과 비교, 자책)
    - body: 잠·피로·통증·컨디션·배고픔
  - entity: 사전에 같은 요인이 있으면 그 E번호 숫자, 처음 보는 요인이면 null.
  - name: entity가 null일 때 붙일 새 이름. entity가 있으면 사전 이름을 그대로 쓴다.
  - label: 이 기록에서 그 요인이 구체적으로 어땠는지 30자 이내. 예) "회의에서 내 말을 끊음"
  - quote: 그 기록 본문에서 10~80자를 한 글자도 바꾸지 않고 그대로 인용. 요인과 감정이 함께 드러나는 부분.

[이름 짓기] 여러 기록에 다시 나올 단위로, 2~12자 명사구.
- 너무 넓게 ✗: "일", "사람", "생각", "하루", "일상"
- 너무 좁게 ✗: "팀장이 회의에서 내 말을 끊음", "화요일 저녁 자전거"
- 알맞게 ○: "팀장", "회의", "업무 마감", "퇴근 후 자전거", "엄마", "잠 부족", "미래에 대한 걱정", "남과 비교"
- 이름에 감정 단어(기쁨·평온·불안·무기력·분노·슬픔·스트레스)를 넣지 않는다. "직업에 대한 불안" ✗ → "지금 직업" ○
- 사람은 기록에 쓴 호칭 그대로 ("김 팀장"이라 썼으면 "김 팀장"). 존칭·조사는 뗀다 ("팀장님이" → "팀장").
- 사전에 같은 뜻이 있으면 표현이 달라도 반드시 그 E번호를 쓴다. 예) 사전에 "[E3] 활동 · 퇴근 후 자전거"가 있고 기록에 "따릉이 타고 집에 옴" → entity: 3
- 비슷해도 다른 것이면 새로 만든다. 예) "엄마"와 "아빠", "업무 마감"과 "회의"는 다르다.
- 한 요인에는 kind 하나만. 사람이 핵심이면 person, 일 자체가 핵심이면 situation.

[규칙]
- 태그된 감정마다 본문에서 그 이유를 꼼꼼히 찾는다. 특히 그 감정을 직접 말한 문장("~때문에 불안했다", "~라 화가 났다")은 놓치지 않는다. 한 기록에 감정이 여럿이면 감정마다 따로 찾는다.
- 기록에 실제로 쓰인 것만 쓴다. 그래도 이유가 보이지 않으면 그 감정은 요인 없이 둔다. 억지로 잇지 않는다.
- 기쁨·평온은 무엇이 기쁨·편안함을 줬는지, 불안·분노·슬픔·무기력은 무엇이 그 마음을 만들었는지 찾는다.
- 원인만 쓴다. 그 감정을 풀려고 떠올린 해결책·계획·다짐("~하면 좋을 것 같다", "~해야겠다")은 불안·분노·슬픔·무기력의 요인이 아니다.
- 감정 자체를 요인으로 쓰지 않는다 ("불안함" ✗ → 무엇이 불안하게 했는지).
- 같은 요인이 두 감정에 걸치면 감정마다 따로 쓴다 (예: 팀장 → 분노, 팀장 → 불안).
- "감정:", "지속활동 완료:" 같은 메타 줄은 인용하지 않는다.
- 셀프 대화(대화형) 기록은 두 화자 모두 사용자 본인의 생각이다.
- 진단하거나 조언하지 않는다.

${SAFETY_RULES}
`.trim();

const squash = (s: string) => s.replace(/\s+/g, " ").trim();
/** 이름 비교용: 띄어쓰기·대소문자 무시 */
export const nameKey = (s: string) => s.replace(/\s+/g, "").toLowerCase();

function dictionaryText(dict: DictItem[]) {
  if (dict.length === 0) return "(아직 없음)";
  return dict
    .map((d, i) => {
      const alias = d.aliases.filter((a) => a !== d.name).slice(0, 4);
      return `[E${i + 1}] ${FACTOR_KIND_LABEL[d.kind]} · ${d.name}${alias.length ? ` (${alias.join(", ")})` : ""}`;
    })
    .join("\n");
}

function emotionsOf(e: EntryWithTags) {
  return new Set(e.entry_tags.filter((t) => t.kind === "emotion").map((t) => t.value));
}

/**
 * 기록 몇 개를 한 번에 읽어 요인을 뽑는다.
 * AI 결과는 그대로 믿지 않는다: 원문에 없는 인용·태그에 없는 감정·빈 이름은 버리고, 사전 번호를 id로 바꾼다.
 * 돌려주는 Map 에는 입력한 기록이 모두 들어 있다 (요인이 없으면 빈 배열).
 */
export async function extractEntryFactors(input: {
  entries: EntryWithTags[];
  dictionary: DictItem[];
}): Promise<{
  model: string;
  results: Map<string, ExtractedFactor[]>;
  usage: { input: number; cached: number; output: number } | null;
}> {
  const model = MODELS.fast;
  const dict = input.dictionary.slice(0, FACTOR_DICT_LIMIT);
  const { text, refs } = serializeEntries(input.entries, [], []);

  const res = await openai().responses.parse({
    model,
    ...(model.startsWith("gpt-5") || model.startsWith("o")
      ? { reasoning: { effort: "low" as const } }
      : {}),
    input: [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: [
          "===== 요인 사전 =====",
          dictionaryText(dict),
          "",
          `===== 기록 (${input.entries.length}건) =====`,
          text,
          "",
          "기록마다 태그된 감정의 요인을 찾으세요.",
        ].join("\n"),
      },
    ],
    text: { format: zodTextFormat(ExtractSchema, "entry_factors") },
  });

  const out = res.output_parsed;
  if (!out) throw new Error("요인 분석 결과를 해석하지 못했습니다.");

  const byId = new Map(input.entries.map((e) => [e.id, e]));
  const dictByKey = new Map(dict.map((d) => [`${d.kind}:${nameKey(d.name)}`, d]));
  const results = new Map<string, ExtractedFactor[]>(input.entries.map((e) => [e.id, []]));

  for (const item of out.entries) {
    const ref = refs[item.ref];
    const entry = ref && byId.get(ref.id);
    if (!entry) continue;
    const body = squash(entry.content);
    const tagged = emotionsOf(entry);
    const seen = new Set<string>();
    const perEmotion = new Map<string, number>();
    const list: ExtractedFactor[] = [];

    for (const f of item.factors) {
      if (!tagged.has(f.emotion)) continue;
      const quote = squash(f.quote);
      if (!quote || !body.includes(quote)) continue;

      // 사전 번호가 맞으면 사전 것을, 아니면 새 이름 (같은 이름이 사전에 있으면 그것)
      const fromDict = f.entity != null ? dict[f.entity - 1] : undefined;
      const name = (fromDict?.name ?? squash(f.name)).slice(0, 24);
      if (!name) continue;
      const kind = fromDict?.kind ?? f.kind;
      const known = fromDict ?? dictByKey.get(`${kind}:${nameKey(name)}`);

      const key = `${f.emotion}:${kind}:${nameKey(known?.name ?? name)}`;
      if (seen.has(key)) continue;
      const n = perEmotion.get(f.emotion) ?? 0;
      if (n >= 3) continue;
      seen.add(key);
      perEmotion.set(f.emotion, n + 1);

      list.push({
        emotion: f.emotion,
        kind,
        entityId: known?.id ?? null,
        name: known?.name ?? name,
        label: squash(f.label).slice(0, 60),
        quote,
      });
    }
    results.set(entry.id, list);
  }

  const u = res.usage;
  return {
    model,
    results,
    usage: u
      ? { input: u.input_tokens, cached: u.input_tokens_details?.cached_tokens ?? 0, output: u.output_tokens }
      : null,
  };
}

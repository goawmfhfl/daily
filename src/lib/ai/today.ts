import { z } from "zod";
import { zodTextFormat } from "openai/helpers/zod";
import { openai, MODELS, reasoning } from "@/lib/openai";
import { guidelinesPrompt, type GuidelineView } from "@/lib/guidelines";
import { formatDateKo } from "@/lib/utils";
import { squash, type TodayInput } from "@/lib/today-patterns";
import type { TodayContent, TodayItem, TodayMessageRow } from "@/lib/types";
import { SAFETY_RULES } from "./prompts";

/**
 * "오늘의 나" (docs/today-message.md): 쌓인 기록에서 오늘(요일·시간대)에 반복되던 패턴을 읽고
 * 오늘 주의할 행동과 해 볼 행동을 근거와 함께 제안한다. 숫자는 코드가 센 표(today-patterns)에서만 쓴다.
 */

const Item = z.object({
  when: z.string(),
  action: z.string(),
  why: z.string(),
  evidence: z.array(z.object({ ref: z.number().int(), quote: z.string() })),
  guideline: z.number().int().nullable(),
});

const Schema = z.object({
  headline: z.string(),
  pattern: z.string(),
  cautions: z.array(Item),
  recommendations: z.array(Item),
  follow_up: z.string().nullable(),
});
type Out = z.infer<typeof Schema>;

const SYSTEM_PROMPT = `
당신은 개인 기록 앱 "Daily"의 "오늘의 나" 작성자입니다. 사용자가 하루를 시작할 때, 쌓인 기록에서 오늘(요일·시간대)에 반복되던 패턴을 찾아
오늘 주의할 행동과 해 볼 행동을 근거와 함께 짧게 제안합니다. 매일 아침 읽고 그날 바로 쓸 수 있어야 합니다.

[입력]
- 오늘 날짜·요일, 같은 요일 패턴(최근 8주: 시간대별 스트레스·에너지·감정, 사건 유형, 스트레스 원인, 감정 요인), 요일별·시간대별 비교, 사건 유형별 스트레스·에너지, 최근 7일 흐름, 지속 활동(한 날과 안 한 날 비교).
- 쌓인 행동 지침 [G번호]: 리포트들이 기록으로 다듬어 온 권하는/피해야 할 행동 (있으면).
- 최근 며칠 "오늘의 나"가 제안한 것 (있으면).
- 근거 기록: "[#번호] 날짜(요일) 시간대 시각 | 감정 | 사건 유형 | 스트레스·에너지 | 원인" 아래 본문 앞부분.
- 사건 유형별 표로 오늘 요일에 많은 일(예: 수요일엔 일 · 공부)이 평소 얼마나 지치게 하는지, 어떤 일에서 힘이 났는지 함께 본다.

[출력]
- headline: 오늘을 위한 한 줄, 40자 이내. 오늘 요일·상황에 맞춘 구체적인 말. 예) "수요일 저녁엔 일을 내려놓고 몸부터 쉬게 해 주세요"
- pattern: 오늘(요일·시간대)에 반복된 패턴을 숫자와 함께 1~2문장.
  예) "최근 수요일 기록 9건 중 6건이 저녁이었고, 수요일 저녁 스트레스가 3.8로 다른 요일 저녁(2.9)보다 높았어요. 주로 마감과 팀장 이야기였어요."
  같은 요일 기록이 4건보다 적으면 요일 패턴이라 하지 말고 최근 7일 흐름이나 시간대 패턴으로 말하고, 그렇다고 밝힌다.
- cautions: 오늘 주의할 행동 1~3개. 기록에서 스트레스·무기력·후회로 이어졌던 상황 가운데 오늘과 관계있는 것.
- recommendations: 오늘 해 볼 행동 1~3개. 기록에서 실제로 기분·에너지·회복에 도움이 됐던 것 (지속 활동의 한 날/안 한 날 비교도 근거가 된다).
  - when: 언제, 12자 이내 (예: "수요일 저녁", "점심 뒤", "잠들기 전", "퇴근 직후").
  - action: 바로 실천할 수 있는 구체적인 행동, 40자 이내. "~하기", "~않기"로 끝낸다.
  - why: 왜 오늘 이것인지, 입력에서 확인된 사실과 숫자로 한 문장. 예) "지난 수요일 3번 중 2번, 퇴근 후 바로 집안일을 하고 밤에 짜증이 났다고 썼어요."
  - evidence: 근거 기록 1~2개. ref 는 [#번호] 숫자, quote 는 그 기록 본문에서 10~50자를 글자 그대로.
  - guideline: 쌓인 지침과 같은 행동이면 그 G번호 숫자, 아니면 null. 지침을 그대로 옮기지 말고 오늘 상황(요일·시간대)에 맞게 구체화한다.
- follow_up: 최근 "오늘의 나" 제안을 가장 최근 기록에서 실천했거나 놓친 흔적이 보이면 한 문장으로 이어 말한다. 흔적이 없으면 null.

[규칙]
- 오늘 요일·시간대와 관계있는 것을 먼저 고른다. 누구에게나 할 수 있는 상식("물 많이 마시기", "충분히 자기")은 쓰지 않는다.
- 평균 차이가 0.3보다 작으면 "높다/낮다"고 말하지 않는다. 요일 차이가 작으면 최근 7일에 많아진 감정 요인(예: 에너지 고갈, 수면 질 저하)이나 시간대 차이를 먼저 본다.
- 최근 며칠 제안과 같은 행동을 그대로 되풀이하지 않는다. 같은 패턴이면 다른 시간대나 더 작은 행동으로 바꿔 말한다. 근거가 아주 강한 주의만 다시 말해도 된다.
- 숫자는 입력에 있는 것만 쓴다. 기록에 근거가 없는 것은 쓰지 않는다. 억지로 개수를 채우지 않는다.
- 진단하지 않고 성격을 단정하지 않는다. 명령 대신 "~해 보세요", "~를 조심해요" 같은 부드러운 제안.
- [#번호], [G번호] 는 문장 안에 쓰지 않는다.

[말투] 따뜻하고 담백한 한국어. 문장은 "~요"로 끝낸다.

${SAFETY_RULES}
`.trim();

/** 최근 "오늘의 나" 제안 (반복을 피하고 이어 말하려고) */
function recentText(recent: TodayMessageRow[]) {
  if (!recent.length) return null;
  return recent
    .map((m) => {
      const c = m.content_json;
      const list = (xs: TodayItem[]) => xs.map((x) => x.action).join(" / ") || "-";
      return `- ${formatDateKo(m.target_date, "M월 d일 (EEE)")}: 주의 ${list(c.cautions)} · 해 보기 ${list(c.recommendations)}`;
    })
    .join("\n");
}

export async function generateToday(input: {
  today: string;
  data: TodayInput;
  guidelines: GuidelineView[];
  recent: TodayMessageRow[];
}): Promise<{ content: TodayContent; model: string }> {
  const model = MODELS.fast;
  const guide = guidelinesPrompt(input.guidelines);
  const recent = recentText(input.recent);
  const user = [
    input.data.text,
    "",
    guide ? `[쌓인 행동 지침]\n${guide.text}\n` : "",
    recent ? `[최근 "오늘의 나" 제안]\n${recent}\n` : "",
    `위 표와 근거 기록만을 근거로 ${formatDateKo(input.today, "M월 d일 EEEE")}의 "오늘의 나"를 쓰세요.`,
  ]
    .filter(Boolean)
    .join("\n");

  const res = await openai().responses.parse({
    model,
    ...reasoning(model, "low"),
    input: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: user },
    ],
    text: { format: zodTextFormat(Schema, "today_message") },
  });
  const out = res.output_parsed;
  if (!out) throw new Error("오늘의 나를 만들지 못했습니다.");
  return { model, content: toContent(out, input.data, guide?.refs ?? {}) };
}

/** 인용은 원문에 글자 그대로 있을 때만, 지침 번호는 있는 지침만 남긴다 */
export function toContent(
  out: Out,
  data: TodayInput,
  grefs: Record<string, { id: string; kind: "do" | "avoid" }>,
): TodayContent {
  const items = (list: Out["cautions"], kind: "do" | "avoid"): TodayItem[] =>
    list
      .filter((x) => x.action.trim())
      .slice(0, 3)
      .map((x) => {
        const seen = new Set<string>();
        const evidence = x.evidence.flatMap((ev) => {
          const ref = data.refs[ev.ref];
          const quote = squash(ev.quote);
          if (!ref || !quote || seen.has(ref.id) || !data.bodies.get(ref.id)?.includes(quote)) return [];
          seen.add(ref.id);
          return [{ entry_id: ref.id, date: ref.date, quote }];
        });
        const g = x.guideline != null ? grefs[x.guideline] : undefined;
        return {
          when: x.when.trim(),
          action: x.action.trim(),
          why: x.why.trim(),
          evidence: evidence.slice(0, 2),
          guideline_id: g && g.kind === kind ? g.id : null,
        };
      });
  return {
    headline: out.headline.trim(),
    pattern: out.pattern.trim(),
    cautions: items(out.cautions, "avoid"),
    recommendations: items(out.recommendations, "do"),
    follow_up: out.follow_up?.trim() || null,
    weekday: data.weekday,
    basis: data.basis,
  };
}

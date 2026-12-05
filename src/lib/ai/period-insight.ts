import { z } from "zod";
import { zodTextFormat } from "openai/helpers/zod";
import { openai, MODELS } from "@/lib/openai";
import { EMOTIONS, FACTOR_KIND_LABEL } from "@/lib/constants";
import { formatDateKo } from "@/lib/utils";
import type { PeriodStats, Trend } from "@/lib/emotion-timeline";
import type { Evidence, PeriodInsightContent } from "@/lib/types";
import { SAFETY_RULES } from "./prompts";

/**
 * 주·월 이야기. 원문이 아니라 이미 센 요인과 검증된 인용만 읽는다 → 싸고, 숫자가 화면과 같다.
 * 인용은 AI 가 새로 고르지 않고 입력의 [Q번호]만 가리킨다.
 */

/** 이 수보다 기록이 적으면 이야기를 쓰지 않는다 */
export const PERIOD_MIN_ENTRIES = { week: 3, month: 8 } as const;

const Schema = z.object({
  overview: z.string(),
  emotions: z.array(z.object({ emotion: z.enum(EMOTIONS), line: z.string() })),
  findings: z.array(z.object({ text: z.string(), quotes: z.array(z.number().int()) })),
});

const SYSTEM_PROMPT = `
당신은 개인 기록 앱 "Daily"의 감정 회고 도우미입니다. 한 주(또는 한 달) 동안의 기록에서 찾은 "감정별 요인"을 정리한 표를 받아, 그 기간을 짧게 돌아보는 글을 씁니다.

[입력]
- 감정마다 "[감정 N회 · 지난 기간 M회]", 그 아래 요인 목록 "이름 (종류) N회 · 지난 기간 M회 · 표시".
  표시: 새로 = 최근 몇 주(달) 동안 없던 요인, 늘어남·줄어듦 = 지난 기간보다 크게 달라짐.
- 인용: "[Q번호] 원문 인용 (날짜 · 요인)".
- 지난 기간 이야기 (있으면).

[출력]
- overview: 이 기간 감정 전체를 1~2문장으로. 무엇에서 어떤 감정을 느꼈는지 요인 이름으로 구체적으로.
  예) "주 초반엔 업무 마감 때문에 불안이 컸고, 퇴근 후 자전거와 엄마와의 통화가 평온을 만들었어요."
- emotions: 2회 이상 나온 감정마다 1문장. 그 감정이 주로 어떤 요인에서 왔는지.
- findings: 이 기간에 눈에 띄는 것 1~3개. 입력에 근거가 있는 것만.
  - 새로 생기거나 크게 늘거나 줄어든 요인
  - 여러 감정에 함께 나온 요인 (예: 같은 사람이 분노와 기쁨 모두에)
  - 부정적인 흐름의 반례 (예: 불안이 늘었지만 자전거 탄 날은 평온했다)
  - text 는 1~2문장, quotes 는 근거가 되는 [Q번호] 숫자 0~2개.

[규칙]
- 입력에 있는 요인과 숫자만 쓴다. 숫자를 지어내지 않는다.
- 요인은 이름만 쓴다. "(사람)", "(활동)" 같은 종류 표시는 문장에 넣지 않는다.
- 짧게 쓴다. 요인을 길게 늘어놓지 말고 가장 많이 나온 것 위주로 2~3개만.
- 부정적인 패턴을 말할 때는 반례를 함께 찾는다.
- 판단·진단·조언("~해야 한다", "~해 보세요")을 하지 않는다. 있는 그대로 비춰 준다.
- 문장 안에 [Q번호]를 쓰지 않는다.

[말투] 따뜻하고 담백한 한국어 존댓말. 모든 문장을 "~어요/~해요"로 끝낸다 ("~습니다"는 쓰지 않는다).

${SAFETY_RULES}
`.trim();

const TREND_KO: Record<Exclude<Trend, null>, string> = { new: "새로", up: "늘어남", down: "줄어듦" };

/** 집계를 모델 입력 텍스트로. 인용은 감정마다 상위 요인 3개에서 하나씩 */
export function periodInput(stats: PeriodStats, prevOverview: string | null) {
  const unit = stats.kind === "week" ? "주" : "달";
  const quotes: Evidence[] = [];
  const lines: string[] = [
    `===== ${stats.start} ~ ${stats.end} · ${stats.kind === "week" ? "주간" : "월간"} (기록 ${stats.entries.length}개, 지난${unit} ${stats.prevEntryCount}개) =====`,
  ];
  for (const e of stats.emotions) {
    lines.push(`[${e.emotion} ${e.count}회 · 지난${unit} ${e.prevCount}회]`);
    if (e.factors.length === 0) lines.push("  (뚜렷한 요인 없음)");
    for (const f of e.factors.slice(0, 6)) {
      lines.push(
        `  - ${f.entity.name} (${FACTOR_KIND_LABEL[f.entity.kind]}) ${f.count}회 · 지난${unit} ${f.prevCount}회${f.trend ? ` · ${TREND_KO[f.trend]}` : ""}`,
      );
    }
    for (const f of e.factors.slice(0, 3)) {
      const m = f.mentions[0];
      if (!m) continue;
      quotes.push({ entry_id: m.entryId, date: m.date, quote: m.quote });
      lines.push(`  [Q${quotes.length}] "${m.quote}" (${formatDateKo(m.date, "M/d")} · ${f.entity.name})`);
    }
  }
  if (prevOverview) lines.push("", `===== 지난${unit} 이야기 =====`, prevOverview);
  return { text: lines.join("\n"), quotes };
}

export async function generatePeriodInsight(
  stats: PeriodStats,
  prevOverview: string | null,
): Promise<{ content: PeriodInsightContent; model: string }> {
  const model = MODELS.fast;
  const { text, quotes } = periodInput(stats, prevOverview);

  const res = await openai().responses.parse({
    model,
    ...(model.startsWith("gpt-5") || model.startsWith("o")
      ? { reasoning: { effort: "low" as const } }
      : {}),
    input: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: `${text}\n\n위 표만을 근거로 이 기간을 돌아보는 글을 쓰세요.` },
    ],
    text: { format: zodTextFormat(Schema, "period_insight") },
  });
  const out = res.output_parsed;
  if (!out) throw new Error("이야기를 만들지 못했습니다.");

  const often = new Set(stats.emotions.filter((e) => e.count >= 2).map((e) => e.emotion));
  // 화면과 같은 순서 (많이 나온 감정부터)
  const order = (emotion: string) => stats.emotions.findIndex((e) => e.emotion === emotion);
  const seen = new Set<string>();
  return {
    model,
    content: {
      overview: out.overview.trim(),
      emotions: out.emotions
        .filter((e) => often.has(e.emotion) && !seen.has(e.emotion) && seen.add(e.emotion))
        .sort((a, b) => order(a.emotion) - order(b.emotion))
        .map((e) => ({ emotion: e.emotion, line: e.line.trim() })),
      findings: out.findings
        .filter((f) => f.text.trim())
        .slice(0, 3)
        .map((f) => ({
          text: f.text.trim(),
          evidence: [...new Set(f.quotes)].flatMap((n) => (quotes[n - 1] ? [quotes[n - 1]] : [])).slice(0, 2),
        })),
    },
  };
}

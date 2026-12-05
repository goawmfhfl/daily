import { z } from "zod";
import { zodTextFormat } from "openai/helpers/zod";
import { openai, MODELS } from "@/lib/openai";
import { fmtNum, pct } from "@/lib/dream";
import { formatDateKo } from "@/lib/utils";
import type { DreamPeriodSummary } from "@/lib/dream-progress";
import type { DreamReviewRow, DreamStory, Evidence } from "@/lib/types";
import { SAFETY_RULES } from "./prompts";

/**
 * 꿈 만다라트 이달 이야기. 원문 기록이 아니라 이미 센 진척 · 내가 매긴 점수와 한 줄 ·
 * 실천 칸과 이어진 감정 요인의 검증된 인용만 읽는다 → 숫자가 화면과 같다.
 * 인용은 AI 가 새로 고르지 않고 입력의 [Q번호]만 가리킨다.
 */

/** 이달 움직인 날이 이보다 적으면 이야기를 쓰지 않는다 */
export const STORY_MIN_DAYS = 5;

export interface StoryQuote extends Evidence {
  cell: string;
  emotion: string;
}

const Schema = z.object({
  overview: z.string(),
  highlights: z.array(z.object({ text: z.string(), quotes: z.array(z.number().int()) })),
});

const SYSTEM_PROMPT = `
당신은 개인 기록 앱 "Daily"의 꿈 돌아보기 도우미입니다. 사용자는 가운데에 꿈을 쓰고, 그 둘레에 카테고리(경제·건강·인간관계 등)를,
카테고리마다 실천 칸을 두는 만다라트를 씁니다. 한 달 동안 카테고리마다 얼마나 움직였는지 센 표를 받아, 그달을 짧게 돌아보는 글을 씁니다.

[입력]
- 꿈 한 문장, 이달 전체 숫자.
- 카테고리마다: 꾸준함(반복 칸에서 해야 한 날 중 한 날, 최근 4주) · 도달(한 번 칸 끝냄, 숫자 칸 목표까지 온 만큼) · 지난달 말 값 · 움직인 날 · 사용자가 매긴 점수(1~10)와 한 줄 · 멈춤.
- 숫자 칸 변화, 끝낸 한 번 칸, 사용자의 이달 한마디.
- 인용: "[Q번호] 원문 인용 (날짜 · 실천 칸 · 그때 감정)". 실천 칸과 이어진 기록에서만 뽑았다.
- 지난달 이야기 (있으면).

[출력]
- overview: 이달을 1~2문장으로. 어느 카테고리가 움직였고 어디가 조용했는지, 카테고리 이름으로 구체적으로.
- highlights: 눈에 띄는 것 1~3개. 입력에 근거가 있는 것만.
  - 크게 늘거나 줄어든 카테고리, 끝낸 일, 목표에 가까워진 숫자
  - 숫자와 내 점수가 엇갈리는 곳 (예: 꾸준함은 높은데 점수는 낮음) — 사용자의 한 줄이 있으면 그 말을 비춰 준다
  - 실천과 함께 나타난 감정 (인용이 있을 때만)
  - 멈춘 카테고리가 있으면 그 반대편에서 잘 이어진 것도 함께
  - text 는 1~2문장, quotes 는 근거가 되는 [Q번호] 숫자 0~2개.

[규칙]
- 입력에 있는 카테고리 이름과 숫자만 쓴다. 숫자를 지어내지 않는다. 퍼센트는 입력의 값을 그대로 쓴다.
- 감정은 "함께 나타났다"고만 말한다. 실천이 감정의 원인이라고 단정하지 않는다.
- 판단·진단·조언("~해야 한다", "~해 보세요")을 하지 않는다. 있는 그대로 비춰 준다.
- 짧게 쓴다. 모든 카테고리를 늘어놓지 않는다.
- 문장 안에 [Q번호]를 쓰지 않는다.

[말투] 따뜻하고 담백한 한국어 존댓말. 모든 문장을 "~어요/~해요"로 끝낸다 ("~습니다"는 쓰지 않는다).

${SAFETY_RULES}
`.trim();

export function storyInput(
  dream: string,
  sum: DreamPeriodSummary,
  review: Pick<DreamReviewRow, "scores" | "notes" | "note"> | null,
  quotes: StoryQuote[],
  prevOverview: string | null,
) {
  const running = sum.asOf < sum.end;
  const lines: string[] = [
    `===== ${sum.start.slice(0, 7)}${running ? ` (진행 중 · ${formatDateKo(sum.asOf, "M/d")}까지)` : ""} =====`,
    `꿈: "${dream}"`,
    `전체: 움직인 카테고리 ${sum.movedCategories}/${sum.categories.length} · 반복 칸 ${sum.habitHit}/${sum.habitDue}일 · 끝낸 한 번 칸 ${sum.tasksDone.length}개 · 움직인 날 ${sum.activeDays}일`,
    "",
    "[카테고리]",
  ];
  const names = new Map(sum.categories.map((r) => [r.category.id, r.category.name]));
  for (const r of sum.categories) {
    const id = r.category.id;
    const bits = [
      r.stats.consistency !== null ? `꾸준함 ${pct(r.stats.consistency)} (지난달 ${pct(r.prev.consistency)})` : null,
      r.stats.reach !== null ? `도달 ${pct(r.stats.reach)} (지난달 ${pct(r.prev.reach)})` : null,
      `움직인 날 ${r.moveDays}일`,
      review?.scores?.[id] != null ? `내 점수 ${review.scores[id]}` : null,
      review?.notes?.[id] ? `한 줄 "${review.notes[id]}"` : null,
      r.stats.stalledDays !== null ? `${r.stats.stalledDays}일째 멈춤` : null,
      r.stats.countable === 0 ? "셀 수 있는 칸 없음" : null,
    ].filter(Boolean);
    lines.push(`- ${r.category.name}${r.category.vision ? ` (되고 싶은 모습: ${r.category.vision})` : ""}: ${bits.join(" · ")}`);
  }
  if (sum.numbers.length) {
    lines.push("", "[숫자 칸]");
    for (const n of sum.numbers) {
      lines.push(
        `- ${n.cell.title} (${names.get(n.cell.category_id) ?? ""}): ${fmtNum(n.before)} → ${fmtNum(n.after)}${n.cell.unit ?? ""}${n.cell.target_value !== null ? ` / 목표 ${fmtNum(n.cell.target_value)}` : ""}`,
      );
    }
  }
  if (sum.tasksDone.length) {
    lines.push("", "[끝낸 한 번 칸]");
    for (const c of sum.tasksDone) lines.push(`- ${c.title} (${names.get(c.category_id) ?? ""}, ${formatDateKo(c.done_on!, "M/d")})`);
  }
  if (review?.note) lines.push("", "[이달 한마디]", review.note);
  if (quotes.length) {
    lines.push("", "[인용]");
    quotes.forEach((q, i) => lines.push(`[Q${i + 1}] "${q.quote}" (${formatDateKo(q.date, "M/d")} · ${q.cell} · ${q.emotion})`));
  }
  if (prevOverview) lines.push("", "[지난달 이야기]", prevOverview);
  return lines.join("\n");
}

export async function generateDreamStory(input: string, quotes: StoryQuote[]): Promise<{ story: DreamStory; model: string }> {
  const model = MODELS.fast;
  const res = await openai().responses.parse({
    model,
    ...(model.startsWith("gpt-5") || model.startsWith("o") ? { reasoning: { effort: "low" as const } } : {}),
    input: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: `${input}\n\n위 표만을 근거로 이달을 돌아보는 글을 쓰세요.` },
    ],
    text: { format: zodTextFormat(Schema, "dream_story") },
  });
  const out = res.output_parsed;
  if (!out) throw new Error("이야기를 만들지 못했습니다.");
  return {
    model,
    story: {
      overview: out.overview.trim(),
      highlights: out.highlights
        .filter((h) => h.text.trim())
        .slice(0, 3)
        .map((h) => ({
          text: h.text.trim(),
          evidence: [...new Set(h.quotes)]
            .flatMap((n) => (quotes[n - 1] ? [{ entry_id: quotes[n - 1].entry_id, date: quotes[n - 1].date, quote: quotes[n - 1].quote }] : []))
            .slice(0, 2),
        })),
    },
  };
}

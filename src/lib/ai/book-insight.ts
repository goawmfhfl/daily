import { z } from "zod";
import { zodTextFormat } from "openai/helpers/zod";
import { openai, MODELS } from "@/lib/openai";
import { BOOK_STATUS_META } from "@/lib/library";
import type { BookInsight, BookNoteRow, BookRow } from "@/lib/types";

/*
 * 도서관 · AI 인사이트 정리.
 * 내가 남긴 구절·생각·독후감을 읽고 "어떤 구절에서 어떤 인사이트를 얻었는지"를 정리한다.
 * 모델은 구절 번호만 고르고, 구절 본문은 서버가 내가 남긴 글 그대로 붙인다 (다시 쓰거나 지어내지 않게).
 */

const Out = z.object({
  headline: z.string().describe("이 책이 이 사람에게 남긴 것 한 문장. 책 소개가 아니라 얻은 것."),
  insights: z.array(
    z.object({
      note_no: z.number().int().describe("입력 구절의 [#번호] 숫자"),
      title: z.string().describe("이 구절에서 얻은 핵심, 20자 이내"),
      insight: z.string().describe("이 구절로 무엇을 깨달았는지 2~3문장. 내 생각·독후감 근거"),
      apply: z.string().describe("생각·독후감에 실천하거나 바꾸고 싶다고 쓴 것이 있으면 한 문장, 없으면 빈 문자열"),
    }),
  ),
  themes: z.array(z.string()).describe("이 책에서 붙든 주제 2~4개, 각 10자 이내 명사구 (띄어쓰기 지킴, 예: '기준과 선택')"),
  question: z.string().describe("이 사람의 생각을 바탕으로 앞으로 붙들고 갈 질문 하나"),
});

const SYSTEM_PROMPT = `
당신은 개인 기록 앱 "Daily"의 독서 노트 정리 도우미입니다.
한 사람이 책을 읽으며 남긴 "인상 깊었던 구절", "그 구절에 대한 내 생각", 독후감을 읽고, 이 사람이 어떤 구절에서 어떤 인사이트를 얻었는지 정리합니다.

[출력]
- headline: 이 책이 이 사람에게 남긴 것을 한 문장으로.
- insights: 의미가 큰 구절 3~5개. 구절이 그보다 적으면 그 수만큼. 생각이 깊게 달린 구절을 먼저 고른다.
  - note_no: 입력의 [#번호]. 한 구절은 한 번만 쓴다.
  - title: 이 구절에서 얻은 핵심을 20자 이내로.
  - insight: 이 구절을 통해 무엇을 깨달았는지 2~3문장. 그 구절에 달린 생각과 독후감에 쓰인 내용을 근거로 한다.
  - apply: 생각이나 독후감에서 실천하거나 바꾸고 싶다고 쓴 것이 있을 때만 한 문장. 없으면 빈 문자열.
- themes: 이 책에서 붙든 주제 2~4개.
- question: 앞으로 붙들고 갈 질문 하나. 이 사람의 생각에서 이어지는 질문으로.

[규칙]
- 구절 본문은 화면에 그대로 붙는다. insight 안에서 구절을 다시 옮겨 적지 말고 그 의미를 말한다.
- 쓰지 않은 경험·감정·계획을 지어내지 않는다. 생각이 비어 있는 구절은 구절이 말하는 바를 담백하게 정리하고, 개인적인 깨달음처럼 꾸미지 않는다.
- 책에 대한 일반 지식으로 채우지 않는다. 입력에 있는 것만 쓴다.
- 본문에 [#번호] 를 쓰지 않는다.

[말투] 독서 노트처럼 담백한 평서문("~다"). "당신", "사용자", "저자는" 같은 호칭으로 시작하지 않는다. 한국어로 쓴다.
`.trim();

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** 구절이 너무 많으면 생각이 달린 것과 최근 것을 우선해 이만큼만 보낸다 */
const MAX_NOTES = 80;

export async function generateBookInsight(
  book: BookRow,
  allNotes: BookNoteRow[],
): Promise<{ insight: BookInsight; model: string }> {
  const model = MODELS.report;
  const notes = [...allNotes]
    .sort((a, b) => Number(!!b.thought.trim()) - Number(!!a.thought.trim()) || b.created_at.localeCompare(a.created_at))
    .slice(0, MAX_NOTES)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  const noteText = notes
    .map((n, i) =>
      [
        `[#${i + 1}]${n.page ? ` (p.${n.page.replace(/^p\.?\s*/i, "")})` : ""}`,
        `구절: ${cut(n.quote.trim(), 700)}`,
        `내 생각: ${n.thought.trim() ? cut(n.thought.trim(), 1500) : "(비어 있음)"}`,
      ].join("\n"),
    )
    .join("\n\n");

  const res = await openai().responses.parse({
    model,
    ...(model.startsWith("gpt-5") || model.startsWith("o") ? { reasoning: { effort: "low" as const } } : {}),
    input: [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: [
          `책: 『${book.title}』${book.author ? ` (${book.author})` : ""} · ${BOOK_STATUS_META[book.status].label}`,
          "",
          `===== 구절과 생각 (${notes.length}개) =====`,
          noteText,
          "",
          "===== 독후감 =====",
          book.review.trim() ? cut(book.review.trim(), 6000) : "(아직 쓰지 않음)",
          "",
          "위 내용만을 근거로 정리하세요.",
        ].join("\n"),
      },
    ],
    text: { format: zodTextFormat(Out, "book_insight") },
  });

  const out = res.output_parsed;
  if (!out) throw new Error("정리 결과를 해석하지 못했습니다.");

  const used = new Set<number>();
  const insights = out.insights
    .filter((it) => {
      const ok = Number.isInteger(it.note_no) && it.note_no >= 1 && it.note_no <= notes.length && !used.has(it.note_no);
      if (ok) used.add(it.note_no);
      return ok && it.insight.trim();
    })
    .slice(0, 5)
    .map((it) => {
      const n = notes[it.note_no - 1];
      return {
        note_id: n.id,
        quote: n.quote,
        page: n.page,
        title: it.title.trim(),
        insight: it.insight.trim(),
        apply: it.apply.trim(),
      };
    });
  if (insights.length === 0) throw new Error("구절과 이어진 인사이트를 찾지 못했어요. 다시 시도해 주세요.");

  return {
    model,
    insight: {
      headline: out.headline.trim(),
      insights,
      themes: out.themes.map((t) => t.trim()).filter(Boolean).slice(0, 4),
      question: out.question.trim(),
    },
  };
}

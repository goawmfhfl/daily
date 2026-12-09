import { z } from "zod";
import { zodTextFormat } from "openai/helpers/zod";
import { openai, MODELS } from "@/lib/openai";
import { formatDateKo } from "@/lib/utils";
import { scheduleLabel } from "@/lib/habit-goal";
import type { HabitCheckRow, HabitNoteInsightContent, HabitRow, NoteEvidence } from "@/lib/types";
import { SAFETY_RULES } from "./prompts";

/**
 * 활동 메모 돌아보기. 지속활동을 체크하고 남긴 한 줄들을 읽고,
 * 그 활동에서 무엇을 얻고 있는지 · 잘 될 때와 힘들 때 · 달라진 점을 짧게 비춰 준다.
 * 인용은 AI 가 새로 쓰지 않고 입력의 [N번호]만 가리킨다.
 */

const Schema = z.object({
  headline: z.string(),
  gains: z.array(z.string()),
  patterns: z.array(z.object({ text: z.string(), notes: z.array(z.number().int()) })),
  shift: z.string(),
});

const SYSTEM_PROMPT = `
당신은 개인 기록 앱 "Daily"의 회고 도우미입니다. 사용자는 지속하고 싶은 활동(아침 기상, 운동, 공부 등)을 체크할 때마다 그 순간을 한 줄 메모로 남깁니다. 그 메모들을 읽고, 사용자가 이 활동에서 무엇을 얻고 있는지 비춰 주는 짧은 글을 씁니다.

[입력]
- 활동 목록: 이름 · 일정 · 메모 수.
- 메모: "[N번호] 날짜 (요일) · 활동 이름 · "메모"". 오래된 것부터 최근 순.
- "· 못 함 ·" 이 붙은 메모는 그날 활동을 못 하고 남긴 것이다 (왜 못 했는지 · 그날의 상황). 힘들 때의 조건을 볼 때 가장 직접적인 근거다.

[출력]
- headline: 지금 메모 전체에서 가장 뚜렷한 것 1~2문장. 사용자가 쓴 말을 살려 구체적으로. 시간에 따른 변화는 shift 에만 쓰고 여기엔 쓰지 않는다.
  예) "아침에 일찍 일어난 날엔 '여유'와 '개운함'이 자주 나오고, 그 여유가 기록과 공부로 이어지고 있어요."
- gains: 이 활동(들)에서 얻고 있는 것 1~3개. 메모에 실제로 드러난 것만. 20자 안팎의 짧은 명사구로 쓰고 문장 끝맺음을 붙이지 않는다.
  예) "몸이 가벼워지는 느낌", "하루를 해냈다는 뿌듯함", "불안할 때 마음을 가라앉히는 시간".
- patterns: 자주 보이는 흐름 1~3개. 각 1~2문장, notes 에 근거 [N번호] 숫자 1~2개.
  - 잘 될 때와 힘들 때의 조건 (예: 전날 일찍 잔 날 / 피곤하거나 바쁜 날)
  - 되풀이되는 말이나 상황
  - 활동끼리 이어진 모습 (예: 운동한 날은 공부 메모도 가볍다) — 활동이 여럿일 때만
- shift: 처음 메모와 요즘 메모가 달라진 점 1문장. 메모가 6개 이상이고 차이가 뚜렷할 때만, 아니면 빈 문자열 "".

[규칙]
- 메모에 있는 내용만 쓴다. 횟수·날짜를 지어내지 않는다.
- 짧게 쓴다. 메모를 그대로 길게 옮기지 않는다.
- 힘든 흐름을 말할 때는 그래도 해낸 날, 나아진 점 같은 반례를 함께 찾는다.
- 판단·진단·조언("~해야 한다", "~해 보세요")을 하지 않는다. 있는 그대로 비춰 준다.
- 못 한 날을 잘못이나 실패로 평가하지 않는다. 무엇이 막았는지를 담백하게 비춘다.
- 문장 안에 [N번호]를 쓰지 않는다.

[말투] 따뜻하고 담백한 한국어 존댓말. gains 를 뺀 모든 문장을 "~어요/~해요"로 끝낸다 ("~습니다"는 쓰지 않는다).

${SAFETY_RULES}
`.trim();

type Note = HabitCheckRow & { note: string };

/** 메모를 모델 입력으로 (오래된 것부터) */
export function noteInsightInput(notes: Note[], habits: HabitRow[]) {
  const byId = new Map(habits.map((h) => [h.id, h]));
  const ordered = [...notes].sort((a, b) => (a.entry_date < b.entry_date ? -1 : a.entry_date > b.entry_date ? 1 : 0));
  const counts = new Map<string, number>();
  const missedCounts = new Map<string, number>();
  for (const n of ordered) {
    counts.set(n.habit_id, (counts.get(n.habit_id) ?? 0) + 1);
    if (n.missed) missedCounts.set(n.habit_id, (missedCounts.get(n.habit_id) ?? 0) + 1);
  }

  const lines: string[] = [
    `===== 활동 메모 ${ordered.length}개 · ${ordered[0].entry_date} ~ ${ordered[ordered.length - 1].entry_date} =====`,
    "[활동]",
  ];
  for (const [id, n] of [...counts].sort((a, b) => b[1] - a[1])) {
    const h = byId.get(id);
    const missed = missedCounts.get(id);
    if (h) lines.push(`- ${h.name} · ${scheduleLabel(h)} · 메모 ${n}개${missed ? ` (못 한 날 ${missed}개)` : ""}`);
  }
  lines.push("", "[메모]");
  ordered.forEach((n, i) => {
    const name = byId.get(n.habit_id)?.name ?? "활동";
    const tag = n.missed ? " · 못 함" : "";
    lines.push(`[N${i + 1}] ${n.entry_date} (${formatDateKo(n.entry_date, "EEE")}) · ${name}${tag} · "${n.note.replace(/\s+/g, " ")}"`);
  });
  return { text: lines.join("\n"), ordered };
}

export async function generateNoteInsight(
  notes: Note[],
  habits: HabitRow[],
): Promise<{ content: HabitNoteInsightContent; model: string }> {
  const model = MODELS.fast;
  const { text, ordered } = noteInsightInput(notes, habits);

  const res = await openai().responses.parse({
    model,
    ...(model.startsWith("gpt-5") || model.startsWith("o")
      ? { reasoning: { effort: "low" as const } }
      : {}),
    input: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: `${text}\n\n위 메모만을 근거로, 이 활동에서 무엇을 얻고 있는지 돌아보는 글을 쓰세요.` },
    ],
    text: { format: zodTextFormat(Schema, "habit_note_insight") },
  });
  const out = res.output_parsed;
  if (!out) throw new Error("메모를 정리하지 못했어요.");

  const evidence = (ns: number[]): NoteEvidence[] =>
    [...new Set(ns)]
      .flatMap((k) => (ordered[k - 1] ? [ordered[k - 1]] : []))
      .slice(0, 2)
      .map((n) => ({ habit_id: n.habit_id, date: n.entry_date, note: n.note }));

  return {
    model,
    content: {
      headline: out.headline.trim(),
      gains: out.gains.map((g) => g.trim()).filter(Boolean).slice(0, 3),
      patterns: out.patterns
        .filter((p) => p.text.trim())
        .slice(0, 3)
        .map((p) => ({ text: p.text.trim(), evidence: evidence(p.notes) })),
      shift: ordered.length >= 6 && out.shift.trim() ? out.shift.trim() : null,
    },
  };
}

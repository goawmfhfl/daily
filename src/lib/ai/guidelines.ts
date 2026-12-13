import { z } from "zod";
import { zodTextFormat } from "openai/helpers/zod";
import { openai, MODELS, reasoning } from "@/lib/openai";
import { PERIODS } from "@/lib/constants";
import { formatDateKo } from "@/lib/utils";
import { sameActionKey, type GuidelineKind } from "@/lib/guidelines";
import type { ReportRow } from "@/lib/types";
import { SAFETY_RULES } from "./prompts";

/**
 * 지난 리포트로 행동 지침 만들기 (docs/behavior-guidelines.md).
 * 리포트마다 나온 권하는/피해야 할 행동을 같은 행동끼리 묶는다. 어느 리포트가 뒷받침했는지는
 * AI 가 고른 [A번호] 로 코드가 잇고, 오래된 것 정리는 저장할 때 코드가 한다.
 */

const Schema = z.object({
  guidelines: z.array(
    z.object({
      kind: z.enum(["do", "avoid"]),
      action: z.string(),
      why: z.string(),
      items: z.array(z.number().int()),
    }),
  ),
});

const SYSTEM_PROMPT = `
당신은 개인 기록 앱 "Daily"의 분석가입니다. 지난 리포트들이 기록을 근거로 제안한 "권하는 행동"과 "피해야 할 행동"을 받아, 앞으로 계속 고쳐 쓸 하나의 행동 지침 목록으로 묶습니다.

[입력]
- 리포트는 오래된 순서이고, 리포트마다 "[R번호] 기간" 아래에 항목 "[A번호] (권함|피함) 행동 — 이유" 가 있습니다.

[출력]
- guidelines: 같은 행동을 가리키는 항목을 하나로 묶은 지침들.
  - items: 이 지침으로 묶은 [A번호] 숫자들. 모든 [A번호] 는 정확히 한 지침에 들어간다.
  - kind: 권함이면 do, 피함이면 avoid. 권함과 피함 항목을 한 지침에 섞지 않는다.
  - 표현이 달라도 같은 습관·상황을 가리키면 묶는다 (예: "밤 9시 30분 소등·취침"과 "저녁 21:30 소등, 폰 거실에 두기").
    대상이나 상황이 다르면 묶지 않는다 (예: "밤에 영상 앱 열지 않기"와 "점심 커피 줄이기"는 따로).
  - action: 묶은 항목 가운데 가장 구체적인 표현을 바탕으로, 언제·어떤 상황에서·무엇을 하는지 드러나게 40자 이내. 같은 정도면 최근 리포트의 표현을 따른다.
  - why: 묶은 항목들의 이유를 합쳐 기록에서 확인된 사실로 한 문장. 여러 리포트에서 거듭 나왔으면 그 점을 드러낸다 (날짜는 "11월 18일"처럼).
- 입력에 없는 행동이나 이유를 지어내지 않는다.

[말투] 한국어. action 은 "~하기", "~않기"처럼 끝낸다. why 는 존댓말 한 문장.

${SAFETY_RULES}
`.trim();

type Item = { n: number; report: ReportRow; kind: GuidelineKind; action: string; why: string };

export interface RebuiltGroup {
  kind: GuidelineKind;
  action: string;
  why: string;
  support: { report: ReportRow; action: string; why: string }[];
}

/** reports: 오래된 순서. 권하는/피해야 할 행동이 하나도 없으면 AI 를 부르지 않는다 */
export async function rebuildGuidelines(reports: ReportRow[]): Promise<{ groups: RebuiltGroup[]; model: string | null }> {
  const items: Item[] = [];
  const lines: string[] = [];
  reports.forEach((r, ri) => {
    const own: Item[] = [
      ...(r.content_json.next_step.recommended ?? []).map((x) => ({ kind: "do" as const, ...x })),
      ...(r.content_json.next_step.avoid ?? []).map((x) => ({ kind: "avoid" as const, ...x })),
    ]
      .filter((x) => x.action.trim())
      .map((x, i) => ({ n: items.length + 1 + i, report: r, kind: x.kind, action: x.action.trim(), why: x.why.trim() }));
    if (!own.length) return;
    items.push(...own);
    const label = PERIODS.find((p) => p.key === r.period_key)?.label ?? r.period_key;
    lines.push(`[R${ri + 1}] ${formatDateKo(r.period_start, "M월 d일")}~${formatDateKo(r.period_end, "M월 d일")} (${label})`);
    for (const it of own) lines.push(`[A${it.n}] (${it.kind === "do" ? "권함" : "피함"}) ${it.action} — ${it.why}`);
    lines.push("");
  });
  if (!items.length) return { groups: [], model: null };

  const model = MODELS.fast;
  const res = await openai().responses.parse({
    model,
    ...reasoning(model, "medium"),
    input: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: `${lines.join("\n").trim()}\n\n위 항목만을 근거로 행동 지침 목록을 만드세요.` },
    ],
    text: { format: zodTextFormat(Schema, "behavior_guidelines") },
  });
  const out = res.output_parsed;
  if (!out) throw new Error("행동 지침을 만들지 못했습니다.");
  return { groups: toGroups(out.guidelines, items, reports), model };
}

/** AI 가 묶은 [A번호] 를 리포트별 뒷받침으로. 빠진 항목은 따로 지침이 되고, 한 항목은 한 지침에만 */
function toGroups(out: z.infer<typeof Schema>["guidelines"], items: Item[], reports: ReportRow[]): RebuiltGroup[] {
  const order = new Map(reports.map((r, i) => [r.id, i]));
  const used = new Set<number>();
  const groups: RebuiltGroup[] = [];
  const build = (kind: GuidelineKind, action: string, why: string, members: Item[]) => {
    const byReport = new Map<string, Item>();
    for (const m of members.sort((a, b) => order.get(a.report.id)! - order.get(b.report.id)!)) {
      if (!byReport.has(m.report.id)) byReport.set(m.report.id, m);
    }
    groups.push({
      kind,
      action,
      why,
      support: [...byReport.values()].map((m) => ({ report: m.report, action: m.action, why: m.why })),
    });
  };

  for (const g of out) {
    const members = [...new Set(g.items)]
      .map((n) => items[n - 1])
      .filter((it): it is Item => !!it && it.kind === g.kind && !used.has(it.n));
    if (!members.length) continue;
    members.forEach((m) => used.add(m.n));
    const last = members[members.length - 1];
    build(g.kind, g.action.trim() || last.action, g.why.trim() || last.why, members);
  }

  // AI 가 빠뜨린 항목: 글자가 같은 것끼리만 묶어 따로 지침으로
  const rest = new Map<string, Item[]>();
  for (const it of items) {
    if (used.has(it.n)) continue;
    const key = `${it.kind}:${sameActionKey(it.action)}`;
    rest.set(key, [...(rest.get(key) ?? []), it]);
  }
  for (const members of rest.values()) {
    const last = members[members.length - 1];
    build(last.kind, last.action, last.why, members);
  }
  return groups;
}

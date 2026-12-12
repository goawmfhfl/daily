import type { HskBlank, HskListenGroup, HskListenScript, HskSpeaker } from "@/lib/types";

/*
 * HSK 듣기 (HSK 3.0 5급 기준) — 서버(출제 · 음성)와 화면(재생)이 함께 쓰는 정의.
 *
 * 1부분 대화: 짧은 대화(남녀 4마디) 4개는 1문항씩, 긴 대화 1개는 2문항 (교재 '신유형') → 6문항
 * 2부분 단문: 한 사람이 말하는 단문 2개, 단문마다 3문항 → 6문항
 *
 * 음성은 문장마다 따로 만든다 (클립). 화면은 클립을 차례로 이어 틀고, 채점 뒤에는 문장을 눌러 다시 듣는다.
 *   g{묶음}i      묶음 안내 ("第5到6题，请听下面一段对话。")
 *   g{묶음}l{줄}  대본 한 줄
 *   q{문항}       질문 ("问：…" / "第5题：…")
 */

export const HSK_LISTEN_LEVELS: readonly number[] = [5];

export const HSK_LISTEN_PARTS = {
  1: {
    label: "대화",
    short: "1부분",
    desc: "남녀 대화를 듣고 질문에 알맞은 답을 보기 4개 중에서 · 짧은 대화 4개 + 긴 대화 1개(2문항)",
    unit: "문항",
  },
  2: {
    label: "단문",
    short: "2부분",
    desc: "이야기 · 실용문 · 설명문 · 논설문을 듣고 단문마다 3문항씩, 보기 A~D 중에서",
    unit: "문항",
  },
} as const;
export type HskListenPart = keyof typeof HSK_LISTEN_PARTS;
export const HSK_LISTEN_PART_LIST = [1, 2] as const;

export const hskListenPartMeta = (part: number) =>
  HSK_LISTEN_PARTS[part as HskListenPart] ?? { label: `${part}부분`, short: `${part}부분`, desc: "", unit: "문항" };

/** 1부분: 짧은 대화 수 · 긴 대화(2문항) 수 */
export const LISTEN_P1 = { short: 4, long: 1, shortTurns: [4, 4], longTurns: [6, 8] } as const;
/** 2부분: 단문 수 · 단문마다 문항 수 · 단문 길이(자) */
export const LISTEN_P2 = { passages: 2, questions: 3, length: [200, 320] } as const;

export const listenQuestionCount = (part: number) =>
  part === 1 ? LISTEN_P1.short + LISTEN_P1.long * 2 : LISTEN_P2.passages * LISTEN_P2.questions;

/** 합성 음성: 남 · 여 · 안내(질문 읽는 사람) */
export const LISTEN_VOICES: HskListenScript["voices"] = { 男: "cedar", 女: "marin", 旁: "alloy" };

/* ───────── 클립 ───────── */

export type ClipId = string;

export const introClip = (gi: number) => `g${gi}i`;
export const lineClip = (gi: number, li: number) => `g${gi}l${li}`;
export const questionClip = (no: number) => `q${no}`;
export const CLIP_ID = /^(?:g(\d{1,2})i|g(\d{1,2})l(\d{1,2})|q(\d{1,2}))$/;

/** 질문을 읽는 문장: 혼자인 문항은 "问：…", 묶음 문항은 "第5题：…" */
export function questionSpeech(group: HskListenGroup, no: number, stem: string) {
  return group.nos.length > 1 ? `第${no}题：${stem}` : `问：${stem}`;
}

export type ClipRole = "intro" | "line" | "question";

export interface ClipInfo {
  id: ClipId;
  role: ClipRole;
  text: string;
  speaker: HskSpeaker | "旁";
  /** 2부분 단문(한 사람이 읽는 글)인지 */
  monologue: boolean;
}

/** 클립 하나가 읽을 문장과 목소리. 없는 클립이면 null */
export function clipInfo(script: HskListenScript, blanks: HskBlank[], id: string): ClipInfo | null {
  const m = CLIP_ID.exec(id);
  if (!m) return null;
  if (m[1] !== undefined) {
    const g = script.groups[Number(m[1])];
    return g?.intro ? { id, role: "intro", text: g.intro, speaker: "旁", monologue: false } : null;
  }
  if (m[2] !== undefined) {
    const g = script.groups[Number(m[2])];
    const line = g?.lines[Number(m[3])];
    if (!line) return null;
    return { id, role: "line", text: line.text, speaker: line.speaker, monologue: !!g.genre };
  }
  const no = Number(m[4]);
  const g = script.groups.find((x) => x.nos.includes(no));
  const b = blanks.find((x) => x.no === no);
  if (!g || !b?.stem) return null;
  return { id, role: "question", text: questionSpeech(g, no, b.stem), speaker: "旁", monologue: false };
}

/** 세트의 모든 클립 (재생 순서대로) */
export function allClips(script: HskListenScript, blanks: HskBlank[]): ClipInfo[] {
  return script.groups.flatMap((g, gi) =>
    groupSequence(g, gi).flatMap((s) => {
      const c = clipInfo(script, blanks, s.clip);
      return c ? [c] : [];
    }),
  );
}

/** 한 묶음을 틀 때의 순서와 클립 뒤 쉬는 시간(ms): 안내 → 대본 → 질문 */
export function groupSequence(g: HskListenGroup, gi: number, only?: number[]): Array<{ clip: ClipId; gap: number }> {
  const seq: Array<{ clip: ClipId; gap: number }> = [];
  if (g.intro) seq.push({ clip: introClip(gi), gap: 700 });
  // 단문은 한 사람이 이어 읽으니 문장 사이를 짧게, 대화는 말을 주고받는 틈을 조금
  const between = g.genre ? 250 : 450;
  g.lines.forEach((_, li) => seq.push({ clip: lineClip(gi, li), gap: li === g.lines.length - 1 ? 1000 : between }));
  const nos = only ? g.nos.filter((n) => only.includes(n)) : g.nos;
  nos.forEach((no, i) => seq.push({ clip: questionClip(no), gap: i === nos.length - 1 ? 0 : 1500 }));
  return seq;
}

/** 대본 한 줄 표시 ("男：…") */
export const lineLabel = (speaker: HskSpeaker) => `${speaker}：`;

/** 저장용 대본 전체 (지문 공부하기 · 근거 찾기에 쓴다) */
export function scriptText(groups: HskListenGroup[]) {
  return groups
    .map((g) => (g.genre ? g.lines.map((l) => l.text).join("") : g.lines.map((l) => `${lineLabel(l.speaker)}${l.text}`).join("\n")))
    .join("\n\n");
}

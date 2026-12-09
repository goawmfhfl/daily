import { addDaysKey } from "@/lib/utils";
import type { HskSetRow } from "@/lib/types";

/** 급수별 출제 기준. 지금은 6급만 연다 */
export const HSK_LEVEL_SPEC = {
  6: {
    label: "6급",
    /** 1부분: 단어 빈칸 */
    passage: [350, 500] as const,
    blanks: 5,
    /** 2부분: 문장 빈칸 (빈칸 문장을 뺀 지문 길이), 보기는 빈칸 + 1 */
    passage2: [220, 360] as const,
    /** 3부분: 독해 이해 지문 길이와 문항 수 */
    passage3: [600, 800] as const,
    questions3: 4,
  },
} as const;

/** 독해 부분 (HSK 3.0 기준 번호) */
export const HSK_PARTS = {
  1: { label: "빈칸 채우기", short: "1부분", desc: "지문 속 빈칸에 알맞은 단어를 보기 4개 중에서", unit: "단어" },
  2: { label: "문장 고르기", short: "2부분", desc: "빈칸 5개에 알맞은 문장을 보기 6개(A~F) 중에서, 1개는 남아요", unit: "문장" },
  3: { label: "독해 이해", short: "3부분", desc: "700자 안팎의 지문을 읽고 4문항을 보기 A~D 중에서", unit: "문항" },
} as const;
export type HskPart = keyof typeof HSK_PARTS;
export const HSK_PART_LIST = [1, 2, 3] as const;
export type HskLevel = keyof typeof HSK_LEVEL_SPEC;
export const HSK_LEVELS = [1, 2, 3, 4, 5, 6] as const;
export const HSK_OPEN_LEVELS: readonly number[] = [6];

export const HSK_TOPICS = ["일상", "직장", "과학", "문화", "역사", "사회", "건강", "환경", "경제", "인물"] as const;
export type HskTopic = (typeof HSK_TOPICS)[number];

export const HSK_KIND_LABEL = {
  collocation: "호응",
  idiom: "성어",
  connective: "접속·부사",
  sentence: "문장",
  detail: "세부 정보",
  attitude: "태도 추론",
  inference: "종합 추론",
  meaning: "뜻 추론",
} as const;

/** 3부분 지문의 밑줄 표시: [[표현]] */
export const UNDERLINE = /\[\[(.+?)\]\]/g;
export const stripUnderline = (s: string) => s.replace(UNDERLINE, "$1");

/** 풀에 이만큼은 미리 만들어 둔다 */
export const HSK_POOL_TARGET = 2;

export const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"] as const;

/** 지문을 글과 빈칸으로 나눈다: "…{{1}}…" → ["…", 1, "…"] */
export function splitPassage(passage: string): Array<string | number> {
  return passage.split(/\{\{(\d+)\}\}/).map((part, i) => (i % 2 ? Number(part) : part));
}

/** 빈칸이 들어 있는 문장 (단어장 문맥용), 빈칸 자리는 정답 단어로 */
export function sentenceWithBlank(passage: string, no: number, fill: (n: number) => string) {
  const filled = passage.replace(/\{\{(\d+)\}\}/g, (_m, n) => fill(Number(n)));
  const marker = fill(no);
  const sentences = filled.split(/(?<=[。！？；])/);
  return sentences.find((s) => s.includes(marker))?.trim() ?? filled.slice(0, 120);
}

/* ───────── 지문 공부하기 (문장별 병음 · 해석) ───────── */

/** 지문 위에 칠할 곳: 빈칸의 정답(1·2부분) · 문항 근거(3부분) · 밑줄 표현(3부분) */
export interface HskMark {
  from: number;
  to: number;
  kind: "answer" | "evidence" | "underline";
  /** 빈칸 · 문항 번호 */
  no?: number;
}

/**
 * 공부용 지문: 1·2부분은 빈칸에 정답을 채우고, 3부분은 [[ ]] 표시를 뺀다.
 * 칠할 곳은 그 글 안의 위치로 (문장별 데이터의 from/to 와 같은 기준).
 */
export function hskStudyText(set: Pick<HskSetRow, "part" | "passage" | "blanks" | "choices">): {
  text: string;
  marks: HskMark[];
} {
  let text = "";
  const marks: HskMark[] = [];
  if (set.part === 3) {
    let last = 0;
    for (const m of set.passage.matchAll(new RegExp(UNDERLINE.source, "g"))) {
      text += set.passage.slice(last, m.index);
      marks.push({ from: text.length, to: text.length + m[1].length, kind: "underline" });
      text += m[1];
      last = m.index! + m[0].length;
    }
    text += set.passage.slice(last);
    for (const b of set.blanks) {
      const ev = b.evidence?.trim();
      const at = ev ? text.indexOf(ev) : -1;
      if (ev && at >= 0) marks.push({ from: at, to: at + ev.length, kind: "evidence", no: b.no });
    }
  } else {
    for (const part of splitPassage(set.passage)) {
      if (typeof part === "string") {
        text += part;
        continue;
      }
      const b = set.blanks.find((x) => x.no === part);
      const fill = b ? (set.part === 2 ? (set.choices?.[b.answer]?.text ?? "") : (b.options[b.answer] ?? "")) : "";
      marks.push({ from: text.length, to: text.length + fill.length, kind: "answer", no: part });
      text += fill;
    }
  }
  return { text, marks };
}

const SENTENCE_END = /[。！？!?；;…]/;
const SENTENCE_CLOSE = /[”’」』"'）)]/;

/** 문장으로 자른다 (문장 끝 부호 · 닫는 따옴표까지 한 문장, 줄바꿈도 끊는다). 앞뒤 공백은 뺀 위치 */
export function splitHskSentences(text: string): Array<{ from: number; to: number }> {
  const out: Array<{ from: number; to: number }> = [];
  const push = (a: number, b: number) => {
    while (a < b && /\s/.test(text[a])) a++;
    while (b > a && /\s/.test(text[b - 1])) b--;
    if (a < b) out.push({ from: a, to: b });
  };
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "\n") {
      push(start, i);
      start = i + 1;
    } else if (SENTENCE_END.test(c)) {
      let j = i + 1;
      while (j < text.length && (SENTENCE_END.test(text[j]) || SENTENCE_CLOSE.test(text[j]))) j++;
      push(start, j);
      start = j;
      i = j - 1;
    }
  }
  push(start, text.length);
  return out;
}

/* 오답노트 복습: 맞히면 내일 → 3일 → 1주, 세 번 맞히면 해결. 틀리면 처음부터 */
export const WRONG_INTERVALS = [1, 3, 7] as const;

export function nextWrongState(
  cur: { stage: number; review_count: number },
  correct: boolean,
  today: string,
): { stage: number; due_on: string | null; review_count: number; resolved_at: string | null } {
  if (!correct) {
    return { stage: 0, due_on: addDaysKey(today, 1), review_count: cur.review_count + 1, resolved_at: null };
  }
  const stage = cur.stage + 1;
  if (stage >= WRONG_INTERVALS.length) {
    return { stage, due_on: null, review_count: cur.review_count + 1, resolved_at: new Date().toISOString() };
  }
  return { stage, due_on: addDaysKey(today, WRONG_INTERVALS[stage]), review_count: cur.review_count + 1, resolved_at: null };
}

import { addDaysKey } from "@/lib/utils";
import type { HskSetRow } from "@/lib/types";

/** 2부분 형식: 6급은 문장 고르기(选句填空), 5급(HSK 3.0)은 단락 배열(排列顺序) */
export type HskPart2 =
  | { format: "sentence"; blanks: number; /** 빈칸 문장을 뺀 지문 길이 */ passage: readonly [number, number] }
  | { format: "order"; paragraphs: number; /** 단락 하나의 길이 */ length: readonly [number, number] };

export interface HskLevelSpec {
  label: string;
  /** 1부분: 단어 빈칸 */
  passage: readonly [number, number];
  blanks: number;
  /** 1부분 빈칸 가운데 문장 채우기(보기가 구절·문장) 수. 5급 1 · 6급 0 */
  sentenceBlanks: number;
  /** 1부분 어휘 빈칸 유형 구성 (출제 지시) */
  kindMix: string;
  /** 세트마다 하나를 골라 주는 어휘 빈칸 구성 (유형이 한쪽으로 쏠리지 않게) */
  kindVariants?: readonly string[];
  /** 세트마다 하나를 골라 주는 접속어 빈칸의 논리 관계 (정답이 늘 같은 말이 되지 않게) */
  connectiveVariants?: readonly string[];
  /** 세트마다 하나를 골라 주는 글의 종류 (지문이 늘 같은 틀이 되지 않게) */
  genreVariants?: readonly string[];
  part2: HskPart2;
  /** 2부분 단락 배열: 세트마다 하나를 골라 주는 배열 단서 유형 · 글의 종류 (교재 유형 01 키워드 · 02 문맥) */
  orderVariants?: readonly string[];
  /** 3부분: 독해 이해 지문 길이와 문항 수 */
  passage3: readonly [number, number];
  questions3: number;
  /** 3부분: 세트마다 하나를 골라 주는 문항 유형 구성 (5급 교재 유형 01~05) */
  questionVariants3?: readonly string[];
  /** 급수 기준 (모든 부분의 출제 지시에 붙인다) */
  guide: string;
}

export type HskLevel = 5 | 6;

/** 급수별 출제 기준. 5급 · 6급을 연다 */
export const HSK_LEVEL_SPEC: Record<HskLevel, HskLevelSpec> = {
  5: {
    label: "5급",
    passage: [260, 380],
    blanks: 4,
    sentenceBlanks: 1,
    kindMix: "어휘 빈칸 3개는 collocation 1~2개, connective 1개, synonym 0~1개로 섞는다. idiom 은 쓰지 않는다.",
    kindVariants: ["collocation 1개, synonym 1개, connective 1개", "collocation 2개, connective 1개"],
    connectiveVariants: [
      "양보 (即使…也 / 哪怕…也)",
      "조건 (只要…就 / 只有…才 / 无论…都)",
      "전환 (虽然…但是 / 尽管…还是 / 却 / 然而)",
      "인과 (由于…因此 / 既然…就 / 于是)",
      "점층 (不仅…而且 / 甚至 / 何况)",
      "선택·비교 (与其…不如 / 宁可…也不)",
      "어기 부사 (居然 / 果然 / 毕竟 / 难怪 / 反而)",
    ],
    genreVariants: [
      "이야기 — 한 인물이 겪은 일과 그 뒤의 변화",
      "설명문 — 어떤 현상이나 원리를 차례로 풀어 설명",
      "논설 — 하나의 주장과 그 근거, 반론에 대한 답",
      "수필 — 글쓴이의 경험과 깨달음 (1인칭)",
      "소개 — 어느 지역의 풍습 · 물건 · 제도의 유래와 특징",
      "기사 — 조사 결과나 새로운 시도를 전하는 짧은 보도",
    ],
    part2: { format: "order", paragraphs: 5, length: [45, 90] },
    orderVariants: [
      "키워드형 · 실용문 — 회사 · 학교 · 아파트 · 도서관 같은 곳의 안내문이나 공지. 환영 · 목적 → 절차 → 준비 → 기한 → 덧붙임처럼 차례로. 단락끼리 같은 말(예: 入职手续 / 报名 / 材料)을 되풀이하거나 앞 단락의 말을 받아 잇는다.",
      "키워드형 · 설명문 — 한 대상(물건 · 제도 · 현상)을 소개하고 특징 · 쓰임 · 문제점을 차례로. 앞 단락에 나온 말을 这种… / 这些… / 此 / 这一… 로 받아 잇는다.",
      "문맥형 · 인물 이야기 — 한 사람의 어린 시절 → 성장 → 전환점 → 성취 → 만년처럼 시간 순서. 시간 표현(小时候 / 长大后 / 后来 / 几年后 / 晚年)과 사건의 흐름으로 잇는다.",
      "문맥형 · 이야기 — 어떤 일이 생기고(원인) → 인물이 대응하고 → 뜻밖의 결과 → 깨달음. 원인 → 결과의 흐름으로 잇는다.",
      "문맥형 · 설명 · 논설 — 포괄적인 화제 · 주장 → 구체적인 사례 · 근거 두세 가지 → 정리. 포괄 → 구체의 흐름으로 잇는다.",
    ],
    passage3: [420, 560],
    questions3: 4,
    questionVariants3: [
      "wh 1개, detail 1개, match 1개, main 1개 (main 은 마지막)",
      "wh 1개, match 1개, meaning 1개, main 1개 (main 은 마지막)",
      "detail 1개, wh 1개, match 1개(不正确 · 没提到 꼴), main 1개 (main 은 마지막)",
      "wh 2개, meaning 1개, main 1개 (main 은 마지막)",
    ],
    guide: `
[급수 기준: HSK 3.0 5급]
- 새 HSK(HSK 3.0, 국제중문교육 중문수평등급표준과 2025년 새 시험 대강)의 5급, 중등 단계다. 누적 어휘 약 3,600개로 4급(약 2,000개)보다 한 단계 위, 6급보다는 아래.
- 지문은 신문 기사 · 설명문 · 수필 · 짧은 논설처럼 공식적인 서면어. 사회 · 과학 · 문화 · 직장 · 생활 주제를 구체적인 사례와 함께 쓴다. 병음 없이 읽는 수준.
- 趋势 / 分析 / 理论 / 报道 / 传播 / 效率 / 设施 / 制度 / 承认 / 协调 / 贡献 / 策略 같은 추상 · 전문 어휘가 자연스럽게 섞인다.
- 6급 이상의 어려운 성어나 고급 서면어(举足轻重 / 与日俱增 / 鉴于 / 迄今 같은 말)는 쓰지 않는다.
- 문형 예: 不仅…而且… / 即使…也… / 尽管…还是… / 与其…不如… / 一旦…就… / 既然…就… / 以…为… / 在…下 / 对…来说 / 由于…因此… / 甚至 / 何况 / 难怪 / 毕竟 / 居然 / 果然.
- 6급보다 문장이 짧고 논리가 단순하다: 한 문단에 한 가지 생각, 원인→결과 · 사례→결론이 분명하게.
- 위 단어 · 문형은 수준을 보여 주는 예시일 뿐이다. 일부러 끼워 넣지 말고, 주제에 맞는 5급 수준의 말을 고루 쓴다.
`.trim(),
  },
  6: {
    label: "6급",
    passage: [350, 500],
    blanks: 5,
    sentenceBlanks: 0,
    kindMix: "최소 collocation 2개, idiom 1개, connective 1개.",
    part2: { format: "sentence", blanks: 5, passage: [220, 360] },
    passage3: [600, 800],
    questions3: 4,
    guide: "",
  },
};

export const HSK_OPEN_LEVELS: readonly number[] = [5, 6];
export const HSK_LEVELS = [1, 2, 3, 4, 5, 6] as const;
export const isHskLevel = (n: number): n is HskLevel => n in HSK_LEVEL_SPEC;

/** 독해 부분 (HSK 3.0 기준 번호). 6급 기준이고, 급수마다 다른 곳은 hskPartMeta 로 */
export const HSK_PARTS = {
  1: { label: "빈칸 채우기", short: "1부분", desc: "지문 속 빈칸에 알맞은 단어를 보기 4개 중에서", unit: "단어" },
  2: { label: "문장 고르기", short: "2부분", desc: "빈칸 5개에 알맞은 문장을 보기 6개(A~F) 중에서, 1개는 남아요", unit: "문장" },
  3: { label: "독해 이해", short: "3부분", desc: "700자 안팎의 지문을 읽고 4문항을 보기 A~D 중에서", unit: "문항" },
} as const;
export type HskPart = keyof typeof HSK_PARTS;
export const HSK_PART_LIST = [1, 2, 3] as const;

export interface HskPartMeta {
  label: string;
  short: string;
  desc: string;
  unit: string;
}

/** 급수별 부분 이름 · 설명 (5급 2부분은 단락 배열) */
export function hskPartMeta(level: number, part: number): HskPartMeta {
  const base: HskPartMeta = HSK_PARTS[part as HskPart] ?? { label: `${part}부분`, short: `${part}부분`, desc: "", unit: "문항" };
  if (level !== 5) return base;
  if (part === 1) return { ...base, desc: "지문 속 빈칸 4개(단어 3 · 문장 1)에 알맞은 것을 보기 4개 중에서", unit: "빈칸" };
  if (part === 2) return { label: "단락 배열", short: "2부분", desc: "순서가 섞인 단락 5개(A~E)를 글의 흐름에 맞게 차례대로", unit: "자리" };
  if (part === 3) return { ...base, desc: "500자 안팎의 지문을 읽고 4문항을 보기 A~D 중에서" };
  return base;
}

/** 2부분이 단락 배열(5급 독해)인지 */
/**
 * 세트를 목록에서 알아볼 말: 지문(대본) 첫 문장 앞부분. 단락 배열은 섞인 A 단락.
 * 제목은 문제를 짐작하게 해서 만들지도 보여 주지도 않는다 (실제 시험지에도 없다).
 */
export function hskSetOpening(
  set: Pick<HskSetRow, "level" | "part" | "passage" | "choices" | "script"> & { section?: string },
  max = 26,
) {
  const raw =
    set.section === "listening"
      ? (set.script?.groups[0]?.lines[0]?.text ?? "")
      : isOrderSet(set)
        ? (set.choices?.[0]?.text ?? "")
        : set.passage;
  const clean = raw
    .replace(/\{\{\d+\}\}/g, "＿＿")
    .replace(/\[\[|\]\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const first = clean.match(/^.*?[。！？!?]/)?.[0] ?? clean;
  const chars = [...first];
  return chars.length > max ? `${chars.slice(0, max).join("")}…` : first;
}

export const isOrderSet = (set: { level: number; part: number; section?: string }) =>
  (set.section ?? "reading") === "reading" &&
  set.part === 2 &&
  isHskLevel(set.level) &&
  HSK_LEVEL_SPEC[set.level].part2.format === "order";

export const HSK_TOPICS = ["일상", "직장", "과학", "문화", "역사", "사회", "건강", "환경", "경제", "인물"] as const;
export type HskTopic = (typeof HSK_TOPICS)[number];

export const HSK_KIND_LABEL = {
  collocation: "호응",
  synonym: "유의어",
  idiom: "성어",
  connective: "접속·부사",
  sentence: "문장",
  order: "순서",
  wh: "육하원칙",
  detail: "세부 사항",
  match: "일치·불일치",
  main: "중심 내용",
  attitude: "태도 추론",
  inference: "종합 추론",
  meaning: "의미 파악",
  place: "장소·위치",
  identity: "직업·관계",
  action: "행동",
  noun: "명사·명사구",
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
 * 5급 단락 배열은 바른 순서로 이은 글 전체가 정답이라 칠하지 않는다.
 */
export function hskStudyText(
  set: Pick<HskSetRow, "level" | "part" | "passage" | "blanks" | "choices"> & {
    section?: string;
    writing?: HskSetRow["writing"];
    speaking?: HskSetRow["speaking"];
  },
): {
  text: string;
  marks: HskMark[];
} {
  let text = "";
  const marks: HskMark[] = [];
  if (set.section === "writing") {
    // 쓰기: 모범답안을 문장마다 공부한다 (칠할 곳은 없다)
    return { text: set.writing?.model_answer ?? "", marks };
  }
  if (set.section === "speaking") {
    // 말하기: 모범답변을 문장마다 공부한다 (소리 내어 따라 말하기용)
    return { text: set.speaking?.model_answer ?? "", marks };
  }
  if (set.section === "listening") {
    // 듣기: 대본 그대로, 문항 근거만 칠한다
    text = set.passage;
    for (const b of set.blanks) {
      const ev = b.evidence?.trim();
      const at = ev ? text.indexOf(ev) : -1;
      if (ev && at >= 0) marks.push({ from: at, to: at + ev.length, kind: "evidence", no: b.no });
    }
  } else if (set.part === 3) {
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
      if (!isOrderSet(set)) marks.push({ from: text.length, to: text.length + fill.length, kind: "answer", no: part });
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

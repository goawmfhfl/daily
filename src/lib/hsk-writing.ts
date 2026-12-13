import type { HskEssayGrading, HskWritingType } from "@/lib/types";

/*
 * HSK 쓰기 (HSK 3.0 5급 기준, 해커스 교재 유형) — 서버(출제 · 채점)와 화면이 함께 쓰는 정의.
 *
 * 1부분 그림 보고 글쓰기: 네 칸 그림을 보고 그 이야기를 100자 이상
 *   유형 01 목표를 달성하거나 선의를 베푸는 상황 / 유형 02 예상하지 못한 문제가 발생하는 상황
 * 2부분 주제 글쓰기: 제시문을 읽고 200자 이상 (도입 - 전개 - 마무리)
 *   유형 01 경험 · 인물에 대한 글쓰기 / 유형 02 견해에 대한 글쓰기
 *
 * 세트는 독해 · 듣기와 같은 hsk_sets 풀(section = 'writing')에 두고, topic 칸에 유형 이름을 둔다.
 * 쓴 글과 채점은 hsk_essays.
 */

export const HSK_WRITE_LEVELS: readonly number[] = [5];

export const HSK_WRITE_PARTS = {
  1: {
    label: "그림 보고 글쓰기",
    short: "1부분",
    desc: "네 장의 그림을 보고 그 이야기를 100자 이상으로",
    minChars: 100,
    /** 목표 시간(분). 공식 시간이 아니라 연습용 */
    targetMin: 15,
  },
  2: {
    label: "주제 글쓰기",
    short: "2부분",
    desc: "제시문을 읽고 경험 · 인물이나 자신의 견해를 200자 이상으로",
    minChars: 200,
    targetMin: 25,
  },
} as const;
export type HskWritePart = keyof typeof HSK_WRITE_PARTS;
export const HSK_WRITE_PART_LIST = [1, 2] as const;

export const hskWritePartMeta = (part: number) =>
  HSK_WRITE_PARTS[part as HskWritePart] ?? { label: `${part}부분`, short: `${part}부분`, desc: "", minChars: 100, targetMin: 20 };

export interface HskWriteTypeMeta {
  part: HskWritePart;
  /** 고르는 칩 · hsk_sets.topic 에 두는 이름 */
  label: string;
  /** 교재 유형 번호와 이름 */
  book: string;
  /** 출제 지시 (한국어) */
  brief: string;
}

export const HSK_WRITE_TYPES: Record<HskWritingType, HskWriteTypeMeta> = {
  goal: {
    part: 1,
    label: "목표·선의",
    book: "유형 01 목표를 달성하거나 선의를 베푸는 상황",
    brief:
      "주인공이 목표를 이루어 성취감을 느끼거나, 선의를 베풀어(또는 받아) 기분이 좋아지는 이야기. 마지막 그림에서 주인공이 기뻐하거나 감동한다. 무엇을 하려 했고 어떻게 노력했는지가 그림에 드러나야 한다.",
  },
  trouble: {
    part: 1,
    label: "뜻밖의 문제",
    book: "유형 02 예상하지 못한 문제가 발생하는 상황",
    brief:
      "소중한 물건을 잃어버리거나 중요한 것을 놓고 오는 등 예상하지 못한 문제가 생겨 주인공이 당황하거나 실망하는 이야기. 실망한 채 끝나거나, 문제를 해결해 기쁘게 끝난다(둘 중 하나를 고른다). 어떤 문제가 왜 생겼는지가 그림에 드러나야 한다.",
  },
  experience: {
    part: 2,
    label: "경험·인물",
    book: "유형 01 경험 · 인물에 대한 글쓰기",
    brief:
      "인상 깊었던 경험이나 기억에 남는 인물에 대해 쓰게 하는 문제. 제시문이 어떤 가치(도움, 우정, 도전, 실패, 감사, 꾸준함 …)를 한두 문장으로 말한 뒤, 그와 관련된 나의 경험(또는 인물)을 구체적으로 쓰고 느낌 · 깨달음을 말하게 한다.",
  },
  opinion: {
    part: 2,
    label: "견해",
    book: "유형 02 견해에 대한 글쓰기",
    brief:
      "개인의 가치관과 생활 철학을 묻는 문제. 제시문이 한 물음에 대해 사람마다 생각이 다르다는 것을 보여 준 뒤(有人认为… 有人认为…), 나의 견해와 그 이유를 쓰게 한다.",
  },
};

export const writeTypesOf = (part: number) =>
  (Object.keys(HSK_WRITE_TYPES) as HskWritingType[]).filter((t) => HSK_WRITE_TYPES[t].part === part);

/** hsk_sets.topic(유형 이름) → 유형 */
export const writeTypeByLabel = (label: string | null | undefined): HskWritingType | null =>
  (Object.keys(HSK_WRITE_TYPES) as HskWritingType[]).find((t) => HSK_WRITE_TYPES[t].label === label) ?? null;

/** 원고지 칸 기준 글자 수: 공백 · 줄바꿈만 빼고 한자 · 문장부호 · 숫자를 모두 센다 */
export const countChars = (text: string) => [...text.replace(/\s+/g, "")].length;

/** 한자 수 (문장부호 · 숫자 · 영문 빼고) */
export const countHan = (text: string) => [...text].filter((c) => /\p{Script=Han}/u.test(c)).length;

/** 단락 (빈 줄은 버린다) */
export const essayParagraphs = (text: string) =>
  text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

/** 원고지 한 줄 칸 수 (교재 PBT 원고지 예시와 같다) */
export const GRID_COLS = 16;

/* ───────── 채점 ───────── */

export const ESSAY_CRITERIA = [
  { key: "content", label: "내용", max: 40, hint: "써야 할 것을 빠짐없이 · 구체적으로" },
  { key: "structure", label: "구성", max: 20, hint: "흐름 · 연결어 · 단락" },
  { key: "language", label: "어휘·문법", max: 30, hint: "정확성 · 5급다운 표현" },
  { key: "length", label: "분량", max: 10, hint: "최소 글자 수" },
] as const satisfies ReadonlyArray<{ key: keyof HskEssayGrading["scores"]; label: string; max: number; hint: string }>;

/** 분량 점수는 서버가 글자 수로 매긴다: 최소 글자 수를 넘으면 10, 모자라면 비율대로 */
export const lengthScore = (chars: number, min: number) => (chars >= min ? 10 : Math.max(0, Math.floor((10 * chars) / min)));

export function scoreBand(score: number, section: "writing" | "speaking" = "writing"): { label: string; tone: "success" | "accent" | "warning" | "danger" } {
  const speak = section === "speaking";
  if (score >= 85) return { label: "훌륭해요", tone: "success" };
  if (score >= 70) return { label: speak ? "잘 말했어요" : "잘 썼어요", tone: "accent" };
  if (score >= 55) return { label: "조금만 더", tone: "warning" };
  return { label: speak ? "다시 해 봐요" : "다시 써 봐요", tone: "danger" };
}

export const CORRECTION_KIND_LABEL: Record<HskEssayGrading["corrections"][number]["kind"], string> = {
  grammar: "문법",
  word: "단어",
  expression: "표현",
  punctuation: "문장부호",
  typo: "오자",
};

/** 쓰는 중인 글 (기기에 임시 저장, 제출하면 지운다) */
export const draftKey = (setId: string) => `daily:hsk-essay:${setId}`;

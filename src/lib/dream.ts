import type { DreamCategoryRow, DreamCellKind } from "@/lib/types";

/**
 * 꿈 만다라트 공통 상수. 화면과 서버(이야기 API)가 함께 쓴다.
 * 자리(position) 0~7 은 3×3 격자에서 왼쪽 위부터 시계 방향, 가운데는 꿈(또는 카테고리 이름).
 */

export const DREAM_COLORS = ["coral", "amber", "lime", "green", "teal", "blue", "violet", "pink"] as const;
export type DreamColor = (typeof DREAM_COLORS)[number];

const isColor = (c: string | null | undefined): c is DreamColor => !!c && (DREAM_COLORS as readonly string[]).includes(c);

/** 카테고리 색 (CSS 값). 고르지 않았으면 자리마다 다른 기본색 */
export function catColor(cat: Pick<DreamCategoryRow, "color" | "position"> | null | undefined) {
  if (!cat) return "var(--fg-subtle)";
  return `var(--cat-${isColor(cat.color) ? cat.color : DREAM_COLORS[cat.position % 8]})`;
}

export function defaultColor(position: number): DreamColor {
  return DREAM_COLORS[position % 8];
}

/** 처음 만들 때 고르는 카테고리 예시 */
export const CATEGORY_PRESETS: { name: string; emoji: string }[] = [
  { name: "경제", emoji: "💰" },
  { name: "건강", emoji: "💪" },
  { name: "인간관계", emoji: "🤝" },
  { name: "일·커리어", emoji: "💼" },
  { name: "배움", emoji: "📚" },
  { name: "마음", emoji: "🧘" },
  { name: "가족", emoji: "🏡" },
  { name: "취미·즐거움", emoji: "🎨" },
  { name: "생활·집", emoji: "🧹" },
  { name: "나눔", emoji: "🌱" },
];

/** 카테고리 이모지 고르기 판 */
export const CATEGORY_EMOJIS = [
  "💰", "📈", "💪", "🏃", "🥗", "😴", "🤝", "❤️",
  "💼", "💻", "🎯", "🛠️", "📚", "🧠", "🗣️", "✍️",
  "🧘", "🙏", "🌿", "☀️", "🏡", "👨‍👩‍👧", "🐶", "🧹",
  "🎨", "🎵", "📷", "✈️", "🌱", "🎁", "🌟", "✨",
] as const;

/** 3×3 격자에서 자리의 [줄, 칸] */
export const SLOT_GRID: readonly [number, number][] = [
  [0, 0], [0, 1], [0, 2], [1, 2], [2, 2], [2, 1], [2, 0], [1, 0],
];

/** 격자 [줄, 칸] → 자리 (가운데는 -1) */
export function slotOf(row: number, col: number) {
  return SLOT_GRID.findIndex(([r, c]) => r === row && c === col);
}

/** 3×3 격자를 그리는 순서: 왼쪽 위부터 줄마다. 값은 자리, 가운데는 -1 */
export const GRID_ORDER = [0, 1, 2, 7, -1, 3, 6, 5, 4] as const;

/** 확대 애니메이션의 시작점 (블록 자리) */
export function slotOrigin(position: number) {
  const [r, c] = SLOT_GRID[position] ?? [1, 1];
  return `${["left", "center", "right"][c]} ${["top", "center", "bottom"][r]}`;
}

export const CELL_KIND_LABEL: Record<DreamCellKind, string> = {
  note: "방향",
  habit: "반복",
  task: "한 번",
  number: "숫자",
};

export const CELL_KIND_HINT: Record<DreamCellKind, string> = {
  note: "아직 셀 수 없는 다짐이나 태도. 세지 않고 메모만 남겨요",
  habit: "정한 요일에 되풀이. 쓰기 화면 '오늘 이어간 활동'에서 체크해요",
  task: "끝나면 끝나는 일. 끝낸 날을 남겨요",
  number: "숫자로 잴 수 있는 목표. 값을 적으면 목표까지 얼마인지 세요",
};

/** 멈춤 표시 기준 (일) */
export const STALL_DAYS = 14;
/** 반복 칸 달성률을 보는 기간 (일) */
export const HABIT_WINDOW = 28;
/** 이보다 해야 하는 날이 적으면 % 대신 횟수로 */
export const HABIT_MIN_DUE = 4;
/** 지난 기간 대비 ↑↓ 를 붙이는 차이 (0~1) */
export const TREND_GAP = 0.15;
/** 주마다 집중 칸 */
export const FOCUS_MAX = 3;

/** 숫자를 짧게 (1,234 / 12.5) */
export function fmtNum(n: number | null | undefined) {
  if (n === null || n === undefined || Number.isNaN(n)) return "–";
  const r = Math.round(n * 100) / 100;
  return r.toLocaleString("ko-KR", { maximumFractionDigits: 2 });
}

export function pct(v: number | null | undefined) {
  return v === null || v === undefined ? "–" : `${Math.round(v * 100)}%`;
}

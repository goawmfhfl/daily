/**
 * 브랜드 시안 B "매일의 점" 팔레트
 * - 하루는 점 하나. 지나간 날은 별빛(밝은 글자색), 오늘은 노을 점.
 * - 라이트: 새벽 종이 / 다크: 밤하늘
 * - --brand(노을)는 점·그림 전용. 글자에는 대비를 맞춘 --accent 를 쓴다.
 * 이 값들은 아직 앱 전체(globals.css)에 들어가지 않았다. /design/brand 에서만 미리 본다.
 */

export type BrandTokens = Record<`--${string}`, string>;

/** 브랜드 대표 네 색 */
export const BRAND_COLORS = [
  { name: "밤", hex: "#161A2E", use: "글자 · 주요 버튼 · 다크 배경" },
  { name: "별빛", hex: "#F2ECE0", use: "라이트 배경 · 다크 글자 · 지나간 날" },
  { name: "노을", hex: "#FF8A3D", use: "오늘의 점 · 로고 점 · 강조 그림" },
  { name: "달빛", hex: "#8B90B0", use: "점을 잇는 선 · 보조 그림" },
] as const;

export const BRAND_LIGHT: BrandTokens = {
  "--bg": "#F6F2EA",
  "--surface": "#FFFDF9",
  "--surface-2": "#F0EBE1",
  "--surface-3": "#E7E1D5",
  "--border": "#E5DFD3",
  "--border-strong": "#CFC7B8",
  "--fg": "#161A2E",
  "--fg-muted": "#5B5F73",
  "--fg-subtle": "#8E92A3",
  "--primary": "#161A2E",
  "--primary-fg": "#F6F2EA",
  "--accent": "#B84A12",
  "--accent-soft": "#FDE8DA",
  "--accent-fg": "#FFFFFF",
  "--brand": "#FF8A3D",
  "--brand-line": "#8B90B0",
};

export const BRAND_DARK: BrandTokens = {
  "--bg": "#0F1222",
  "--surface": "#161A2E",
  "--surface-2": "#1D2238",
  "--surface-3": "#262B44",
  "--border": "#252A41",
  "--border-strong": "#363C58",
  "--fg": "#F2ECE0",
  "--fg-muted": "#A6A8B8",
  "--fg-subtle": "#6E7288",
  "--primary": "#F2ECE0",
  "--primary-fg": "#161A2E",
  "--accent": "#FF9A55",
  "--accent-soft": "#3A2416",
  "--accent-fg": "#161A2E",
  "--brand": "#FF8A3D",
  "--brand-line": "#5A6088",
};

/** 토큰 표에 보여 줄 이름 */
export const TOKEN_LABELS: [keyof BrandTokens, string][] = [
  ["--bg", "배경"],
  ["--surface", "표면"],
  ["--surface-2", "표면 2"],
  ["--border", "경계"],
  ["--fg", "글자"],
  ["--fg-muted", "보조 글자"],
  ["--fg-subtle", "흐린 글자"],
  ["--accent", "강조 글자"],
  ["--accent-soft", "강조 배경"],
  ["--brand", "노을 점"],
];

/** 검산한 대비 (WCAG). 노을(#FF8A3D)은 밝은 바탕에서 2.1:1 이라 글자에 쓰지 않는다 */
export const CONTRAST_NOTES = [
  { label: "밤 글자 / 새벽 종이", ratio: "15.4 : 1" },
  { label: "강조 글자 #B84A12 / 라이트 표면", ratio: "5.1 : 1" },
  { label: "밤 글자 / 노을 버튼", ratio: "7.3 : 1" },
  { label: "별빛 글자 / 밤하늘", ratio: "15.8 : 1" },
  { label: "강조 글자 #FF9A55 / 다크 표면", ratio: "8.2 : 1" },
  { label: "노을 / 새벽 종이 (그림 전용)", ratio: "2.1 : 1" },
];

/** CSS 변수 묶음 → style 문자열 */
export function cssVars(tokens: BrandTokens) {
  return Object.entries(tokens)
    .map(([k, v]) => `${k}:${v};`)
    .join("");
}

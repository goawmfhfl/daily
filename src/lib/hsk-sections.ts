/**
 * HSK 탭 안의 영역. 지금은 독해만 열려 있고, 듣기·쓰기·말하기는 같은 틀에 붙인다.
 *
 * 새 영역을 열 때:
 * 1. `src/app/(app)/chinese/hsk/<id>/page.tsx` 를 만든다
 * 2. 아래 `ready` 를 true 로 바꾼다 (공간 탭 막대·영역 탭이 알아서 따라온다)
 * 3. 필요하면 `prefetchRoute` 에 그 영역 데이터를 더한다
 */

export type HskSectionId = "reading" | "listening" | "writing" | "speaking";

export interface HskSection {
  id: HskSectionId;
  label: string;
  /** 시험지 표기 */
  zh: string;
  href: string;
  ready: boolean;
}

/** 첫 영역(독해)이 /chinese/hsk 자체를 쓴다. 나머지는 /chinese/hsk/<id> */
export const HSK_HOME = "/chinese/hsk";

export const HSK_SECTIONS: HskSection[] = [
  { id: "reading", label: "독해", zh: "阅读", href: HSK_HOME, ready: true },
  { id: "listening", label: "듣기", zh: "听力", href: `${HSK_HOME}/listening`, ready: false },
  { id: "writing", label: "쓰기", zh: "书写", href: `${HSK_HOME}/writing`, ready: false },
  { id: "speaking", label: "말하기", zh: "口语", href: `${HSK_HOME}/speaking`, ready: false },
];

/** 공간 탭 막대를 그대로 보여 줄 HSK 영역 주소 (열린 영역만) */
export const HSK_SECTION_PATHS = HSK_SECTIONS.filter((s) => s.ready && s.href !== HSK_HOME).map((s) => s.href);

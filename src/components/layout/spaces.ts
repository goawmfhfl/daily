import {
  CalendarCheck,
  Gauge,
  Grid3x3,
  Sparkles,
  BookOpen,
  BookOpenCheck,
  FileText,
  Languages,
  LayoutDashboard,
  Library,
  ListFilter,
  MessageSquareQuote,
  MessagesSquare,
  NotebookPen,
  PenLine,
  Quote,
  type LucideIcon,
} from "lucide-react";
import { HSK_HOME, HSK_SECTION_PATHS } from "@/lib/hsk-sections";

/**
 * Daily 의 네 공간. 성격이 다른 일을 공간으로 나누고, 공간 안에서 다시 탭으로 나눈다.
 * 사이드바·하단 탭·본문 위 탭 막대가 모두 이 표 하나로 그려진다.
 */

export type SpaceId = "journal" | "chinese" | "library" | "dream";

export interface SpaceTab {
  href: string;
  label: string;
  icon: LucideIcon;
  /** 탭 안의 영역 주소: 상세 화면이 아니라 탭 첫 화면처럼 탭 막대를 보여 준다 (HSK 듣기·쓰기 등) */
  sections?: string[];
}

export interface Space {
  id: SpaceId;
  label: string;
  /** 사이드바에 작게 붙는 성격 설명 */
  hint: string;
  icon: LucideIcon;
  tabs: SpaceTab[];
  /** 본문 폭 (탭 막대를 본문과 맞춘다) */
  width: string;
}

export const SPACES: Space[] = [
  {
    id: "journal",
    label: "기록",
    hint: "나를 연구하는 일기",
    icon: PenLine,
    width: "",
    tabs: [
      { href: "/", label: "쓰기", icon: PenLine },
      { href: "/dashboard", label: "대시보드", icon: LayoutDashboard },
      { href: "/notes", label: "활동 메모", icon: MessageSquareQuote },
      { href: "/reports", label: "리포트", icon: FileText },
      { href: "/entries", label: "기록 목록", icon: ListFilter },
    ],
  },
  {
    id: "chinese",
    label: "중국어",
    hint: "단어 · 번역 · 회화 · HSK",
    icon: Languages,
    width: "mx-auto max-w-3xl",
    tabs: [
      { href: "/chinese/vocab", label: "단어장", icon: BookOpen },
      { href: "/chinese/translate", label: "번역", icon: Languages },
      { href: "/chinese/talk", label: "회화", icon: MessagesSquare },
      { href: HSK_HOME, label: "HSK", icon: BookOpenCheck, sections: HSK_SECTION_PATHS },
    ],
  },
  {
    id: "library",
    label: "도서관",
    hint: "책과 인사이트",
    icon: Library,
    width: "mx-auto max-w-5xl",
    tabs: [
      { href: "/library", label: "서재", icon: Library },
      { href: "/library/quotes", label: "구절", icon: Quote },
      { href: "/library/reviews", label: "독후감", icon: NotebookPen },
    ],
  },
  {
    id: "dream",
    label: "꿈",
    hint: "만다라트 · 진척",
    icon: Sparkles,
    width: "mx-auto max-w-5xl",
    tabs: [
      { href: "/dream", label: "만다라트", icon: Grid3x3 },
      { href: "/dream/progress", label: "진척", icon: Gauge },
      { href: "/dream/review", label: "돌아보기", icon: CalendarCheck },
    ],
  },
];

function matches(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href + "/");
}

export interface SpaceLocation {
  space: Space;
  tab: SpaceTab;
  /** 탭 첫 화면인지 (상세 화면이면 false) */
  exact: boolean;
}

/** 경로가 속한 공간과 탭. 가장 길게 맞는 탭을 고른다 (/library/quotes 는 서재가 아니라 구절) */
export function locate(pathname: string): SpaceLocation | null {
  let best: SpaceLocation | null = null;
  for (const space of SPACES) {
    for (const tab of space.tabs) {
      if (!matches(pathname, tab.href)) continue;
      if (!best || tab.href.length > best.tab.href.length) {
        best = { space, tab, exact: pathname === tab.href || !!tab.sections?.includes(pathname) };
      }
    }
  }
  return best;
}

/** 마지막으로 본 화면 (공간별, 기기별) */
export const spaceMemoryKey = (id: SpaceId) => `daily:space:${id}`;

/** 저장된 경로가 그 공간 안일 때만 쓴다 */
export function validSpacePath(space: Space, path: string | null): path is string {
  return !!path && locate(path)?.space.id === space.id;
}

import type { BookNoteRow, BookRow, BookStatus } from "./types";

/* 도서관 공용 도우미 (서버·화면 함께) */

export const BOOK_STATUSES = ["reading", "done", "want"] as const satisfies readonly BookStatus[];

export const BOOK_STATUS_META: Record<BookStatus, { label: string; tone: string }> = {
  reading: { label: "읽는 중", tone: "bg-accent-soft text-accent" },
  done: { label: "다 읽음", tone: "bg-success-soft text-success" },
  want: { label: "읽고 싶음", tone: "bg-surface-2 text-muted" },
};

export const BOOK_LIMITS = {
  title: 200,
  author: 200,
  quote: 4000,
  thought: 8000,
  page: 20,
  review: 20000,
} as const;

/** 표지 주소. 표지가 바뀌면 경로가 바뀌므로 브라우저가 오래 캐시해도 된다 */
export function coverUrl(book: Pick<BookRow, "id" | "cover_path">): string | null {
  if (!book.cover_path) return null;
  const v = book.cover_path.split("/").pop()?.replace(/\.\w+$/, "") ?? "";
  return `/api/books/${book.id}/cover?v=${encodeURIComponent(v)}`;
}

/** 표지가 없을 때 제목으로 정하는 색 (같은 제목은 늘 같은 색) */
const COVER_HUES = [12, 28, 160, 190, 210, 250, 280, 330];
export function coverHue(title: string): number {
  let h = 0;
  for (const ch of title) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return COVER_HUES[h % COVER_HUES.length];
}

/** "123", "p.123", "123-124" 의 앞 숫자. 숫자가 없으면 null */
export function pageNumber(page: string): number | null {
  const m = page.match(/\d+/);
  return m ? Number(m[0]) : null;
}

export type NoteSort = "page" | "recent";

export function sortNotes(notes: BookNoteRow[], sort: NoteSort): BookNoteRow[] {
  const list = [...notes];
  if (sort === "recent") return list.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return list.sort((a, b) => {
    const pa = pageNumber(a.page);
    const pb = pageNumber(b.page);
    if (pa !== null && pb !== null && pa !== pb) return pa - pb;
    if (pa === null && pb !== null) return 1;
    if (pa !== null && pb === null) return -1;
    return a.created_at.localeCompare(b.created_at);
  });
}

/** 정리한 뒤 구절·생각·독후감이 바뀌었는지 */
export function insightStale(book: BookRow, notes: BookNoteRow[]): boolean {
  if (!book.insight_at) return false;
  const at = book.insight_at;
  if (book.review_updated_at && book.review_updated_at > at) return true;
  if (notes.some((n) => n.updated_at > at)) return true;
  // 정리에 쓴 구절을 지운 경우
  const ids = new Set(notes.map((n) => n.id));
  return (book.insight?.insights ?? []).some((i) => !ids.has(i.note_id));
}

/** 정리할 수 있는지: 구절이 하나 이상 있어야 한다 */
export function canSummarize(notes: BookNoteRow[]): boolean {
  return notes.length > 0;
}

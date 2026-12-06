"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookImage, Library, NotebookPen, Plus, Quote, Search, Sparkles } from "lucide-react";
import { BOOK_STATUSES, BOOK_STATUS_META } from "@/lib/library";
import { cn, relativeDayLabel, todayKey } from "@/lib/utils";
import { useLocalPref } from "@/lib/local-pref";
import { useBookNotes, useBooks } from "@/lib/query/hooks";
import type { BookNoteRow, BookRow, BookStatus } from "@/lib/types";
import { PageHeader, SectionTitle } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Segmented } from "@/components/ui/segmented";
import { Input, Select } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { PageSkeleton, QueryError } from "@/components/ui/query-state";
import { BookCover } from "@/components/library/book-cover";
import { BookFormDialog } from "@/components/library/book-form-dialog";
import {
  BOOKEND_W,
  Bookcase,
  Bookend,
  BookSpine,
  DIVIDER_W,
  Plank,
  SPINE_GAP,
  ShelfDivider,
  packRows,
  spineLabel,
  spineSize,
  useElementWidth,
} from "@/components/library/shelf";

/*
 * 도서관 공간: 서재(/library) · 구절(/library/quotes) · 독후감(/library/reviews).
 * 책과 구절을 한 번씩 받아(React Query) 세 탭과 책 상세가 함께 쓴다.
 */

function useLibrary() {
  const books = useBooks();
  const notes = useBookNotes();
  const failed = [books, notes].find((q) => q.isError);
  return {
    books: books.data,
    notes: notes.data,
    error: failed?.error ?? null,
    retry: () => {
      void books.refetch();
      void notes.refetch();
    },
  };
}

function notesByBook(notes: BookNoteRow[]) {
  const map = new Map<string, BookNoteRow[]>();
  for (const n of notes) map.set(n.book_id, [...(map.get(n.book_id) ?? []), n]);
  return map;
}

/** 도서관 화면 제목: 책 글씨(명조)로 */
function LibraryHeader({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) {
  return (
    <PageHeader
      eyebrow={<span className="tracking-[0.2em]">LIBRARY</span>}
      title={<span className="font-serif font-bold tracking-[-0.03em]">{title}</span>}
      description={description}
      action={action}
    />
  );
}

/* ───────────────────────── 서재 ───────────────────────── */

type ShelfFilter = "all" | BookStatus;
const SHELF_FILTERS = ["all", ...BOOK_STATUSES] as const;
type ShelfMode = "spine" | "cover";
/** auto: 고르지 않았으면 책이 적을 땐 표지로, 많아지면 책등으로 꽂는다 */
const SHELF_MODES = ["auto", "spine", "cover"] as const;
const SPINE_FROM = 12;

export function LibraryShelfView() {
  const router = useRouter();
  const { books, notes, error, retry } = useLibrary();
  const [filter, setFilter] = useLocalPref<ShelfFilter>("daily:library-filter", "all", SHELF_FILTERS);
  const [storedMode, setMode] = useLocalPref<ShelfMode | "auto">("daily:library-mode", "auto", SHELF_MODES);
  const mode: ShelfMode = storedMode !== "auto" ? storedMode : (books?.length ?? 0) >= SPINE_FROM ? "spine" : "cover";
  /** 책 추가 창 (열 때마다 새 key) */
  const [dialog, setDialog] = React.useState<number | null>(null);

  const openAdd = () => setDialog(Date.now());

  return (
    <div className="space-y-8">
      <LibraryHeader
        title="나의 서재"
        description="읽고 있는 책과 다 읽은 책, 읽고 싶은 책을 꽂아 둡니다. 책을 누르면 구절과 생각, 독후감을 남길 수 있어요."
        action={
          <Button onClick={openAdd}>
            <Plus className="size-4" /> 책 추가
          </Button>
        }
      />

      {error ? (
        <QueryError error={error} onRetry={retry} />
      ) : !books || !notes ? (
        <PageSkeleton />
      ) : books.length === 0 ? (
        <EmptyShelf onAdd={openAdd} />
      ) : (
        <Shelf books={books} notes={notes} filter={filter} onFilter={setFilter} mode={mode} onMode={setMode} />
      )}

      {dialog !== null && (
        <BookFormDialog
          key={dialog}
          open
          onClose={() => setDialog(null)}
          onSaved={(b) => router.push(`/library/${b.id}`)}
        />
      )}
    </div>
  );
}

function EmptyShelf({ onAdd }: { onAdd: () => void }) {
  return (
    <Bookcase>
      <div className="flex flex-col items-center px-2 pb-6 pt-10 text-center">
        <Library className="size-6 text-subtle" />
        <p className="mt-3 font-serif text-heading font-semibold">아직 서재가 비어 있어요</p>
        <p className="mt-1 max-w-xs text-caption text-muted text-balance">
          지금 읽고 있는 책부터 한 권 꽂아 보세요. 표지는 나중에 넣어도 돼요.
        </p>
        <Button onClick={onAdd} className="mt-4">
          <Plus className="size-4" /> 첫 책 추가
        </Button>
      </div>
      <div className="flex justify-end pr-2">
        <Bookend />
      </div>
      <Plank />
      <div className="h-6" />
    </Bookcase>
  );
}

function Shelf({
  books,
  notes,
  filter,
  onFilter,
  mode,
  onMode,
}: {
  books: BookRow[];
  notes: BookNoteRow[];
  filter: ShelfFilter;
  onFilter: (f: ShelfFilter) => void;
  mode: ShelfMode;
  onMode: (m: ShelfMode) => void;
}) {
  const byBook = React.useMemo(() => notesByBook(notes), [notes]);
  const count = (s: BookStatus) => books.filter((b) => b.status === s).length;
  const groups = filter === "all" ? BOOK_STATUSES.filter((s) => count(s) > 0) : [filter];
  const [measure, width] = useElementWidth<HTMLDivElement>();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          <Chip size="sm" selected={filter === "all"} onClick={() => onFilter("all")}>
            전체 {books.length}
          </Chip>
          {BOOK_STATUSES.map((s) => (
            <Chip key={s} size="sm" selected={filter === s} onClick={() => onFilter(s)}>
              {BOOK_STATUS_META[s].label} {count(s)}
            </Chip>
          ))}
        </div>
        <Segmented<ShelfMode>
          value={mode}
          onChange={onMode}
          size="sm"
          options={[
            { value: "spine", label: "책등", icon: <Library className="size-3.5" /> },
            { value: "cover", label: "표지", icon: <BookImage className="size-3.5" /> },
          ]}
        />
      </div>

      <Bookcase>
        {/* 선반 한 줄의 너비를 재는 자리 (책장 안쪽 여백을 뺀 폭) */}
        <div ref={measure} aria-hidden className="h-0" />
        {width !== null &&
          (groups.length === 1 && count(groups[0]) === 0 ? (
            <>
              <div className="flex h-44 items-end justify-between gap-4 pl-1">
                <p className="self-center text-caption text-subtle">{BOOK_STATUS_META[groups[0]].label} 책이 아직 없어요.</p>
                <Bookend />
              </div>
              <Plank />
            </>
          ) : (
            <ShelfRows
              slots={groups.flatMap((s): Slot[] => {
                const list = books.filter((b) => b.status === s);
                return [{ kind: "divider", status: s, count: list.length }, ...list.map((book): Slot => ({ kind: "book", book }))];
              })}
              mode={mode}
              byBook={byBook}
              width={width}
            />
          ))}
        <div className="h-7 sm:h-8" />
      </Bookcase>
    </div>
  );
}

/** 선반에 놓는 것: 분류 카드 또는 책 */
type Slot = { kind: "divider"; status: BookStatus; count: number } | { kind: "book"; book: BookRow };

/**
 * 책장 줄: 분류 카드와 책을 앞에서부터 줄마다 채우고 줄마다 선반을 깐다.
 * 책등: 두께가 다른 책을 세로로 꽂는다 / 표지: 같은 폭으로 앞을 보게 세우고 선반 아래 제목표를 단다.
 */
function ShelfRows({
  slots,
  mode,
  byBook,
  width,
}: {
  slots: Slot[];
  mode: ShelfMode;
  byBook: Map<string, BookNoteRow[]>;
  width: number;
}) {
  const narrow = width < 480;
  const spine = mode === "spine";
  const scale = narrow ? 0.84 : width < 760 ? 1 : 1.18;
  const gap = spine ? SPINE_GAP : narrow ? 12 : 22;
  // 표지 폭: 한 줄에 몇 권 서는지로 정한다 (분류 카드 자리는 따로)
  const min = narrow ? 76 : 112;
  const cols = Math.max(2, Math.min(7, Math.floor((width - DIVIDER_W) / (min + gap))));
  const coverW = Math.floor((width - DIVIDER_W - gap * cols) / cols);
  const coverH = Math.round(coverW * 1.5);
  // 분류 카드는 양옆에 틈을 조금 더 둔다
  const dividerSpace = DIVIDER_W + (spine ? 10 : 0);
  const widthOf = (s: Slot) =>
    s.kind === "divider" ? dividerSpace : spine ? Math.round(spineSize(s.book).w * scale) : coverW;
  const rows = packRows(slots, widthOf, width, gap, (s) => s.kind === "divider");
  const dividerH = spine ? Math.round(128 * scale) : Math.round(coverH * 0.72);
  const notesOf = (b: BookRow) => byBook.get(b.id)?.length ?? 0;
  const keyOf = (s: Slot) => (s.kind === "divider" ? `d-${s.status}` : s.book.id);

  return (
    <ul>
      {rows.map((row, r) => {
        const used = row.reduce((sum, s) => sum + widthOf(s) + gap, 0);
        const bookend = r === rows.length - 1 && used + BOOKEND_W + 6 <= width;
        return (
          <li key={keyOf(row[0])}>
            <div className={cn("flex items-end", spine ? "pt-8" : "pt-7")} style={{ gap }}>
              {row.map((s) =>
                s.kind === "divider" ? (
                  <span key={keyOf(s)} className={cn("flex", spine && "px-[5px]")}>
                    <ShelfDivider status={s.status} label={BOOK_STATUS_META[s.status].label} count={s.count} height={dividerH} />
                  </span>
                ) : spine ? (
                  <BookSpine key={s.book.id} book={s.book} notes={notesOf(s.book)} scale={scale} />
                ) : (
                  <Link
                    key={s.book.id}
                    href={`/library/${s.book.id}`}
                    aria-label={spineLabel(s.book, notesOf(s.book))}
                    className="group block shrink-0 outline-none"
                    style={{ width: coverW }}
                  >
                    <BookCover
                      book={s.book}
                      className="rounded-b-[2px] transition-transform duration-200 group-hover:-translate-y-1.5 group-focus-visible:-translate-y-1.5 group-focus-visible:ring-2 group-focus-visible:ring-accent/60"
                    />
                  </Link>
                ),
              )}
              {bookend && <Bookend scale={spine ? scale : coverH / 180} />}
            </div>
            <Plank />
            {/* 표지: 선반 앞 제목표 (화면 읽기는 위 표지 링크가 맡는다) */}
            {!spine && (
              <div className="flex pb-1 pt-3" style={{ gap }} aria-hidden>
                {row.map((s) =>
                  s.kind === "divider" ? (
                    <span key={keyOf(s)} className="shrink-0" style={{ width: DIVIDER_W }} />
                  ) : (
                    <Link
                      key={s.book.id}
                      href={`/library/${s.book.id}`}
                      tabIndex={-1}
                      className="block min-w-0 shrink-0"
                      style={{ width: coverW }}
                    >
                      <p className="line-clamp-2 font-serif text-caption font-semibold leading-snug">{s.book.title}</p>
                      {s.book.author && <p className="mt-0.5 truncate text-micro text-muted">{s.book.author}</p>}
                      <BookMarks book={s.book} notes={notesOf(s.book)} />
                    </Link>
                  ),
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function BookMarks({ book, notes }: { book: BookRow; notes: number }) {
  if (!notes && !book.review.trim() && !book.insight) return null;
  return (
    <p className="mt-1 flex items-center gap-2 text-micro text-subtle">
      {notes > 0 && (
        <span className="inline-flex items-center gap-0.5 tabular">
          <Quote className="size-3" /> {notes}
        </span>
      )}
      {book.review.trim() && <NotebookPen className="size-3" />}
      {book.insight && <Sparkles className="size-3 text-accent" />}
    </p>
  );
}

/* ───────────────────────── 구절 모음 ───────────────────────── */

export function LibraryQuotesView() {
  const { books, notes, error, retry } = useLibrary();
  return (
    <div className="space-y-8">
      <LibraryHeader
        title="밑줄 친 문장들"
        description="모든 책에서 남긴 구절과 생각을 한곳에서 다시 읽습니다. 누르면 그 책으로 갑니다."
      />
      {error ? (
        <QueryError error={error} onRetry={retry} />
      ) : !books || !notes ? (
        <PageSkeleton />
      ) : notes.length === 0 ? (
        <EmptyState
          icon={<Quote className="size-5" />}
          title="아직 남긴 구절이 없어요"
          description="서재에서 책을 열고 인상 깊었던 구절을 옮겨 적어 보세요."
          action={
            <Link href="/library" className="text-caption font-medium text-accent hover:underline">
              서재로 가기
            </Link>
          }
        />
      ) : (
        <QuoteList books={books} notes={notes} />
      )}
    </div>
  );
}

function QuoteList({ books, notes }: { books: BookRow[]; notes: BookNoteRow[] }) {
  const [q, setQ] = React.useState("");
  const [bookId, setBookId] = React.useState("all");
  const bookMap = React.useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);
  const counts = React.useMemo(() => notesByBook(notes), [notes]);
  const today = todayKey();

  const filtered = React.useMemo(() => {
    const needle = q.trim().toLowerCase();
    return notes.filter((n) => {
      if (bookId !== "all" && n.book_id !== bookId) return false;
      if (!needle) return true;
      const b = bookMap.get(n.book_id);
      return (
        n.quote.toLowerCase().includes(needle) ||
        n.thought.toLowerCase().includes(needle) ||
        !!b?.title.toLowerCase().includes(needle) ||
        !!b?.author.toLowerCase().includes(needle)
      );
    });
  }, [notes, q, bookId, bookMap]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="구절, 생각, 책 제목으로 찾기" className="pl-9" />
        </div>
        <Select value={bookId} onChange={(e) => setBookId(e.target.value)} className="sm:w-56" aria-label="책 고르기">
          <option value="all">모든 책 ({notes.length})</option>
          {books
            .filter((b) => counts.has(b.id))
            .map((b) => (
              <option key={b.id} value={b.id}>
                {b.title} ({counts.get(b.id)?.length})
              </option>
            ))}
        </Select>
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border-strong/70 px-4 py-10 text-center text-caption text-muted">
          조건에 맞는 구절이 없어요.
        </p>
      ) : (
        <ul className="columns-1 gap-4 md:columns-2 [&>li]:mb-4">
          {filtered.map((n) => {
            const b = bookMap.get(n.book_id);
            return (
              <li key={n.id} className="break-inside-avoid">
                <Link
                  href={`/library/${n.book_id}`}
                  className="group relative block overflow-hidden rounded-md border border-border bg-surface px-5 pb-4 pt-6 shadow-sm transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-md"
                >
                  {/* 책갈피 끈 */}
                  <span aria-hidden className="absolute right-5 top-0 h-5 w-2 bg-accent/70 [clip-path:polygon(0_0,100%_0,100%_100%,50%_75%,0_100%)]" />
                  <span aria-hidden className="pointer-events-none absolute left-3 top-0.5 select-none font-serif text-[2.75rem] leading-none text-accent/25">
                    “
                  </span>
                  <blockquote className="relative whitespace-pre-line font-serif text-[1.0625rem] leading-[1.9] text-foreground">
                    <span className="highlight-marker">{n.quote}</span>
                  </blockquote>
                  {n.thought.trim() && (
                    <p className="mt-4 line-clamp-4 whitespace-pre-line border-l-2 border-dashed border-border-strong pl-3 text-caption leading-relaxed text-muted">
                      {n.thought}
                    </p>
                  )}
                  {b && (
                    <div className="mt-4 flex items-center gap-2.5 border-t border-border pt-3">
                      <BookCover book={b} size="sm" className="w-6" />
                      <p className="min-w-0 flex-1 truncate text-micro text-subtle">
                        <span className="font-serif font-semibold text-muted">『{b.title}』</span>
                        {n.page && <span className="ml-1 tabular">p.{n.page.replace(/^p\.?\s*/i, "")}</span>}
                      </p>
                      <span className="shrink-0 text-micro text-subtle">
                        {relativeDayLabel(todayKey(new Date(n.created_at)), today)}
                      </span>
                    </div>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* ───────────────────────── 독후감 모음 ───────────────────────── */

export function LibraryReviewsView() {
  const { books, notes, error, retry } = useLibrary();
  return (
    <div className="space-y-8">
      <LibraryHeader title="책이 남긴 것" description="책마다 쓴 독후감과 AI 인사이트 정리를 모아 봅니다." />
      {error ? (
        <QueryError error={error} onRetry={retry} />
      ) : !books || !notes ? (
        <PageSkeleton />
      ) : (
        <ReviewList books={books} notes={notes} />
      )}
    </div>
  );
}

/** 도서 카드 위 상태 도장 */
const STAMP: Record<BookStatus, string> = {
  reading: "text-accent",
  done: "text-success",
  want: "text-muted",
};

function ReviewList({ books, notes }: { books: BookRow[]; notes: BookNoteRow[] }) {
  const counts = React.useMemo(() => notesByBook(notes), [notes]);
  const written = books
    .filter((b) => b.review.trim() || b.insight)
    .sort((a, b) => (b.review_updated_at ?? b.insight_at ?? "").localeCompare(a.review_updated_at ?? a.insight_at ?? ""));
  // 다 읽었거나 구절을 많이 남겼는데 아직 독후감이 없는 책
  const todo = books.filter((b) => !b.review.trim() && (b.status === "done" || (counts.get(b.id)?.length ?? 0) >= 3));
  const today = todayKey();

  if (written.length === 0 && todo.length === 0) {
    return (
      <EmptyState
        icon={<NotebookPen className="size-5" />}
        title="아직 쓴 독후감이 없어요"
        description="책을 다 읽으면 책 상세의 '독후감' 탭에서 생각을 정리하고, AI로 인사이트를 모아 볼 수 있어요."
        action={
          <Link href="/library" className="text-caption font-medium text-accent hover:underline">
            서재로 가기
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-10">
      {todo.length > 0 && (
        <section className="space-y-3">
          <SectionTitle>{`써 볼 책 ${todo.length}`}</SectionTitle>
          {/* 몇 권 안 되면 작은 책장, 많으면 옆으로 넘겨 본다 */}
          <Bookcase className="w-fit max-w-full px-0 sm:px-0">
            <div className="overflow-x-auto [scrollbar-width:thin]">
              <div className="w-max min-w-full px-3.5 sm:px-6">
                <ul className="flex items-end gap-4 pt-5 sm:gap-5">
                  {todo.map((b) => (
                    <li key={b.id} className="w-24 shrink-0 sm:w-28">
                      <Link href={`/library/${b.id}/review`} aria-label={`『${b.title}』 독후감 쓰기`} className="group block outline-none">
                        <BookCover
                          book={b}
                          className="rounded-b-[2px] transition-transform group-hover:-translate-y-1 group-focus-visible:-translate-y-1 group-focus-visible:ring-2 group-focus-visible:ring-accent/60"
                        />
                      </Link>
                    </li>
                  ))}
                  <li aria-hidden className="pl-1 sm:pl-2">
                    <Bookend scale={0.8} />
                  </li>
                </ul>
                <Plank />
                <ul className="flex gap-4 pb-5 pr-10 pt-3 sm:gap-5 sm:pr-12" aria-hidden>
                  {todo.map((b) => (
                    <li key={b.id} className="w-24 shrink-0 sm:w-28">
                      <Link href={`/library/${b.id}/review`} tabIndex={-1} className="block">
                        <p className="line-clamp-2 font-serif text-caption font-semibold leading-snug">{b.title}</p>
                        <p className="mt-0.5 text-micro font-medium text-accent">독후감 쓰기 →</p>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Bookcase>
        </section>
      )}

      {written.length > 0 && (
        <section className="space-y-3">
          <SectionTitle>{`쓴 독후감 ${written.length}`}</SectionTitle>
          <ul className="space-y-4">
            {written.map((b) => {
              const at = b.review_updated_at ?? b.insight_at;
              return (
                <li key={b.id}>
                  <Link
                    href={`/library/${b.id}/review`}
                    className="group relative flex gap-4 overflow-hidden rounded-md border border-border bg-surface px-4 py-4 shadow-sm transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-md sm:gap-5 sm:px-5"
                  >
                    {/* 도서 카드 윗선 */}
                    <span aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-accent/60" />
                    <BookCover book={b} className="w-16 self-start transition-transform group-hover:-translate-y-0.5 sm:w-20" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="line-clamp-2 font-serif text-heading font-bold leading-snug">{b.title}</p>
                          {b.author && <p className="mt-0.5 truncate text-caption text-subtle">{b.author}</p>}
                        </div>
                        <span
                          className={cn(
                            "mt-0.5 shrink-0 -rotate-6 rounded-[3px] border-[1.5px] border-current px-1.5 py-0.5 text-[0.625rem] font-bold tracking-[0.12em] opacity-80",
                            STAMP[b.status],
                          )}
                        >
                          {BOOK_STATUS_META[b.status].label}
                        </span>
                      </div>
                      {b.insight?.headline && (
                        <p className="mt-3 flex gap-1.5 text-caption font-medium text-accent">
                          <Sparkles className="mt-0.5 size-3.5 shrink-0" />
                          <span className="line-clamp-2">{b.insight.headline}</span>
                        </p>
                      )}
                      {b.review.trim() ? (
                        <p className="paper-lines mt-2 line-clamp-3 whitespace-pre-line font-serif text-caption text-muted [--line:1.95em]">
                          {b.review}
                        </p>
                      ) : (
                        <p className="mt-2 text-caption text-subtle">독후감은 아직 쓰지 않았어요.</p>
                      )}
                      <p className="mt-2.5 text-micro tabular text-subtle">
                        {b.review.trim() && `${b.review.trim().length.toLocaleString()}자 · `}
                        {at && relativeDayLabel(todayKey(new Date(at)), today)}
                      </p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Library, NotebookPen, Plus, Quote, Search, Sparkles } from "lucide-react";
import { BOOK_STATUSES, BOOK_STATUS_META } from "@/lib/library";
import { cn, relativeDayLabel, todayKey } from "@/lib/utils";
import { useLocalPref } from "@/lib/local-pref";
import { useBookNotes, useBooks } from "@/lib/query/hooks";
import type { BookNoteRow, BookRow, BookStatus } from "@/lib/types";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Input, Select } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { PageSkeleton, QueryError } from "@/components/ui/query-state";
import { BookCover } from "@/components/library/book-cover";
import { BookFormDialog } from "@/components/library/book-form-dialog";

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

/** 도서관 화면 제목은 책 글씨(명조)로 */
const serifTitle = (t: string) => <span className="font-serif font-bold tracking-[-0.03em]">{t}</span>;

/** 칸 제목: 명조 이름 · 권수 · 오른쪽으로 이어지는 가는 선 */
function ShelfHeading({ label, count }: { label: string; count: number }) {
  return (
    <div className="flex items-center gap-3">
      <h2 className="font-serif text-heading font-semibold">{label}</h2>
      <span className="text-caption font-medium tabular text-subtle">{count}</span>
      <span aria-hidden className="h-px flex-1 bg-border" />
    </div>
  );
}

/** 책 아래 한 줄: 언제부터 읽는지, 언제 다 읽었는지 */
function readingDate(book: BookRow) {
  const d = book.status === "reading" ? book.started_on : book.status === "done" ? book.finished_on : null;
  if (!d) return null;
  const [y, m, day] = d.split("-");
  const date = y === String(new Date().getFullYear()) ? `${Number(m)}월 ${Number(day)}일` : `${y}.${m}.${day}`;
  return book.status === "reading" ? `${date}부터` : `${date} 완독`;
}

/* ───────────────────────── 서재 ───────────────────────── */

type ShelfFilter = "all" | BookStatus;
const SHELF_FILTERS = ["all", ...BOOK_STATUSES] as const;

export function LibraryShelfView() {
  const router = useRouter();
  const { books, notes, error, retry } = useLibrary();
  const [filter, setFilter] = useLocalPref<ShelfFilter>("daily:library-filter", "all", SHELF_FILTERS);
  /** 책 추가 창 (열 때마다 새 key) */
  const [dialog, setDialog] = React.useState<number | null>(null);

  const openAdd = () => setDialog(Date.now());

  return (
    <div className="space-y-8">
      <PageHeader
        title={serifTitle("나의 서재")}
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
        <EmptyState
          icon={<Library className="size-5" />}
          title="아직 서재가 비어 있어요"
          description="지금 읽고 있는 책부터 한 권 꽂아 보세요. 표지는 나중에 넣어도 돼요."
          action={
            <Button onClick={openAdd}>
              <Plus className="size-4" /> 첫 책 추가
            </Button>
          }
        />
      ) : (
        <Shelf books={books} notes={notes} filter={filter} onFilter={setFilter} />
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

function Shelf({
  books,
  notes,
  filter,
  onFilter,
}: {
  books: BookRow[];
  notes: BookNoteRow[];
  filter: ShelfFilter;
  onFilter: (f: ShelfFilter) => void;
}) {
  const byBook = React.useMemo(() => notesByBook(notes), [notes]);
  const count = (s: BookStatus) => books.filter((b) => b.status === s).length;
  const groups = filter === "all" ? BOOK_STATUSES : [filter];

  return (
    <div className="space-y-10">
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

      {groups.map((s) => {
        const list = books.filter((b) => b.status === s);
        if (list.length === 0) {
          return filter === "all" ? null : (
            <p key={s} className="rounded-lg border border-dashed border-border-strong/70 px-4 py-10 text-center text-caption text-muted">
              {BOOK_STATUS_META[s].label} 책이 없어요.
            </p>
          );
        }
        return (
          <section key={s} className="space-y-5">
            {filter === "all" && <ShelfHeading label={BOOK_STATUS_META[s].label} count={list.length} />}
            <ul className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {list.map((b) => (
                <li key={b.id}>
                  <ShelfBook book={b} notes={byBook.get(b.id)?.length ?? 0} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function ShelfBook({ book, notes }: { book: BookRow; notes: number }) {
  const date = readingDate(book);
  return (
    <Link href={`/library/${book.id}`} className="group block outline-none">
      <BookCover
        book={book}
        className="transition-[transform,box-shadow] duration-200 group-hover:-translate-y-1 group-hover:shadow-[0_2px_4px_rgb(0_0_0/0.12),0_20px_32px_-14px_rgb(0_0_0/0.5)] group-focus-visible:ring-2 group-focus-visible:ring-accent/50"
      />
      <p className="mt-3.5 line-clamp-2 font-serif text-body font-semibold leading-snug">{book.title}</p>
      {book.author && <p className="mt-0.5 truncate text-caption text-muted">{book.author}</p>}
      <p className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-micro text-subtle">
        {date && <span className="tabular">{date}</span>}
        {notes > 0 && (
          <span className="inline-flex items-center gap-1">
            <Quote className="size-3" /> {notes}
          </span>
        )}
        {book.review.trim() && (
          <span className="inline-flex items-center gap-1" title="독후감 있음">
            <NotebookPen className="size-3" /> 독후감
          </span>
        )}
        {book.insight && (
          <span className="inline-flex items-center gap-1 text-accent" title="AI 인사이트 정리 있음">
            <Sparkles className="size-3" />
          </span>
        )}
      </p>
    </Link>
  );
}

/* ───────────────────────── 구절 모음 ───────────────────────── */

export function LibraryQuotesView() {
  const { books, notes, error, retry } = useLibrary();
  return (
    <div className="space-y-8">
      <PageHeader
        title={serifTitle("밑줄 친 문장들")}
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
                  className="surface-card block px-5 py-4 transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-md"
                >
                  <blockquote className="whitespace-pre-line border-l-2 border-accent/60 pl-3.5 font-serif text-body leading-[1.85] text-foreground">
                    {n.quote}
                  </blockquote>
                  {n.thought.trim() && (
                    <p className="mt-3 line-clamp-4 whitespace-pre-line text-caption leading-relaxed text-muted">{n.thought}</p>
                  )}
                  {b && (
                    <div className="mt-4 flex items-center gap-2.5 border-t border-border pt-3">
                      <BookCover book={b} size="sm" className="w-6" />
                      <p className="min-w-0 flex-1 truncate text-micro text-subtle">
                        <span className="font-serif font-semibold text-muted">『{b.title}』</span>
                        {n.page && ` · p.${n.page.replace(/^p\.?\s*/i, "")}`}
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
      <PageHeader
        title={serifTitle("책이 남긴 것")}
        description="책마다 쓴 독후감과 AI 인사이트 정리를 모아 봅니다."
      />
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
        <section className="space-y-4">
          <ShelfHeading label="써 볼 책" count={todo.length} />
          <ul className="flex gap-4 overflow-x-auto pb-2 [scrollbar-width:thin]">
            {todo.map((b) => (
              <li key={b.id} className="w-28 shrink-0">
                <Link href={`/library/${b.id}/review`} className="group block">
                  <BookCover book={b} className="transition-transform group-hover:-translate-y-0.5" />
                  <p className="mt-2 line-clamp-2 font-serif text-caption font-semibold leading-snug">{b.title}</p>
                  <p className="mt-0.5 text-micro text-accent">독후감 쓰기 →</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {written.length > 0 && (
        <section className="space-y-4">
          <ShelfHeading label="쓴 독후감" count={written.length} />
          <ul className="space-y-3">
            {written.map((b) => {
              const at = b.review_updated_at ?? b.insight_at;
              return (
                <li key={b.id}>
                  <Link
                    href={`/library/${b.id}/review`}
                    className="surface-card flex gap-5 px-5 py-4 transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-md"
                  >
                    <BookCover book={b} className="w-16 sm:w-20" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <p className="truncate font-serif text-body font-semibold">{b.title}</p>
                        {b.author && <p className="shrink-0 truncate text-caption text-subtle">{b.author}</p>}
                      </div>
                      {b.insight?.headline && (
                        <p className="mt-2 flex gap-1.5 text-caption font-medium text-accent">
                          <Sparkles className="mt-0.5 size-3.5 shrink-0" />
                          <span className="line-clamp-2">{b.insight.headline}</span>
                        </p>
                      )}
                      {b.review.trim() ? (
                        <p className="mt-2 line-clamp-3 whitespace-pre-line text-caption leading-relaxed text-muted">{b.review}</p>
                      ) : (
                        <p className="mt-2 text-caption text-subtle">독후감은 아직 쓰지 않았어요.</p>
                      )}
                      <p className="mt-2 text-micro text-subtle">
                        <span className={cn("mr-2 rounded-full px-1.5 py-0.5 font-semibold", BOOK_STATUS_META[b.status].tone)}>
                          {BOOK_STATUS_META[b.status].label}
                        </span>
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

"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, BookX, ImagePlus, NotebookPen, Pencil, Quote, Trash2 } from "lucide-react";
import { BOOK_STATUSES, BOOK_STATUS_META } from "@/lib/library";
import { cn, todayKey } from "@/lib/utils";
import { useBookNotes, useBooks, useDeleteBook, useMe, useSetBookCover, useUpdateBook, type BookPatch } from "@/lib/query/hooks";
import type { BookNoteRow, BookRow, BookStatus } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { Spinner } from "@/components/ui/spinner";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { PageSkeleton, QueryError } from "@/components/ui/query-state";
import { useToast } from "@/components/ui/toast";
import { BookCover } from "@/components/library/book-cover";
import { BookFormDialog } from "@/components/library/book-form-dialog";
import { shrinkImage } from "@/components/library/cover-picker";
import { BookNotes } from "@/components/library/book-notes";
import { Plank } from "@/components/library/shelf";
import { BookReview } from "@/components/library/book-review";

/** 책 하나의 데이터: 목록 캐시에서 꺼낸다 (서재에서 들어오면 추가 요청 없음) */
function useBook(id: string) {
  const books = useBooks();
  const notes = useBookNotes();
  const book = books.data?.find((b) => b.id === id);
  const bookNotes = React.useMemo(() => notes.data?.filter((n) => n.book_id === id) ?? [], [notes.data, id]);
  return { books, notes, book, bookNotes };
}

/**
 * 책 상세의 틀 (/library/[id] 레이아웃): 표지·제목·상태 머리와 책 안 탭(구절과 생각 · 독후감).
 * 탭을 오가도 머리는 그대로 있고 아래만 바뀐다.
 */
export function BookShell({ id, children }: { id: string; children: React.ReactNode }) {
  const { books, notes, book, bookNotes } = useBook(id);
  const failed = [books, notes].find((q) => q.isError);

  if (failed) {
    return (
      <QueryError
        error={failed.error}
        onRetry={() => {
          void books.refetch();
          void notes.refetch();
        }}
      />
    );
  }
  if (!books.data || !notes.data) return <PageSkeleton />;
  if (!book) {
    return (
      <div className="space-y-6">
        <BackToShelf />
        <EmptyState
          icon={<BookX className="size-5" />}
          title="책을 찾을 수 없어요"
          description="지워졌거나 주소가 잘못되었어요."
          action={
            <Link href="/library" className="text-caption font-medium text-accent hover:underline">
              서재로 가기
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="space-y-6">
        <BackToShelf />
        <BookHeader book={book} notes={bookNotes} />
      </div>
      <BookTabs book={book} notes={bookNotes} />
      {children}
    </div>
  );
}

function BackToShelf() {
  return (
    <Link href="/library" className="inline-flex items-center gap-1 text-caption font-medium text-muted transition-colors hover:text-foreground">
      <ArrowLeft className="size-4" /> 서재
    </Link>
  );
}

const fmt = (d: string) => d.replaceAll("-", ".");

function period(book: BookRow) {
  if (book.status === "want") return "읽고 싶은 책";
  if (book.started_on && book.finished_on) return `${fmt(book.started_on)} – ${fmt(book.finished_on)}`;
  if (book.finished_on) return `${fmt(book.finished_on)} 다 읽음`;
  if (book.started_on) return `${fmt(book.started_on)}부터 읽는 중`;
  return BOOK_STATUS_META[book.status].label;
}

function BookHeader({ book, notes }: { book: BookRow; notes: BookNoteRow[] }) {
  const toast = useToast();
  const router = useRouter();
  const update = useUpdateBook();
  const del = useDeleteBook();
  const [editing, setEditing] = React.useState<number | null>(null);
  const [confirm, setConfirm] = React.useState(false);

  function changeStatus(s: BookStatus) {
    const patch: BookPatch = { status: s };
    const today = todayKey();
    if (s === "reading" && !book.started_on) patch.started_on = today;
    if (s === "done" && !book.finished_on) patch.finished_on = today;
    if (s !== "done") patch.finished_on = null;
    update.mutate(
      { id: book.id, ...patch },
      {
        onSuccess: () =>
          s === "done" &&
          toast.push({ tone: "success", title: "다 읽었어요", description: "독후감 탭에서 남은 생각을 정리해 보세요." }),
        onError: (e) => toast.push({ tone: "error", title: "바꾸지 못했습니다", description: e.message }),
      },
    );
  }

  return (
    <header className="flex gap-5 sm:gap-8">
      {/* 표지는 작은 선반 위에 세워 둔다 */}
      <div className="w-24 shrink-0 self-start sm:w-36">
        <QuickCover book={book} />
        <Plank flush={false} className="-mx-2.5 rounded-[2px] sm:-mx-4" />
      </div>
      <div className="min-w-0 flex-1 sm:py-1">
        <h1 className="font-serif text-title font-bold leading-tight tracking-[-0.03em] [overflow-wrap:anywhere] sm:text-display">{book.title}</h1>
        {book.author && <p className="mt-1.5 text-body text-muted">{book.author}</p>}
        <div className="mt-4">
          <Segmented<BookStatus>
            value={book.status}
            onChange={changeStatus}
            size="sm"
            options={BOOK_STATUSES.map((s) => ({ value: s, label: BOOK_STATUS_META[s].label }))}
          />
        </div>
        <p className="mt-3 text-caption text-subtle">
          {period(book)}
          {notes.length > 0 && <span className="ml-2">· 구절 {notes.length}개</span>}
        </p>
        <div className="-ml-3 mt-3 flex flex-wrap gap-1">
          <Button variant="ghost" size="sm" onClick={() => setEditing(Date.now())}>
            <Pencil className="size-3.5" /> 정보 고치기
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setConfirm(true)} className="hover:text-danger">
            <Trash2 className="size-3.5" /> 삭제
          </Button>
        </div>
      </div>

      {editing !== null && <BookFormDialog key={editing} open book={book} onClose={() => setEditing(null)} />}

      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={`『${book.title}』을 서재에서 뺄까요?`}
        description="남긴 구절과 생각, 독후감, AI 정리, 표지가 모두 지워지며 되돌릴 수 없습니다."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              취소
            </Button>
            <Button
              variant="danger"
              loading={del.isPending}
              onClick={() =>
                del.mutate(book.id, {
                  onSuccess: () => {
                    setConfirm(false);
                    router.replace("/library");
                  },
                  onError: (e) => toast.push({ tone: "error", title: "지우지 못했습니다", description: e.message }),
                })
              }
            >
              삭제
            </Button>
          </>
        }
      />
    </header>
  );
}

/** 표지를 눌러 바로 바꾸기 */
function QuickCover({ book }: { book: BookRow }) {
  const toast = useToast();
  const setCover = useSetBookCover();
  const input = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);

  async function take(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const blob = await shrinkImage(file);
      await setCover.mutateAsync({ id: book.id, blob });
    } catch (e) {
      toast.push({ tone: "error", title: "표지를 바꾸지 못했어요", description: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => input.current?.click()}
        aria-label="표지 바꾸기"
        className="group relative block w-full rounded-[6px] rounded-b-[2px] outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
      >
        <BookCover book={book} size="lg" className="rounded-b-[2px]" />
        <span
          className={cn(
            "absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-[6px] bg-black/45 text-micro font-medium text-white transition-opacity",
            busy ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
          )}
        >
          {busy ? <Spinner className="size-4" /> : <ImagePlus className="size-4" />}
          {busy ? "올리는 중" : book.cover_path ? "표지 바꾸기" : "표지 넣기"}
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void take(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </>
  );
}

/** 책 안 탭: 구절과 생각 · 독후감 (주소로 나뉜다) */
function BookTabs({ book, notes }: { book: BookRow; notes: BookNoteRow[] }) {
  const pathname = usePathname();
  const tabs = [
    { href: `/library/${book.id}`, label: "구절과 생각", icon: Quote, badge: notes.length || null },
    { href: `/library/${book.id}/review`, label: "독후감", icon: NotebookPen, badge: book.review.trim() || book.insight ? "●" : null },
  ];
  return (
    <nav aria-label="책 탭" className="flex gap-6 border-b border-border">
      {tabs.map((t) => {
        const active = pathname === t.href;
        const Icon = t.icon;
        return (
          <Link
            key={t.href}
            href={t.href}
            replace
            scroll={false}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px inline-flex h-11 items-center gap-1.5 border-b-2 text-body font-medium transition-colors",
              active ? "border-accent text-foreground" : "border-transparent text-muted hover:border-border-strong hover:text-foreground",
            )}
          >
            <Icon className="size-4" />
            {t.label}
            {t.badge !== null && (
              <span
                className={cn(
                  "font-semibold tabular",
                  typeof t.badge === "string" ? "text-[0.5rem] text-accent" : "text-micro",
                  active && typeof t.badge === "number" ? "text-accent" : typeof t.badge === "number" && "text-subtle",
                )}
              >
                {t.badge}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

/** /library/[id] — 구절과 생각 */
export function BookNotesView({ id }: { id: string }) {
  const { book, bookNotes } = useBook(id);
  if (!book) return null;
  return <BookNotes bookId={book.id} notes={bookNotes} />;
}

/** /library/[id]/review — 독후감 + AI 인사이트 정리 */
export function BookReviewView({ id }: { id: string }) {
  const me = useMe();
  const { book, bookNotes } = useBook(id);
  if (!book) return null;
  return <BookReview key={book.id} book={book} notes={bookNotes} aiAvailable={me.data?.aiAvailable ?? true} />;
}

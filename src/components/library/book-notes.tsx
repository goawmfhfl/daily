"use client";

import * as React from "react";
import { ArrowDownWideNarrow, MessageSquarePlus, Pencil, Quote, Trash2 } from "lucide-react";
import { BOOK_LIMITS, sortNotes, type NoteSort } from "@/lib/library";
import { cn, relativeDayLabel, todayKey } from "@/lib/utils";
import { useLocalPref } from "@/lib/local-pref";
import { useCreateBookNote, useDeleteBookNote, useUpdateBookNote } from "@/lib/query/hooks";
import type { BookNoteRow } from "@/lib/types";
import { Card, CardBody } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { EmptyState } from "@/components/ui/empty-state";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";

const pageLabel = (page: string) => (page ? `p.${page.replace(/^p\.?\s*/i, "")}` : "");

/** 구절과 생각: 위에 남기기, 아래에 목록 */
export function BookNotes({ bookId, notes }: { bookId: string; notes: BookNoteRow[] }) {
  const [sort, setSort] = useLocalPref<NoteSort>("daily:book-note-sort", "page", ["page", "recent"] as const);
  const [justAdded, setJustAdded] = React.useState<string | null>(null);
  const sorted = React.useMemo(() => sortNotes(notes, sort), [notes, sort]);
  const withThought = notes.filter((n) => n.thought.trim()).length;

  return (
    <div className="space-y-8">
      <NoteComposer bookId={bookId} onAdded={setJustAdded} />

      {notes.length === 0 ? (
        <EmptyState
          icon={<Quote className="size-5" />}
          title="첫 구절을 남겨 보세요"
          description="밑줄 긋고 싶었던 문장을 옮겨 적고, 그 문장에서 든 생각을 함께 적어 두면 독후감과 AI 정리의 재료가 됩니다."
        />
      ) : (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-caption text-muted">
              구절 <span className="font-semibold text-foreground">{notes.length}</span>
              <span className="mx-1.5 text-subtle">·</span>
              생각을 단 구절 <span className="font-semibold text-foreground">{withThought}</span>
            </p>
            <Segmented<NoteSort>
              value={sort}
              onChange={setSort}
              size="sm"
              options={[
                { value: "page", label: "쪽 순", icon: <ArrowDownWideNarrow className="size-3.5" /> },
                { value: "recent", label: "최근 순" },
              ]}
            />
          </div>
          <ul className="space-y-3">
            {sorted.map((n) => (
              <li key={n.id}>
                <NoteCard note={n} highlight={n.id === justAdded} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function NoteComposer({ bookId, onAdded }: { bookId: string; onAdded: (id: string) => void }) {
  const toast = useToast();
  const create = useCreateBookNote();
  const [quote, setQuote] = React.useState("");
  const [page, setPage] = React.useState("");
  const [thought, setThought] = React.useState("");
  const quoteRef = React.useRef<HTMLTextAreaElement>(null);
  const canSave = quote.trim().length > 0 && !create.isPending;

  function save() {
    if (!canSave) return;
    create.mutate(
      { book_id: bookId, quote: quote.trim(), page: page.trim(), thought: thought.trim() },
      {
        onSuccess: ({ note }) => {
          setQuote("");
          setThought("");
          // 쪽수는 이어서 적기 쉽게 남겨 둔다
          onAdded(note.id);
          quoteRef.current?.focus();
        },
        onError: (e) => toast.push({ tone: "error", title: "남기지 못했습니다", description: e.message }),
      },
    );
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      save();
    }
  };

  return (
    <Card>
      <CardBody className="space-y-3">
        <div className="flex items-start gap-3">
          <Quote className="mt-2.5 size-4 shrink-0 text-accent" />
          <Textarea
            ref={quoteRef}
            autoResize
            value={quote}
            onChange={(e) => setQuote(e.target.value)}
            onKeyDown={onKeyDown}
            maxLength={BOOK_LIMITS.quote}
            placeholder="인상 깊었던 구절을 옮겨 적어 보세요"
            className="min-h-[72px] flex-1 font-serif text-[1.0625rem] leading-[1.85]"
          />
        </div>
        <div className="flex items-start gap-3 pl-7">
          <Textarea
            autoResize
            value={thought}
            onChange={(e) => setThought(e.target.value)}
            onKeyDown={onKeyDown}
            maxLength={BOOK_LIMITS.thought}
            placeholder="이 구절에서 어떤 생각이 들었나요? (나중에 덧붙여도 돼요)"
            className="min-h-[72px] flex-1"
          />
        </div>
        <div className="flex items-center gap-3 pl-7">
          <Input
            value={page}
            onChange={(e) => setPage(e.target.value)}
            onKeyDown={onKeyDown}
            maxLength={BOOK_LIMITS.page}
            placeholder="쪽"
            inputMode="numeric"
            aria-label="쪽수"
            className="h-9 w-20"
          />
          <span className="hidden flex-1 text-micro text-subtle sm:block">⌘/Ctrl + Enter</span>
          <Button onClick={save} disabled={!canSave} loading={create.isPending} className="ml-auto">
            남기기
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

function NoteCard({ note, highlight }: { note: BookNoteRow; highlight?: boolean }) {
  const toast = useToast();
  const update = useUpdateBookNote();
  const del = useDeleteBookNote();
  /** quote: 전체 고치기, thought: 생각만 덧붙이기 */
  const [editing, setEditing] = React.useState<null | "all" | "thought">(null);
  const [confirm, setConfirm] = React.useState(false);
  const today = todayKey();

  return (
    <article
      id={`note-${note.id}`}
      className={cn(
        "group rounded-md border border-border bg-surface px-5 py-4 shadow-sm transition-[border-color,box-shadow]",
        highlight && "border-accent/40 shadow-md animate-fade-up",
      )}
    >
      {editing === "all" ? (
        <NoteEditor
          note={note}
          fields="all"
          onDone={() => setEditing(null)}
          onSave={(patch) =>
            update.mutate(
              { id: note.id, ...patch },
              { onError: (e) => toast.push({ tone: "error", title: "저장하지 못했습니다", description: e.message }) },
            )
          }
        />
      ) : (
        <>
          <div className="flex items-start gap-3">
            <blockquote className="min-w-0 flex-1 whitespace-pre-line font-serif text-[1.0625rem] leading-[1.9] text-foreground">
              <span className="highlight-marker">{note.quote}</span>
            </blockquote>
            <div className="-mr-2 -mt-1 flex shrink-0 items-center opacity-60 transition-opacity group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
              <button
                type="button"
                onClick={() => setEditing("all")}
                aria-label="고치기"
                className="rounded-md p-1.5 text-subtle hover:bg-surface-2 hover:text-foreground"
              >
                <Pencil className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setConfirm(true)}
                aria-label="지우기"
                className="rounded-md p-1.5 text-subtle hover:bg-surface-2 hover:text-danger"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          </div>

          {editing === "thought" ? (
            <div className="mt-3">
              <NoteEditor
                note={note}
                fields="thought"
                onDone={() => setEditing(null)}
                onSave={(patch) =>
                  update.mutate(
                    { id: note.id, ...patch },
                    { onError: (e) => toast.push({ tone: "error", title: "저장하지 못했습니다", description: e.message }) },
                  )
                }
              />
            </div>
          ) : note.thought.trim() ? (
            <div className="mt-4 border-l-2 border-dashed border-accent/50 py-0.5 pl-3.5">
              <p className="text-micro font-semibold text-accent">내 생각</p>
              <p className="mt-1 whitespace-pre-line text-body leading-relaxed text-foreground/90">{note.thought}</p>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setEditing("thought")}
              className="mt-3 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-caption font-medium text-accent hover:bg-accent-soft"
            >
              <MessageSquarePlus className="size-3.5" /> 생각 덧붙이기
            </button>
          )}

          <p className="mt-3 text-micro text-subtle">
            {note.page && <span className="mr-2 font-serif font-semibold tabular text-muted">{pageLabel(note.page)}</span>}
            {relativeDayLabel(todayKey(new Date(note.created_at)), today)}
          </p>
        </>
      )}

      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="이 구절을 지울까요?"
        description="구절과 함께 적은 생각도 지워지며 되돌릴 수 없습니다."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              취소
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirm(false);
                del.mutate(note.id, {
                  onError: (e) => toast.push({ tone: "error", title: "지우지 못했습니다", description: e.message }),
                });
              }}
            >
              지우기
            </Button>
          </>
        }
      />
    </article>
  );
}

function NoteEditor({
  note,
  fields,
  onSave,
  onDone,
}: {
  note: BookNoteRow;
  fields: "all" | "thought";
  onSave: (patch: { quote?: string; thought?: string; page?: string }) => void;
  onDone: () => void;
}) {
  const [quote, setQuote] = React.useState(note.quote);
  const [page, setPage] = React.useState(note.page);
  const [thought, setThought] = React.useState(note.thought);

  function save() {
    if (fields === "all" && !quote.trim()) return;
    onSave(fields === "all" ? { quote: quote.trim(), page: page.trim(), thought: thought.trim() } : { thought: thought.trim() });
    onDone();
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      save();
    }
    if (e.key === "Escape") {
      e.preventDefault();
      onDone();
    }
  };

  return (
    <div className="space-y-2.5">
      {fields === "all" && (
        <>
          <Textarea
            autoFocus
            autoResize
            value={quote}
            onChange={(e) => setQuote(e.target.value)}
            onKeyDown={onKeyDown}
            maxLength={BOOK_LIMITS.quote}
            aria-label="구절"
            className="min-h-[72px] font-serif text-[1.0625rem] leading-[1.85]"
          />
          <Input
            value={page}
            onChange={(e) => setPage(e.target.value)}
            onKeyDown={onKeyDown}
            maxLength={BOOK_LIMITS.page}
            placeholder="쪽"
            aria-label="쪽수"
            className="h-9 w-24"
          />
        </>
      )}
      <Textarea
        autoFocus={fields === "thought"}
        autoResize
        value={thought}
        onChange={(e) => setThought(e.target.value)}
        onKeyDown={onKeyDown}
        maxLength={BOOK_LIMITS.thought}
        placeholder="이 구절에서 든 생각"
        aria-label="내 생각"
        className="min-h-[72px]"
      />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onDone}>
          취소
        </Button>
        <Button size="sm" onClick={save} disabled={fields === "all" && !quote.trim()}>
          저장
        </Button>
      </div>
    </div>
  );
}

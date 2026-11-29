"use client";

import * as React from "react";
import { BOOK_LIMITS, BOOK_STATUSES, BOOK_STATUS_META } from "@/lib/library";
import { todayKey } from "@/lib/utils";
import { useCreateBook, useSetBookCover, useUpdateBook } from "@/lib/query/hooks";
import type { BookRow, BookStatus } from "@/lib/types";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { useToast } from "@/components/ui/toast";
import { CoverPicker, type CoverDraft } from "./cover-picker";

/**
 * 책 추가·고치기. 표지는 책을 만든 뒤 이어서 올린다.
 * 부모가 열 때마다 key 를 바꿔 입력을 새로 시작한다.
 */
export function BookFormDialog({
  open,
  onClose,
  book,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  /** 없으면 새 책 */
  book?: BookRow;
  onSaved?: (book: BookRow) => void;
}) {
  const toast = useToast();
  const create = useCreateBook();
  const update = useUpdateBook();
  const setCover = useSetBookCover();

  const [title, setTitle] = React.useState(book?.title ?? "");
  const [author, setAuthor] = React.useState(book?.author ?? "");
  const [status, setStatus] = React.useState<BookStatus>(book?.status ?? "reading");
  const [startedOn, setStartedOn] = React.useState(book?.started_on ?? (book ? "" : todayKey()));
  const [finishedOn, setFinishedOn] = React.useState(book?.finished_on ?? "");
  const [cover, setCoverDraft] = React.useState<CoverDraft | undefined>(undefined);
  const [saving, setSaving] = React.useState(false);

  // 상태를 바꾸면 그날을 채워 준다 (이미 있으면 그대로)
  function changeStatus(s: BookStatus) {
    setStatus(s);
    if (s === "reading" && !startedOn) setStartedOn(todayKey());
    if (s === "done" && !finishedOn) setFinishedOn(todayKey());
  }

  const draftBook = { id: book?.id ?? "new", title: title.trim(), author: author.trim(), cover_path: book?.cover_path ?? null };
  const canSave = title.trim().length > 0 && !saving;

  async function save() {
    if (!canSave) return;
    setSaving(true);
    const body = {
      title: title.trim(),
      author: author.trim(),
      status,
      started_on: status === "want" ? null : startedOn || null,
      finished_on: status === "done" ? finishedOn || null : null,
    };
    try {
      let saved = book ? await update.mutateAsync({ id: book.id, ...body }) : await create.mutateAsync(body);
      if (cover) {
        try {
          saved = await setCover.mutateAsync({ id: saved.id, blob: cover.blob });
        } catch (e) {
          toast.push({ tone: "error", title: "표지는 올리지 못했어요", description: (e as Error).message });
        }
      }
      onSaved?.(saved);
      onClose();
    } catch (e) {
      toast.push({ tone: "error", title: "저장하지 못했습니다", description: (e as Error).message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={book ? "책 정보 고치기" : "서재에 책 추가"}
      description={book ? undefined : "표지는 파일을 고르거나, 웹에서 복사한 이미지를 붙여넣어도 돼요."}
      className="w-[min(94vw,36rem)]"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            취소
          </Button>
          <Button onClick={save} disabled={!canSave} loading={saving}>
            {book ? "저장" : "추가"}
          </Button>
        </>
      }
    >
      <form
        className="grid grid-cols-[6.5rem_1fr] gap-x-5 gap-y-4 sm:grid-cols-[8.5rem_1fr]"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <CoverPicker book={draftBook} draft={cover} onChange={setCoverDraft} className="row-span-3" />
        <Field label="제목">
          <Input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={BOOK_LIMITS.title}
            placeholder="예: 데미안"
          />
        </Field>
        <Field label="지은이">
          <Input value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={BOOK_LIMITS.author} placeholder="예: 헤르만 헤세" />
        </Field>
        <Field label="상태">
          <Segmented<BookStatus>
            value={status}
            onChange={changeStatus}
            size="sm"
            options={BOOK_STATUSES.map((s) => ({ value: s, label: BOOK_STATUS_META[s].label }))}
          />
        </Field>
        {status !== "want" && (
          <div className="col-span-2 grid grid-cols-2 gap-3 sm:col-span-1 sm:col-start-2">
            <Field label="읽기 시작한 날">
              <Input type="date" value={startedOn} max={todayKey()} onChange={(e) => setStartedOn(e.target.value)} />
            </Field>
            {status === "done" && (
              <Field label="다 읽은 날">
                <Input
                  type="date"
                  value={finishedOn}
                  min={startedOn || undefined}
                  max={todayKey()}
                  onChange={(e) => setFinishedOn(e.target.value)}
                />
              </Field>
            )}
          </div>
        )}
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Dialog>
  );
}

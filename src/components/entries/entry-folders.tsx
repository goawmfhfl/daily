"use client";

import * as React from "react";
import { Check, Folder, FolderInput, FolderMinus, FolderPlus, Pencil, Trash2, X } from "lucide-react";
import type { EntryFolderRow, EntryWithTags } from "@/lib/types";
import {
  useCreateEntryFolder,
  useDeleteEntryFolder,
  useMoveEntries,
  useRenameEntryFolder,
} from "@/lib/query/hooks";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { EntryCard } from "./entry-card";

/*
 * 기록 목록 폴더: 위쪽 폴더 줄(전체 · 폴더 없음 · 내 폴더들 · 새 폴더)로 골라 보고,
 * 기록 카드를 폴더 위로 끌어다 놓아 담는다 (터치 화면은 카드의 폴더 버튼으로).
 */

/** "전체" · "폴더 없음" · 폴더 id */
export type FolderFilter = "" | "none" | string;

const DRAG_TYPE = "application/x-daily-entry";
const NAME_MAX = 30;

/** 마우스로 끌 수 있는 화면인지 (터치 화면은 카드의 폴더 버튼으로 옮긴다) */
function subscribeHover(cb: () => void) {
  const m = window.matchMedia("(hover: hover) and (pointer: fine)");
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}
export function useCanDrag() {
  return React.useSyncExternalStore(
    subscribeHover,
    () => window.matchMedia("(hover: hover) and (pointer: fine)").matches,
    () => false,
  );
}

/** 기록을 폴더로 옮기고 알림 (같은 곳이면 아무것도 안 한다) */
export function useMoveTo() {
  const move = useMoveEntries();
  const toast = useToast();
  return React.useCallback(
    (entry: Pick<EntryWithTags, "id" | "folder_id">, folder: EntryFolderRow | null) => {
      const target = folder?.id ?? null;
      if ((entry.folder_id ?? null) === target) return;
      // 옮기면 카드(와 폴더 창)가 목록에서 빠질 수 있어 mutate 콜백 대신 promise 로 알린다 (언마운트돼도 실행)
      move.mutateAsync({ entry_ids: [entry.id], folder_id: target }).then(
        () => toast.push({ tone: "success", title: folder ? `‘${folder.name}’에 담았어요` : "폴더에서 뺐어요" }),
        (e) => toast.push({ tone: "error", title: "옮기지 못했어요", description: (e as Error).message }),
      );
    },
    [move, toast],
  );
}

/* ───────── 폴더 줄 ───────── */

export function FolderBar({
  folders,
  entries,
  selected,
  onSelect,
  dragging,
  onDropEntry,
}: {
  folders: EntryFolderRow[];
  /** 개수 세기용 (기간 · 검색과 상관없이 전체) */
  entries: EntryWithTags[];
  selected: FolderFilter;
  onSelect: (f: FolderFilter) => void;
  /** 지금 끌고 있는 기록 (놓을 곳을 강조) */
  dragging: EntryWithTags | null;
  onDropEntry: (entryId: string, folder: EntryFolderRow | null) => void;
}) {
  const [adding, setAdding] = React.useState(false);
  const counts = React.useMemo(() => {
    const m = new Map<string, number>();
    for (const e of entries) if (e.folder_id) m.set(e.folder_id, (m.get(e.folder_id) ?? 0) + 1);
    return m;
  }, [entries]);
  const unfiled = entries.length - [...counts.values()].reduce((a, b) => a + b, 0);

  return (
    <div
      className={cn(
        // 목록을 내려도 폴더 줄은 위에 남아 끌어다 놓을 수 있게 (휴대폰은 상단 바 아래)
        "sticky top-12 z-20 -mx-4 border-b border-transparent bg-background/90 px-4 py-2.5 backdrop-blur md:top-0 md:-mx-2 md:px-2",
        dragging && "border-border",
      )}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <FolderTab label="전체" count={entries.length} active={selected === ""} onClick={() => onSelect("")} />
        {folders.length > 0 && (
          <FolderTab
            label="폴더 없음"
            count={unfiled}
            active={selected === "none"}
            onClick={() => onSelect("none")}
            icon={<FolderMinus className="size-3.5" />}
            // 끌어다 놓으면 폴더에서 뺀다
            drop={dragging?.folder_id ? (id) => onDropEntry(id, null) : undefined}
          />
        )}
        {folders.map((f) => (
          <FolderTab
            key={f.id}
            label={f.name}
            count={counts.get(f.id) ?? 0}
            active={selected === f.id}
            onClick={() => onSelect(f.id)}
            icon={<Folder className="size-3.5" />}
            drop={dragging && dragging.folder_id !== f.id ? (id) => onDropEntry(id, f) : undefined}
          />
        ))}
        {adding ? (
          <NewFolderInput
            onDone={(f) => {
              setAdding(false);
              if (f) onSelect(f.id);
            }}
          />
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex h-8 items-center gap-1 rounded-full border border-dashed border-border-strong px-3 text-caption font-medium text-muted transition-colors hover:border-foreground/40 hover:text-foreground"
          >
            <FolderPlus className="size-3.5" /> 새 폴더
          </button>
        )}
      </div>
      {dragging && (
        <p className="mt-1.5 text-micro text-subtle animate-fade-in">
          {folders.length ? "담을 폴더 위에 놓으세요" : "먼저 ‘새 폴더’를 만들어 주세요"}
        </p>
      )}
    </div>
  );
}

function FolderTab({
  label,
  count,
  active,
  onClick,
  icon,
  drop,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
  icon?: React.ReactNode;
  /** 놓을 수 있을 때만 */
  drop?: (entryId: string) => void;
}) {
  const [over, setOver] = React.useState(false);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      onDragOver={
        drop
          ? (e) => {
              if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              if (!over) setOver(true);
            }
          : undefined
      }
      onDragLeave={drop ? () => setOver(false) : undefined}
      onDrop={
        drop
          ? (e) => {
              e.preventDefault();
              setOver(false);
              const id = e.dataTransfer.getData(DRAG_TYPE);
              if (id) drop(id);
            }
          : undefined
      }
      className={cn(
        "inline-flex h-8 max-w-[14rem] items-center gap-1.5 rounded-full border px-3 text-caption font-medium transition-[background-color,border-color,color,transform] select-none",
        active
          ? "border-transparent bg-primary text-primary-foreground"
          : "border-border bg-surface text-muted hover:border-border-strong hover:text-foreground",
        drop && !active && "border-dashed border-accent/60 text-foreground",
        over && "scale-105 border-solid border-accent bg-accent-soft text-foreground",
      )}
    >
      {icon}
      <span className="truncate">{label}</span>
      <span className={cn("tabular text-micro", active ? "opacity-80" : "text-subtle")}>{count}</span>
    </button>
  );
}

function NewFolderInput({ onDone }: { onDone: (folder: EntryFolderRow | null) => void }) {
  const create = useCreateEntryFolder();
  const toast = useToast();
  const [name, setName] = React.useState("");

  function submit() {
    const n = name.trim();
    if (!n) return onDone(null);
    create.mutate(n, {
      onSuccess: (f) => onDone(f),
      onError: (e) => toast.push({ tone: "error", title: (e as Error).message }),
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="inline-flex items-center gap-1"
    >
      <Input
        autoFocus
        value={name}
        maxLength={NAME_MAX}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onDone(null)}
        placeholder="폴더 이름"
        aria-label="새 폴더 이름"
        className="h-8 w-36 rounded-full px-3 text-caption"
      />
      <Button type="submit" size="sm" loading={create.isPending} aria-label="만들기">
        <Check className="size-3.5" />
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => onDone(null)} aria-label="취소">
        <X className="size-3.5" />
      </Button>
    </form>
  );
}

/* ───────── 고른 폴더: 이름 바꾸기 · 지우기 ───────── */

export function FolderHeader({
  folder,
  count,
  onDeleted,
}: {
  folder: EntryFolderRow;
  count: number;
  onDeleted: () => void;
}) {
  const rename = useRenameEntryFolder();
  const remove = useDeleteEntryFolder();
  const toast = useToast();
  const [editing, setEditing] = React.useState(false);
  const [name, setName] = React.useState(folder.name);
  const [confirm, setConfirm] = React.useState(false);

  function save() {
    const n = name.trim();
    if (!n || n === folder.name) return setEditing(false);
    rename.mutate(
      { id: folder.id, name: n },
      {
        onSuccess: () => setEditing(false),
        onError: (e) => toast.push({ tone: "error", title: (e as Error).message }),
      },
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
          className="flex flex-1 items-center gap-1.5"
        >
          <Input
            autoFocus
            value={name}
            maxLength={NAME_MAX}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setName(folder.name);
                setEditing(false);
              }
            }}
            aria-label="폴더 이름"
            className="h-9 max-w-xs"
          />
          <Button type="submit" size="sm" loading={rename.isPending}>
            저장
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setName(folder.name);
              setEditing(false);
            }}
          >
            취소
          </Button>
        </form>
      ) : (
        <>
          <h2 className="flex min-w-0 items-center gap-2 text-heading font-semibold">
            <Folder className="size-4.5 shrink-0 text-muted" />
            <span className="truncate">{folder.name}</span>
          </h2>
          <div className="ml-auto flex items-center gap-1">
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
              <Pencil className="size-3.5" /> 이름 바꾸기
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirm(true)} className="text-subtle hover:text-danger">
              <Trash2 className="size-3.5" /> 폴더 삭제
            </Button>
          </div>
        </>
      )}

      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={`‘${folder.name}’ 폴더를 지울까요?`}
        description={
          count > 0
            ? `폴더만 지워지고, 담겨 있던 기록 ${count}개는 지워지지 않고 ‘폴더 없음’으로 돌아가요.`
            : "빈 폴더예요. 기록은 지워지지 않아요."
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              취소
            </Button>
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={() =>
                // 지우면 이 머리글이 바로 사라지므로 promise 로 마무리한다 (언마운트돼도 실행)
                remove.mutateAsync(folder.id).then(
                  () => {
                    setConfirm(false);
                    toast.push({ tone: "success", title: `‘${folder.name}’ 폴더를 지웠어요` });
                    onDeleted();
                  },
                  (e) => toast.push({ tone: "error", title: (e as Error).message }),
                )
              }
            >
              폴더 삭제
            </Button>
          </>
        }
      />
    </div>
  );
}

/* ───────── 목록의 기록 하나: 끌어서 옮기기 + 폴더 버튼 ───────── */

export function FolderEntryItem({
  entry,
  today,
  folders,
  showFolder,
  canDrag,
  onDragChange,
}: {
  entry: EntryWithTags;
  today: string;
  folders: EntryFolderRow[];
  /** "전체"에서 볼 때 어느 폴더에 있는지 카드에 표시 */
  showFolder: boolean;
  canDrag: boolean;
  onDragChange: (entry: EntryWithTags | null) => void;
}) {
  const [sheet, setSheet] = React.useState(false);
  const [lifted, setLifted] = React.useState(false);
  const folder = entry.folder_id ? folders.find((f) => f.id === entry.folder_id) : undefined;

  return (
    <li
      draggable={canDrag}
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_TYPE, entry.id);
        e.dataTransfer.effectAllowed = "move";
        setLifted(true);
        onDragChange(entry);
      }}
      onDragEnd={() => {
        setLifted(false);
        onDragChange(null);
      }}
      className={cn("group/item relative transition-opacity", lifted && "opacity-40", canDrag && "cursor-grab active:cursor-grabbing")}
    >
      {/* 링크 자체가 끌리면 주소가 끌려가므로 끄고, 카드 전체(li)를 끈다 */}
      <EntryCard entry={entry} today={today} folderName={showFolder ? folder?.name : undefined} reserveCorner draggable={false} />
      <button
        type="button"
        onClick={() => setSheet(true)}
        aria-label="폴더로 옮기기"
        title="폴더로 옮기기"
        className="absolute right-2.5 top-2.5 inline-flex size-8 items-center justify-center rounded-full text-subtle transition-[opacity,background-color,color] hover:bg-surface-2 hover:text-foreground focus-visible:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/item:opacity-100"
      >
        <FolderInput className="size-4" />
      </button>
      {/* 목록 카드마다 창을 미리 그려 두지 않게, 열 때만 */}
      {sheet && <MoveSheet open onClose={() => setSheet(false)} entry={entry} folders={folders} />}
    </li>
  );
}

/** 폴더 고르기 (터치 화면 · 키보드). 새 폴더를 만들어 바로 담을 수도 있다 */
function MoveSheet({
  open,
  onClose,
  entry,
  folders,
}: {
  open: boolean;
  onClose: () => void;
  entry: EntryWithTags;
  folders: EntryFolderRow[];
}) {
  const moveTo = useMoveTo();
  const [adding, setAdding] = React.useState(false);

  function pick(f: EntryFolderRow | null) {
    moveTo(entry, f);
    setAdding(false);
    onClose();
  }

  return (
    <Dialog open={open} onClose={onClose} sheet title="폴더로 옮기기" description="기록을 담을 폴더를 고르세요.">
      <div className="-mx-3 space-y-1">
        {folders.map((f) => {
          const here = entry.folder_id === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => pick(f)}
              className={cn(
                "flex h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-body transition-colors hover:bg-surface-2",
                here && "bg-surface-2 font-semibold",
              )}
            >
              <Folder className="size-4 text-muted" />
              <span className="flex-1 truncate">{f.name}</span>
              {here && <Check className="size-4 text-accent" />}
            </button>
          );
        })}
        {entry.folder_id && (
          <button
            type="button"
            onClick={() => pick(null)}
            className="flex h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-body text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
          >
            <FolderMinus className="size-4" /> 폴더에서 빼기
          </button>
        )}
        <div className="pt-2">
          {adding ? (
            <NewFolderInput onDone={(f) => (f ? pick(f) : setAdding(false))} />
          ) : (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="flex h-11 w-full items-center gap-2.5 rounded-lg border border-dashed border-border-strong px-3 text-left text-body text-muted transition-colors hover:text-foreground"
            >
              <FolderPlus className="size-4" /> 새 폴더 만들어 담기
            </button>
          )}
        </div>
      </div>
    </Dialog>
  );
}

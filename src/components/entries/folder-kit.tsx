"use client";

import * as React from "react";
import { Check, ChevronDown, FolderMinus, FolderPlus, Inbox } from "lucide-react";
import type { EntryFolderRow, EntryWithTags } from "@/lib/types";
import { EMOTION_META, type Emotion } from "@/lib/constants";
import { useCreateEntryFolder, useEntryFolders, useMoveEntries } from "@/lib/query/hooks";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

/*
 * 기록 폴더 공용 조각: 폴더 · 파일 모양, 폴더 색, 옮기기, 폴더 고르기 창, 상세 화면의 폴더 버튼.
 * 기록 하나를 "파일", 폴더를 "폴더"처럼 보여 준다.
 */

export const FOLDER_NAME_MAX = 30;
/** 끌어다 놓기로 옮기는 기록 id 들 (JSON 배열) */
export const DRAG_TYPE = "application/x-daily-entries";

/* ───────── 폴더 색: id 로 정해져 이름을 바꿔도 그대로 ───────── */

const FOLDER_COLORS = ["#5b8def", "#2fae8f", "#e0a53a", "#e0705b", "#9a7be6", "#3fa6c9", "#d9739f", "#8a9a4b"];

export function folderColor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return FOLDER_COLORS[h % FOLDER_COLORS.length];
}

/** 기록의 대표 감정 색 (없으면 회색) */
export function entryColor(entry: EntryWithTags) {
  const e = entry.entry_tags.find((t) => t.kind === "emotion")?.value as Emotion | undefined;
  return e ? EMOTION_META[e]?.color ?? "var(--border-strong)" : "var(--border-strong)";
}

/* ───────── 모양 ───────── */

/** 폴더 모양. open 이면 앞판이 열린다 (끌어다 올렸을 때) */
export function FolderGlyph({
  color,
  open,
  className,
}: {
  color: string;
  open?: boolean;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 40 32" className={cn("shrink-0", className)} aria-hidden>
      <path d="M2 6a3 3 0 0 1 3-3h9.2l3 3H35a3 3 0 0 1 3 3v19a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3Z" fill={color} opacity={0.55} />
      {/* 안에 든 종이 */}
      <rect
        x="7"
        y="7.5"
        width="26"
        height="14"
        rx="1.5"
        fill="var(--surface)"
        opacity={open ? 1 : 0.85}
        style={{ transition: "transform 160ms ease", transform: open ? "translateY(-3px)" : undefined }}
      />
      <g
        style={{
          transformOrigin: "20px 31px",
          transformBox: "view-box",
          transition: "transform 180ms ease",
          transform: open ? "skewX(-12deg) scaleY(0.86)" : undefined,
        }}
      >
        <rect x="2" y="11" width="36" height="20" rx="3" fill={color} />
        <rect x="2" y="11" width="36" height="2.5" rx="1.25" fill="#fff" opacity={0.18} />
      </g>
    </svg>
  );
}

/** 파일(문서) 모양. 접힌 모서리를 감정 색으로 */
export function FileGlyph({ color, className }: { color: string; className?: string }) {
  return (
    <svg viewBox="0 0 28 34" className={cn("shrink-0", className)} aria-hidden>
      <path
        d="M4 1.5h14.5L26.5 9.5V30a2.5 2.5 0 0 1-2.5 2.5H4A2.5 2.5 0 0 1 1.5 30V4A2.5 2.5 0 0 1 4 1.5Z"
        fill="var(--surface-2)"
        stroke="var(--border-strong)"
      />
      <path d="M18.5 1.5V7a2.5 2.5 0 0 0 2.5 2.5h5.5Z" fill={color} />
      <rect x="6" y="14" width="14" height="2" rx="1" fill="var(--border-strong)" />
      <rect x="6" y="19" width="16" height="2" rx="1" fill="var(--border-strong)" />
      <rect x="6" y="24" width="10" height="2" rx="1" fill="var(--border-strong)" />
    </svg>
  );
}

/** "분류 안 됨" 상자 */
export function InboxGlyph({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted", className)}>
      <Inbox className="size-[55%]" />
    </span>
  );
}

/* ───────── 끌기 ───────── */

/** 마우스로 끌 수 있는 화면인지 (터치 화면은 폴더 버튼 · 선택으로 옮긴다) */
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

/** 끄는 동안 커서 옆에 "파일" 꼬리표가 따라다니게 */
export function setFileDragImage(dt: DataTransfer, label: string, count: number) {
  const el = document.createElement("div");
  el.style.cssText =
    "position:fixed;top:-1000px;left:-1000px;display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:12px;" +
    "background:var(--surface);color:var(--fg);border:1px solid var(--border-strong);" +
    "box-shadow:0 8px 24px rgba(0,0,0,.18);font:600 13px/1.2 system-ui,sans-serif;max-width:240px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis";
  el.textContent = count > 1 ? `📄 기록 ${count}개` : `📄 ${label}`;
  document.body.appendChild(el);
  dt.setDragImage(el, 18, 18);
  setTimeout(() => el.remove(), 0);
}

export function readDragIds(dt: DataTransfer): string[] {
  try {
    const v = JSON.parse(dt.getData(DRAG_TYPE));
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/* ───────── 옮기기 ───────── */

/** 기록들을 폴더로 옮기고(null 이면 빼고) 알린다. 이미 거기 있는 것은 건너뛴다 */
export function useMoveTo() {
  const move = useMoveEntries();
  const toast = useToast();
  return React.useCallback(
    (entries: Pick<EntryWithTags, "id" | "folder_id">[], folder: EntryFolderRow | null) => {
      const target = folder?.id ?? null;
      const ids = entries.filter((e) => (e.folder_id ?? null) !== target).map((e) => e.id);
      if (!ids.length) return;
      const n = ids.length > 1 ? ` ${ids.length}개를` : "";
      // 옮기면 행 · 창이 사라질 수 있어 mutate 콜백 대신 promise 로 알린다 (언마운트돼도 실행)
      move.mutateAsync({ entry_ids: ids, folder_id: target }).then(
        () =>
          toast.push({
            tone: "success",
            title: folder ? `‘${folder.name}’에${n} 담았어요` : `${n ? `기록${n} ` : ""}폴더에서 뺐어요`.trim(),
          }),
        (e) => toast.push({ tone: "error", title: "옮기지 못했어요", description: (e as Error).message }),
      );
    },
    [move, toast],
  );
}

/* ───────── 새 폴더 이름 넣기 ───────── */

export function NewFolderInput({
  onDone,
  className,
}: {
  onDone: (folder: EntryFolderRow | null) => void;
  className?: string;
}) {
  const create = useCreateEntryFolder();
  const toast = useToast();
  const [name, setName] = React.useState("");

  function submit() {
    const n = name.trim();
    if (!n) return onDone(null);
    // 만들고 나면 이 입력칸이 사라질 수 있어 promise 로
    create.mutateAsync(n).then(onDone, (e) => toast.push({ tone: "error", title: (e as Error).message }));
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className={cn("flex items-center gap-1.5", className)}
    >
      <Input
        autoFocus
        value={name}
        maxLength={FOLDER_NAME_MAX}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onDone(null)}
        placeholder="폴더 이름"
        aria-label="새 폴더 이름"
        className="h-9 min-w-0 flex-1"
      />
      <Button type="submit" size="sm" loading={create.isPending}>
        만들기
      </Button>
    </form>
  );
}

/* ───────── 폴더 고르기 창 ───────── */

export function MoveSheet({
  open,
  onClose,
  entries,
  folders,
  onMoved,
}: {
  open: boolean;
  onClose: () => void;
  entries: EntryWithTags[];
  folders: EntryFolderRow[];
  onMoved?: () => void;
}) {
  const moveTo = useMoveTo();
  const [adding, setAdding] = React.useState(false);
  const same = entries.length > 0 && entries.every((e) => e.folder_id === entries[0].folder_id) ? entries[0].folder_id : undefined;
  const anyFiled = entries.some((e) => e.folder_id);

  function pick(f: EntryFolderRow | null) {
    moveTo(entries, f);
    setAdding(false);
    onClose();
    onMoved?.();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      sheet
      title={entries.length > 1 ? `기록 ${entries.length}개를 폴더로` : "폴더로 옮기기"}
      description="담을 폴더를 고르세요."
    >
      <div className="-mx-2 space-y-1">
        {folders.length === 0 && !adding && (
          <p className="px-2 pb-2 text-caption text-subtle">아직 폴더가 없어요. 새 폴더를 만들어 담아 보세요.</p>
        )}
        {folders.map((f) => {
          const here = same === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => pick(f)}
              className={cn(
                "flex h-12 w-full items-center gap-3 rounded-lg px-2 text-left text-body transition-colors hover:bg-surface-2",
                here && "bg-surface-2 font-semibold",
              )}
            >
              <FolderGlyph color={folderColor(f.id)} className="h-6 w-8" />
              <span className="flex-1 truncate">{f.name}</span>
              {here && <span className="inline-flex items-center gap-1 text-caption text-accent"><Check className="size-4" /> 지금 폴더</span>}
            </button>
          );
        })}
        {anyFiled && (
          <button
            type="button"
            onClick={() => pick(null)}
            className="flex h-12 w-full items-center gap-3 rounded-lg px-2 text-left text-body text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
          >
            <span className="inline-flex h-6 w-8 items-center justify-center">
              <FolderMinus className="size-5" />
            </span>
            폴더에서 빼기
          </button>
        )}
        <div className="px-2 pt-2">
          {adding ? (
            <NewFolderInput onDone={(f) => (f ? pick(f) : setAdding(false))} />
          ) : (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-border-strong text-body text-muted transition-colors hover:border-foreground/40 hover:text-foreground"
            >
              <FolderPlus className="size-4" /> 새 폴더 만들어 담기
            </button>
          )}
        </div>
      </div>
    </Dialog>
  );
}

/* ───────── 상세 화면: 지금 폴더 · 바꾸기 ───────── */

export function EntryFolderButton({ entry }: { entry: EntryWithTags }) {
  const folders = useEntryFolders();
  const [open, setOpen] = React.useState(false);
  const list = folders.data ?? [];
  const folder = entry.folder_id ? list.find((f) => f.id === entry.folder_id) : undefined;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex h-9 max-w-full items-center gap-2 rounded-lg border px-2.5 text-caption font-medium transition-colors",
          folder
            ? "border-border bg-surface text-foreground hover:border-border-strong"
            : "border-dashed border-border-strong text-muted hover:border-foreground/40 hover:text-foreground",
        )}
      >
        {folder ? (
          <FolderGlyph color={folderColor(folder.id)} className="h-5 w-6" />
        ) : (
          <FolderPlus className="size-4" />
        )}
        <span className="truncate">{folder ? folder.name : "폴더에 담기"}</span>
        <ChevronDown className="size-3.5 shrink-0 text-subtle" />
      </button>
      {open && <MoveSheet open onClose={() => setOpen(false)} entries={[entry]} folders={list} />}
    </>
  );
}

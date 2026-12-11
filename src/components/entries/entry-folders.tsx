"use client";

import * as React from "react";
import Link from "next/link";
import {
  Check,
  ChevronRight,
  Files,
  FolderInput,
  FolderMinus,
  FolderPlus,
  ListChecks,
  MessageCircle,
  Pencil,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import type { EntryFolderRow, EntryWithTags } from "@/lib/types";
import { useDeleteEntryFolder, useRenameEntryFolder } from "@/lib/query/hooks";
import { clockOf, cn, entryTime, formatDateKo, relativeDayLabel } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import {
  DRAG_TYPE,
  FOLDER_NAME_MAX,
  FileGlyph,
  FolderGlyph,
  InboxGlyph,
  MoveSheet,
  NewFolderInput,
  entryColor,
  folderColor,
  readDragIds,
  setFileDragImage,
} from "./folder-kit";

/*
 * 기록 목록을 파일 탐색기처럼: 위에는 폴더 선반(모든 기록 · 내 폴더들 · 분류 안 됨 · 새 폴더),
 * 아래에는 기록을 "파일" 줄로. 파일을 폴더로 끌어다 놓거나(끄는 동안 아래에 폴더 독이 뜬다),
 * 선택해서 여러 개를 한 번에 옮긴다. 터치 화면은 파일의 폴더 버튼 · 선택으로.
 */

/** "" 모든 기록 · "none" 분류 안 됨 · 폴더 id */
export type FolderFilter = "" | "none" | string;

/** 끌어다 놓을 수 있는 곳의 공통 동작 */
function useDropTarget(enabled: boolean, onDrop: (ids: string[]) => void) {
  const [over, setOver] = React.useState(false);
  if (!enabled) return { over: false, props: {} };
  return {
    over,
    props: {
      onDragOver: (e: React.DragEvent) => {
        if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (!over) setOver(true);
      },
      onDragLeave: (e: React.DragEvent) => {
        // 안쪽 요소로 옮겨 갈 때는 떠난 게 아니다
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setOver(false);
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        setOver(false);
        const ids = readDragIds(e.dataTransfer);
        if (ids.length) onDrop(ids);
      },
    },
  };
}

/* ───────── 폴더 선반 ───────── */

export function FolderShelf({
  folders,
  entries,
  today,
  selected,
  onSelect,
  dragging,
  onDropTo,
}: {
  folders: EntryFolderRow[];
  /** 개수 · 최근 날짜용 (기간 · 검색과 상관없이 전체) */
  entries: EntryWithTags[];
  today: string;
  selected: FolderFilter;
  onSelect: (f: FolderFilter) => void;
  /** 지금 끌고 있는 기록들 */
  dragging: EntryWithTags[] | null;
  onDropTo: (ids: string[], folder: EntryFolderRow | null) => void;
}) {
  const [adding, setAdding] = React.useState(false);
  const stats = React.useMemo(() => {
    const m = new Map<string, { count: number; latest: string }>();
    for (const e of entries) {
      const key = e.folder_id ?? "none";
      const s = m.get(key);
      if (!s) m.set(key, { count: 1, latest: e.entry_date });
      else {
        s.count += 1;
        if (e.entry_date > s.latest) s.latest = e.entry_date;
      }
    }
    return m;
  }, [entries]);
  const sub = (key: string) => {
    const s = stats.get(key);
    return s ? `기록 ${s.count}개 · ${relativeDayLabel(s.latest, today)}` : "비어 있음";
  };
  const canDropTo = (target: string | null) => !!dragging?.some((e) => (e.folder_id ?? null) !== target);

  return (
    <section aria-label="폴더" className="space-y-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-caption font-semibold text-muted">폴더</h2>
        {folders.length > 0 && (
          <span className="hidden text-micro text-subtle [@media(hover:hover)]:inline">
            기록을 폴더 위로 끌어다 놓으면 담겨요
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
        <ShelfTile
          glyph={() => (
            <span className="inline-flex h-8 w-10 items-center justify-center rounded-lg bg-surface-2 text-muted">
              <Files className="size-4.5" />
            </span>
          )}
          label="모든 기록"
          sub={`기록 ${entries.length}개`}
          active={selected === ""}
          onClick={() => onSelect("")}
        />
        {folders.map((f) => (
          <ShelfTile
            key={f.id}
            glyph={(open) => <FolderGlyph color={folderColor(f.id)} open={open} className="h-8 w-10" />}
            label={f.name}
            sub={sub(f.id)}
            active={selected === f.id}
            onClick={() => onSelect(f.id)}
            drop={canDropTo(f.id) ? (ids) => onDropTo(ids, f) : undefined}
          />
        ))}
        {folders.length > 0 && (
          <ShelfTile
            glyph={() => <InboxGlyph className="h-8 w-10" />}
            label="분류 안 됨"
            sub={sub("none")}
            active={selected === "none"}
            onClick={() => onSelect("none")}
            drop={canDropTo(null) ? (ids) => onDropTo(ids, null) : undefined}
          />
        )}
        {adding ? (
          <div className="col-span-2 flex items-center rounded-xl border border-accent/50 bg-surface p-2.5">
            <NewFolderInput
              className="w-full"
              onDone={(f) => {
                setAdding(false);
                if (f) onSelect(f.id);
              }}
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex min-h-[3.75rem] items-center gap-3 rounded-xl border border-dashed border-border-strong px-3 text-left text-caption font-medium text-muted transition-colors hover:border-foreground/40 hover:bg-surface hover:text-foreground"
          >
            <span className="inline-flex h-8 w-10 items-center justify-center">
              <FolderPlus className="size-5" />
            </span>
            새 폴더
          </button>
        )}
      </div>
    </section>
  );
}

function ShelfTile({
  glyph,
  label,
  sub,
  active,
  onClick,
  drop,
}: {
  glyph: (open: boolean) => React.ReactNode;
  label: string;
  sub: string;
  active: boolean;
  onClick: () => void;
  drop?: (ids: string[]) => void;
}) {
  const { over, props } = useDropTarget(!!drop, (ids) => drop?.(ids));
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      {...props}
      className={cn(
        "flex min-h-[3.75rem] min-w-0 items-center gap-3 rounded-xl border bg-surface px-3 py-2.5 text-left transition-[background-color,border-color,box-shadow,transform]",
        active ? "border-accent bg-accent-soft/40 ring-1 ring-accent" : "border-border hover:border-border-strong hover:shadow-sm",
        drop && !over && "border-dashed border-accent/60",
        over && "scale-[1.03] border-accent bg-accent-soft shadow-md",
      )}
    >
      {glyph(over)}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body font-semibold leading-tight">{label}</span>
        <span className="mt-0.5 block truncate text-micro text-subtle">{over ? "여기에 놓기" : sub}</span>
      </span>
    </button>
  );
}

/* ───────── 고른 폴더: 위치 · 이름 바꾸기 · 지우기 ───────── */

export function FolderHeader({
  folder,
  count,
  onHome,
  onDeleted,
}: {
  /** null 이면 "분류 안 됨" */
  folder: EntryFolderRow | null;
  count: number;
  onHome: () => void;
  onDeleted: () => void;
}) {
  const rename = useRenameEntryFolder();
  const remove = useDeleteEntryFolder();
  const toast = useToast();
  const [editing, setEditing] = React.useState(false);
  const [name, setName] = React.useState(folder?.name ?? "");
  const [confirm, setConfirm] = React.useState(false);

  function save() {
    if (!folder) return;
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
      <nav aria-label="위치" className="flex min-w-0 flex-1 items-center gap-1.5">
        <button type="button" onClick={onHome} className="shrink-0 text-caption text-muted hover:text-foreground">
          모든 기록
        </button>
        <ChevronRight className="size-3.5 shrink-0 text-subtle" />
        {editing && folder ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
            className="flex min-w-0 flex-1 items-center gap-1.5"
          >
            <Input
              autoFocus
              value={name}
              maxLength={FOLDER_NAME_MAX}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setName(folder.name);
                  setEditing(false);
                }
              }}
              aria-label="폴더 이름"
              className="h-9 min-w-0 max-w-xs flex-1"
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
          <h2 className="flex min-w-0 items-center gap-2 text-heading font-semibold">
            {folder ? (
              <FolderGlyph color={folderColor(folder.id)} className="h-5 w-6" />
            ) : (
              <InboxGlyph className="size-6" />
            )}
            <span className="truncate">{folder ? folder.name : "분류 안 됨"}</span>
            <span className="shrink-0 text-caption font-normal text-subtle">{count}개</span>
          </h2>
        )}
      </nav>
      {folder && !editing && (
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
            <Pencil className="size-3.5" /> 이름 바꾸기
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setConfirm(true)} className="text-subtle hover:text-danger">
            <Trash2 className="size-3.5" /> 폴더 삭제
          </Button>
        </div>
      )}

      {folder && (
        <Dialog
          open={confirm}
          onClose={() => setConfirm(false)}
          title={`‘${folder.name}’ 폴더를 지울까요?`}
          description={
            count > 0
              ? `폴더만 지워지고, 담겨 있던 기록 ${count}개는 지워지지 않고 ‘분류 안 됨’으로 돌아가요.`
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
      )}
    </div>
  );
}

/* ───────── 파일 목록 ───────── */

/** 파일 이름: 첫 줄의 첫 문장 */
function fileTitle(content: string) {
  const line = content.trim().split(/\n/)[0]?.trim() ?? "";
  const m = line.match(/^.{4,80}?[.!?。…](?=\s|$)/);
  return (m?.[0] ?? line).trim() || "(빈 기록)";
}

/** 제목 뒤에 이어지는 글 (한 줄 미리보기) */
function fileExcerpt(content: string, title: string) {
  const text = content.trim();
  const at = text.indexOf(title);
  const rest = at >= 0 ? text.slice(at + title.length) : text;
  return rest.replace(/\s+/g, " ").trim().slice(0, 160);
}

export function FileBrowser({
  list,
  today,
  folders,
  showFolder,
  sortedByDate,
  canDrag,
  selection,
  onSelection,
  onDragChange,
  empty,
}: {
  list: EntryWithTags[];
  today: string;
  folders: EntryFolderRow[];
  /** "모든 기록"에서는 어느 폴더에 있는지 표시 */
  showFolder: boolean;
  /** 날짜순이면 달마다 구분선 (의미 검색 결과는 유사도순이라 끈다) */
  sortedByDate: boolean;
  canDrag: boolean;
  /** 선택 모드: null 이면 꺼짐 */
  selection: Set<string> | null;
  onSelection: (s: Set<string> | null) => void;
  onDragChange: (entries: EntryWithTags[] | null) => void;
  /** 비었을 때 보여 줄 것 */
  empty: React.ReactNode;
}) {
  const [sheetFor, setSheetFor] = React.useState<EntryWithTags[] | null>(null);
  const byId = React.useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const selecting = selection !== null;
  const picked = selecting ? list.filter((e) => selection.has(e.id)) : [];

  function toggle(id: string) {
    if (!selection) return;
    const next = new Set(selection);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onSelection(next);
  }

  const allPicked = selecting && list.length > 0 && picked.length === list.length;

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface">
      {/* 탐색기 머리줄 */}
      <div className="flex h-11 items-center gap-2 border-b border-border bg-surface-2/50 px-3 sm:px-4">
        {selecting ? (
          <>
            <button
              type="button"
              onClick={() => onSelection(allPicked ? new Set() : new Set(list.map((e) => e.id)))}
              className="inline-flex items-center gap-2 text-caption font-medium"
            >
              <CheckBox checked={allPicked} />
              {picked.length ? `${picked.length}개 선택` : "전체 선택"}
            </button>
            <Button size="sm" variant="ghost" className="ml-auto" onClick={() => onSelection(null)}>
              완료
            </Button>
          </>
        ) : (
          <>
            <span className="text-caption text-subtle">기록 {list.length}개</span>
            {list.length > 0 && (
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => onSelection(new Set())}>
                <ListChecks className="size-3.5" /> 선택
              </Button>
            )}
          </>
        )}
      </div>

      {list.length === 0 ? (
        <div className="p-4">{empty}</div>
      ) : (
        <ul>
          {list.map((e, i) => {
            const month = e.entry_date.slice(0, 7);
            const newMonth = sortedByDate && (i === 0 || list[i - 1].entry_date.slice(0, 7) !== month);
            return (
              <React.Fragment key={e.id}>
                {newMonth && (
                  <li
                    aria-hidden
                    className="border-b border-border bg-surface-2/40 px-4 py-1.5 text-micro font-semibold tracking-wide text-subtle"
                  >
                    {formatDateKo(e.entry_date, "yyyy년 M월")}
                  </li>
                )}
                <FileRow
                  entry={e}
                  today={today}
                  folder={showFolder && e.folder_id ? byId.get(e.folder_id) : undefined}
                  canDrag={canDrag}
                  selecting={selecting}
                  checked={!!selection?.has(e.id)}
                  onToggle={() => toggle(e.id)}
                  onMove={() => setSheetFor([e])}
                  onDragStart={() => {
                    // 선택한 파일을 끌면 선택한 것 모두를 함께
                    const group = selection?.has(e.id) ? picked : [e];
                    onDragChange(group);
                    return group;
                  }}
                  onDragEnd={() => onDragChange(null)}
                />
              </React.Fragment>
            );
          })}
        </ul>
      )}

      {/* 선택한 파일 옮기기 */}
      {selecting && picked.length > 0 && (
        <div className="pointer-events-none fixed inset-x-0 bottom-20 z-40 flex justify-center px-4 md:bottom-6">
          <div className="pointer-events-auto flex items-center gap-1.5 rounded-2xl border border-border bg-surface/95 p-1.5 pl-4 shadow-xl backdrop-blur animate-fade-up">
            <span className="mr-1 text-caption font-semibold">{picked.length}개</span>
            <Button size="sm" onClick={() => setSheetFor(picked)}>
              <FolderInput className="size-3.5" /> 폴더로 옮기기
            </Button>
            <Button size="sm" variant="ghost" onClick={() => onSelection(null)} aria-label="선택 끝내기">
              <X className="size-4" />
            </Button>
          </div>
        </div>
      )}

      {sheetFor && (
        <MoveSheet
          open
          onClose={() => setSheetFor(null)}
          entries={sheetFor}
          folders={folders}
          onMoved={() => selecting && onSelection(null)}
        />
      )}
    </div>
  );
}

function CheckBox({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-[1.125rem] shrink-0 items-center justify-center rounded-[5px] border transition-colors",
        checked ? "border-accent bg-accent text-white" : "border-border-strong bg-surface",
      )}
    >
      {checked && <Check className="size-3" strokeWidth={3} />}
    </span>
  );
}

function FileRow({
  entry,
  today,
  folder,
  canDrag,
  selecting,
  checked,
  onToggle,
  onMove,
  onDragStart,
  onDragEnd,
}: {
  entry: EntryWithTags;
  today: string;
  folder?: EntryFolderRow;
  canDrag: boolean;
  selecting: boolean;
  checked: boolean;
  onToggle: () => void;
  onMove: () => void;
  /** 함께 끌 기록들을 돌려준다 */
  onDragStart: () => EntryWithTags[];
  onDragEnd: () => void;
}) {
  const [lifted, setLifted] = React.useState(false);
  // 핵심 요약이 있으면 요약 제목이 파일 이름, 요점이 미리보기
  const title = entry.summary?.title ?? fileTitle(entry.content);
  const excerpt = entry.summary ? entry.summary.points.join(" · ") : fileExcerpt(entry.content, title);
  const emotions = [...new Set(entry.entry_tags.filter((t) => t.kind === "emotion").map((t) => t.value))];
  const meta = [
    `${relativeDayLabel(entry.entry_date, today)} ${clockOf(entryTime(entry))}`,
    emotions.slice(0, 2).join(" · "),
  ]
    .filter(Boolean)
    .join(" · ");

  const body = (
    <>
      <span className="flex items-center gap-1.5">
        <span className="truncate text-body font-medium text-foreground">{title}</span>
        {entry.mode === "dialogue" && <MessageCircle className="size-3.5 shrink-0 text-subtle" aria-label="대화형" />}
        {entry.risk_flag && <ShieldAlert className="size-3.5 shrink-0 text-danger" aria-label="분석 제외" />}
      </span>
      <span className="mt-0.5 block truncate text-caption text-subtle">
        <span className="text-muted">{meta}</span>
        {excerpt && <span> — {excerpt}</span>}
      </span>
    </>
  );

  return (
    <li
      draggable={canDrag}
      onDragStart={(e) => {
        const group = onDragStart();
        e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(group.map((g) => g.id)));
        e.dataTransfer.effectAllowed = "move";
        setFileDragImage(e.dataTransfer, title, group.length);
        setLifted(true);
      }}
      onDragEnd={() => {
        setLifted(false);
        onDragEnd();
      }}
      className={cn(
        "group/row border-b border-border last:border-b-0 transition-[opacity,background-color]",
        lifted && "opacity-40",
        checked ? "bg-accent-soft/40" : "hover:bg-surface-2/60",
        canDrag && !selecting && "cursor-grab active:cursor-grabbing",
      )}
    >
      <div className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
        {selecting && (
          <button type="button" onClick={onToggle} aria-label={checked ? "선택 해제" : "선택"} className="-m-1 p-1">
            <CheckBox checked={checked} />
          </button>
        )}
        <FileGlyph color={entryColor(entry)} className="h-9 w-7" />
        {selecting ? (
          <button type="button" onClick={onToggle} className="min-w-0 flex-1 text-left">
            {body}
          </button>
        ) : (
          // 링크 자체가 끌리면 주소가 끌려가므로 끄고, 줄(li)을 끈다
          <Link href={`/entries/${entry.id}`} draggable={false} className="min-w-0 flex-1">
            {body}
          </Link>
        )}
        {folder && (
          <span className="hidden max-w-[9rem] shrink-0 items-center gap-1.5 rounded-md border border-border px-2 py-1 text-micro text-muted sm:inline-flex">
            <FolderGlyph color={folderColor(folder.id)} className="h-3 w-4" />
            <span className="truncate">{folder.name}</span>
          </span>
        )}
        <span className="hidden w-[4.5rem] shrink-0 text-right text-caption tabular text-subtle sm:block">
          {formatDateKo(entry.entry_date, "yy.MM.dd")}
        </span>
        {!selecting && (
          <button
            type="button"
            onClick={onMove}
            aria-label="폴더로 옮기기"
            title="폴더로 옮기기"
            className="-mr-1 inline-flex size-8 shrink-0 items-center justify-center rounded-full text-subtle transition-[opacity,background-color,color] hover:bg-surface-3 hover:text-foreground focus-visible:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/row:opacity-100"
          >
            <FolderInput className="size-4" />
          </button>
        )}
      </div>
    </li>
  );
}

/* ───────── 끄는 동안 아래에 뜨는 폴더 독 ───────── */

export function DropDock({
  folders,
  dragging,
  onDropTo,
}: {
  folders: EntryFolderRow[];
  dragging: EntryWithTags[];
  onDropTo: (ids: string[], folder: EntryFolderRow | null) => void;
}) {
  const anyFiled = dragging.some((e) => e.folder_id);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
      <div className="pointer-events-auto max-w-[min(92vw,56rem)] rounded-2xl border border-border bg-surface/95 p-2 shadow-2xl backdrop-blur animate-fade-up">
        <p className="px-2 pb-1.5 pt-0.5 text-micro font-medium text-subtle">
          {folders.length
            ? `${dragging.length > 1 ? `기록 ${dragging.length}개를` : "이 기록을"} 담을 폴더에 놓으세요`
            : "아직 폴더가 없어요. 위의 ‘새 폴더’로 먼저 만들어 주세요"}
        </p>
        {(folders.length > 0 || anyFiled) && (
          <div className="flex gap-1.5 overflow-x-auto">
            {folders.map((f) => (
              <DockTarget
                key={f.id}
                label={f.name}
                glyph={(open) => <FolderGlyph color={folderColor(f.id)} open={open} className="h-9 w-11" />}
                enabled={dragging.some((e) => e.folder_id !== f.id)}
                onDrop={(ids) => onDropTo(ids, f)}
              />
            ))}
            {anyFiled && (
              <DockTarget
                label="폴더에서 빼기"
                glyph={() => (
                  <span className="inline-flex h-9 w-11 items-center justify-center text-muted">
                    <FolderMinus className="size-6" />
                  </span>
                )}
                enabled
                onDrop={(ids) => onDropTo(ids, null)}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function DockTarget({
  label,
  glyph,
  enabled,
  onDrop,
}: {
  label: string;
  glyph: (open: boolean) => React.ReactNode;
  enabled: boolean;
  onDrop: (ids: string[]) => void;
}) {
  const { over, props } = useDropTarget(enabled, onDrop);
  return (
    <div
      {...props}
      className={cn(
        "flex w-[5.5rem] shrink-0 flex-col items-center gap-1 rounded-xl px-1.5 py-2 transition-[background-color,transform]",
        !enabled && "opacity-40",
        over && "scale-105 bg-accent-soft",
      )}
    >
      {glyph(over)}
      <span className="w-full truncate text-center text-micro font-medium">{label}</span>
    </div>
  );
}

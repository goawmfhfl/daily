"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { parseISO, subDays } from "date-fns";
import { FolderOpen, Search } from "lucide-react";
import { todayKey } from "@/lib/utils";
import type { EntryWithTags } from "@/lib/types";
import { useEntries, useEntryFolders, useMe, useSemanticSearch, useToday } from "@/lib/query/hooks";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { ButtonLink } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryError } from "@/components/ui/query-state";
import { EntryFilters } from "@/components/entries/entry-filters";
import {
  DropDock,
  FileBrowser,
  FolderHeader,
  FolderShelf,
  type FolderFilter,
} from "@/components/entries/entry-folders";
import { useCanDrag, useMoveTo } from "@/components/entries/folder-kit";
import { SummaryBackfillBar } from "@/components/entries/entry-summary";

/** 목록 화면 기준 최대 표시 개수 (기존 서버 렌더와 동일) */
const LIST_LIMIT = 300;

function rangeFrom(range: string, today: string) {
  const days = range === "7d" ? 7 : range === "30d" ? 30 : range === "90d" ? 90 : null;
  return days ? todayKey(subDays(parseISO(today), days - 1)) : undefined;
}

export function EntriesView() {
  const sp = useSearchParams();
  const router = useRouter();
  const today = useToday();
  const entries = useEntries();
  const folders = useEntryFolders();
  const me = useMe();
  const aiAvailable = me.data?.aiAvailable ?? true;
  const canDrag = useCanDrag();
  const moveTo = useMoveTo();
  const [dragging, setDragging] = React.useState<EntryWithTags[] | null>(null);
  const [selection, setSelection] = React.useState<Set<string> | null>(null);

  const folderList = React.useMemo(() => folders.data ?? [], [folders.data]);
  const folderParam: FolderFilter = sp.get("folder") ?? "";
  // 지워진 폴더 주소로 들어오면 전체로 본다
  const folder: FolderFilter =
    folderParam && folderParam !== "none" && folders.data && !folders.data.some((f) => f.id === folderParam)
      ? ""
      : folderParam;
  const currentFolder = folder && folder !== "none" ? folderList.find((f) => f.id === folder) : undefined;

  function selectFolder(next: FolderFilter) {
    const params = new URLSearchParams(sp.toString());
    if (next) params.set("folder", next);
    else params.delete("folder");
    setSelection(null);
    router.push(`/entries${params.toString() ? `?${params}` : ""}`, { scroll: false });
  }

  function dropTo(ids: string[], target: (typeof folderList)[number] | null) {
    const set = new Set(ids);
    const moving = entries.data?.filter((e) => set.has(e.id)) ?? [];
    if (moving.length) moveTo(moving, target);
    setDragging(null);
    setSelection(null);
  }

  const q = sp.get("q")?.trim() ?? "";
  const emotion = sp.get("emotion") ?? "";
  const event = sp.get("event") ?? "";
  const range = sp.get("range") ?? "all"; // 7d | 30d | 90d | all
  const semantic = sp.get("semantic") === "1";
  const wantSemantic = semantic && !!q && aiAvailable;

  // 의미 검색은 순서(id)만 받아 오고, 본문은 이미 받아 둔 기록 캐시에서 꺼내 쓴다
  const search = useSemanticSearch(q, wantSemantic);

  const semanticNote =
    semantic && q && me.data && !aiAvailable
      ? "OPENAI_API_KEY 가 없어 키워드 검색으로 대체했습니다."
      : wantSemantic && search.isError
        ? "의미 검색에 실패해 키워드 검색으로 대체했습니다."
        : null;
  const useSemanticResult = wantSemantic && !search.isError;

  const list = React.useMemo<EntryWithTags[] | null>(() => {
    if (!entries.data || !today) return null;
    const from = rangeFrom(range, today);
    const inFolder = (e: EntryWithTags) =>
      !folder || (folder === "none" ? !e.folder_id : e.folder_id === folder);
    let out: EntryWithTags[];
    if (useSemanticResult) {
      if (!search.data) return null;
      const byId = new Map(entries.data.map((e) => [e.id, e]));
      out = search.data
        .map((r) => byId.get(r.entry_id))
        .filter((e): e is EntryWithTags => !!e && (!from || e.entry_date >= from) && inFolder(e));
    } else {
      // 폴더를 먼저 골라야 오래된 기록도 폴더 안에서 보인다
      out = entries.data.filter((e) => inFolder(e) && (!from || e.entry_date >= from)).slice(0, LIST_LIMIT);
      if (q) {
        const needle = q.toLowerCase();
        out = out.filter(
          (e) =>
            e.content.toLowerCase().includes(needle) ||
            !!e.summary?.title.toLowerCase().includes(needle) ||
            !!e.summary?.points.some((p) => p.toLowerCase().includes(needle)) ||
            e.entry_tags.some((t) => t.value.toLowerCase().includes(needle)),
        );
      }
    }
    if (emotion) out = out.filter((e) => e.entry_tags.some((t) => t.kind === "emotion" && t.value === emotion));
    if (event) out = out.filter((e) => e.entry_tags.some((t) => t.kind === "event" && t.value === event));
    return out;
  }, [entries.data, today, range, useSemanticResult, search.data, q, emotion, event, folder]);

  const filtering = !!(q || emotion || event || range !== "all");
  const folderCount = !folder
    ? 0
    : (entries.data?.filter((e) => (folder === "none" ? !e.folder_id : e.folder_id === folder)).length ?? 0);
  const emptyFolder = !!folder && !filtering && folderCount === 0;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="기록 목록"
        description="기록을 파일처럼 폴더에 나눠 담고, 태그·기간·키워드로 과거를 다시 봅니다. 의미 검색은 “불안했던 날”처럼 문장으로."
      />

      {entries.data && <SummaryBackfillBar entries={entries.data} />}

      {entries.data && today && (
        <FolderShelf
          folders={folderList}
          entries={entries.data}
          today={today}
          selected={folder}
          onSelect={selectFolder}
          dragging={dragging}
          onDropTo={dropTo}
        />
      )}

      <div className="space-y-3">
        {folder && (
          <FolderHeader
            key={folder}
            folder={currentFolder ?? null}
            count={folderCount}
            onHome={() => selectFolder("")}
            onDeleted={() => selectFolder("")}
          />
        )}
        <EntryFilters
          key={sp.toString()}
          initial={{ q, emotion, event, range, semantic }}
          aiAvailable={aiAvailable}
        />
        {semanticNote && <p className="text-caption text-warning">{semanticNote}</p>}

        {entries.isError ? (
          <QueryError error={entries.error} onRetry={() => void entries.refetch()} />
        ) : !list || !today ? (
          <div className="space-y-2">
            <Skeleton className="h-11" />
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
          </div>
        ) : (
          <FileBrowser
            list={list}
            today={today}
            folders={folderList}
            showFolder={!folder}
            sortedByDate={!useSemanticResult}
            canDrag={canDrag}
            selection={selection}
            onSelection={setSelection}
            onDragChange={setDragging}
            empty={
              emptyFolder ? (
                <EmptyState
                  icon={<FolderOpen className="size-5" />}
                  title={folder === "none" ? "모든 기록이 폴더에 담겨 있어요" : "아직 빈 폴더예요"}
                  description={
                    folder === "none"
                      ? undefined
                      : canDrag
                        ? "‘모든 기록’에서 기록을 이 폴더 위로 끌어다 놓거나, 기록 줄의 폴더 버튼으로 담아 보세요."
                        : "‘모든 기록’에서 기록 줄의 폴더 버튼을 누르거나 ‘선택’으로 여러 개를 골라 담아 보세요."
                  }
                />
              ) : (
                <EmptyState
                  icon={<Search className="size-5" />}
                  title="조건에 맞는 기록이 없습니다"
                  description="필터를 줄이거나 다른 말로 검색해 보세요."
                  action={<ButtonLink href={folder ? `/entries?folder=${folder}` : "/entries"}>필터 초기화</ButtonLink>}
                />
              )
            }
          />
        )}
        {useSemanticResult && list && list.length > 0 && (
          <p className="text-caption text-subtle">의미 유사도 순으로 보여 드려요</p>
        )}
      </div>

      {dragging && canDrag && <DropDock folders={folderList} dragging={dragging} onDropTo={dropTo} />}
    </div>
  );
}

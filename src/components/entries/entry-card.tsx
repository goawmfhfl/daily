import Link from "next/link";
import { Folder, MessageCircle, ShieldAlert } from "lucide-react";
import type { EntryWithTags } from "@/lib/types";
import { clockOf, cn, entryTime, formatDateKo, relativeDayLabel, truncate } from "@/lib/utils";
import { EMOTION_META, type Emotion } from "@/lib/constants";
import { Badge } from "@/components/ui/badge";

export function EntryCard({
  entry,
  today,
  compact,
  folderName,
  reserveCorner,
  draggable,
}: {
  entry: EntryWithTags;
  today: string;
  compact?: boolean;
  /** 담긴 폴더 이름 (기록 목록 "전체"에서) */
  folderName?: string;
  /** 오른쪽 위에 버튼을 겹쳐 둘 자리를 비운다 */
  reserveCorner?: boolean;
  draggable?: boolean;
}) {
  const tags = entry.entry_tags;
  // 같은 태그가 두 번 붙은 기록도 있어 한 번씩만
  const emotions = [...new Set(tags.filter((t) => t.kind === "emotion").map((t) => t.value))];
  const events = [...new Set(tags.filter((t) => t.kind === "event").map((t) => t.value))];
  const intensity = tags.find((t) => t.kind === "intensity")?.value;
  const stressor = tags.find((t) => t.kind === "stressor")?.value;
  const dominant = emotions[0] as Emotion | undefined;
  const bar = dominant ? EMOTION_META[dominant].color : "var(--border-strong)";

  return (
    <Link
      href={`/entries/${entry.id}`}
      draggable={draggable}
      className="surface-card group relative block overflow-hidden px-5 py-4 transition-[box-shadow,border-color] hover:border-border-strong hover:shadow-md"
    >
      <span
        className="absolute inset-y-0 left-0 w-1"
        style={{ background: bar }}
        aria-hidden
      />
      <div className={cn("flex items-center justify-between gap-3", reserveCorner && "pr-8")}>
        <div className="flex items-center gap-2 text-caption text-muted">
          <span className="font-medium text-foreground">
            {relativeDayLabel(entry.entry_date, today)}
          </span>
          <span className="text-subtle">{formatDateKo(entry.entry_date, "yyyy.MM.dd")}</span>
          <span className="tabular text-subtle" title={entry.occurred_at ? "떠오른 시각" : "작성 시각"}>
            {clockOf(entryTime(entry))}
          </span>
          {entry.mode === "dialogue" && (
            <MessageCircle className="size-3.5 text-subtle" aria-label="대화형" />
          )}
          {entry.risk_flag && (
            <ShieldAlert className="size-3.5 text-danger" aria-label="위기 표시" />
          )}
        </div>
        {intensity && (
          <span className="text-micro tabular text-subtle">강도 {intensity}</span>
        )}
      </div>
      <p className={compact ? "mt-1.5 line-clamp-2 text-caption" : "mt-2 line-clamp-3 text-body leading-relaxed text-foreground/90"}>
        {truncate(entry.content, compact ? 120 : 260)}
      </p>
      {(emotions.length > 0 || events.length > 0 || stressor || folderName) && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {folderName && (
            <Badge className="max-w-[12rem] gap-1 border border-border bg-transparent text-muted">
              <Folder className="size-3 shrink-0" />
              <span className="truncate">{folderName}</span>
            </Badge>
          )}
          {emotions.map((m) => (
            <Badge key={m} className="gap-1.5 bg-surface-2 text-foreground/80">
              <span
                className="size-1.5 rounded-full"
                style={{ background: EMOTION_META[m as Emotion]?.color }}
              />
              {m}
            </Badge>
          ))}
          {events.map((ev) => (
            <Badge key={ev}>{ev}</Badge>
          ))}
          {stressor && <Badge tone="warning">{stressor}</Badge>}
        </div>
      )}
    </Link>
  );
}

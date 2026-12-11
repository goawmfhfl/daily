"use client";

import * as React from "react";
import Link from "next/link";
import { X, Zap } from "lucide-react";
import { cn, formatDateKo, truncate } from "@/lib/utils";
import { emotionColor } from "@/components/charts/chart-shared";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { FactorIndex } from "@/lib/emotion-timeline";
import type { EntryWithTags } from "@/lib/types";

const PAGE = 30;

/** 그 기간의 기록. 감정·요인으로 거를 수 있고, 기록마다 찾은 요인이 칩으로 붙는다 */
export function PeriodEntries({
  entries,
  index,
  unit,
  emotionFilter,
  factorFilter,
  onClearEmotion,
  onClearFactor,
}: {
  entries: EntryWithTags[];
  index: FactorIndex;
  unit: string;
  emotionFilter: string | null;
  factorFilter: string | null;
  onClearEmotion: () => void;
  onClearFactor: () => void;
}) {
  // 기간·거르기가 바뀌면 부모가 key 로 새로 그려 "더 보기"가 처음으로 돌아간다
  const [limit, setLimit] = React.useState(PAGE);
  const factorName = factorFilter ? index.entity(factorFilter)?.name ?? "요인" : null;

  const list = entries.filter((e) => {
    if (emotionFilter && !e.entry_tags.some((t) => t.kind === "emotion" && t.value === emotionFilter)) return false;
    if (factorFilter && !(index.byEntry.get(e.id) ?? []).some((f) => f.entity_id === factorFilter)) return false;
    return true;
  });

  return (
    <Card>
      <CardHeader title={`이 ${unit}의 기록`} description={`${list.length}개${list.length !== entries.length ? ` / 전체 ${entries.length}개` : ""}`} />
      <CardBody className="space-y-3 pt-3">
        {(emotionFilter || factorName) && (
          <div className="flex flex-wrap gap-1.5">
            {emotionFilter && (
              <FilterPill color={emotionColor(emotionFilter)} onClear={onClearEmotion}>
                {emotionFilter}만
              </FilterPill>
            )}
            {factorName && <FilterPill onClear={onClearFactor}>요인: {factorName}</FilterPill>}
          </div>
        )}

        {list.length === 0 ? (
          <p className="text-caption text-muted">{entries.length === 0 ? `이 ${unit}엔 기록이 없어요.` : "조건에 맞는 기록이 없어요."}</p>
        ) : (
          <ul className="-mx-2 space-y-0.5">
            {list.slice(0, limit).map((e) => (
              <EntryRow key={e.id} entry={e} index={index} highlight={factorFilter} />
            ))}
          </ul>
        )}
        {list.length > limit && (
          <Button variant="ghost" size="sm" className="w-full" onClick={() => setLimit((n) => n + PAGE)}>
            더 보기 ({list.length - limit}개 남음)
          </Button>
        )}
      </CardBody>
    </Card>
  );
}

function FilterPill({ children, color, onClear }: { children: React.ReactNode; color?: string; onClear: () => void }) {
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-surface-2 pl-2.5 pr-1 text-caption font-medium">
      {color && <span className="size-2 rounded-full" style={{ background: color }} />}
      {children}
      <button type="button" aria-label="거르기 풀기" onClick={onClear} className="rounded-full p-1 text-muted hover:bg-surface-3 hover:text-foreground">
        <X className="size-3" />
      </button>
    </span>
  );
}

function EntryRow({ entry, index, highlight }: { entry: EntryWithTags; index: FactorIndex; highlight: string | null }) {
  const emotions = entry.entry_tags.filter((t) => t.kind === "emotion").map((t) => t.value);
  const intensity = Number(entry.entry_tags.find((t) => t.kind === "intensity")?.value ?? 0);
  // 같은 요인이 두 감정에 걸쳐도 칩은 하나 (첫 감정 색)
  const chips = new Map<string, { name: string; emotion: string }>();
  for (const f of index.byEntry.get(entry.id) ?? []) {
    const ent = index.entity(f.entity_id);
    if (ent && !chips.has(ent.id)) chips.set(ent.id, { name: ent.name, emotion: f.emotion });
  }
  return (
    <li>
      <Link href={`/entries/${entry.id}`} className="flex gap-3 rounded-md px-2 py-2 transition-colors hover:bg-surface-2">
        <span className="flex w-10 shrink-0 flex-col items-start text-caption">
          <span className="font-medium tabular">{formatDateKo(entry.entry_date, "M/d")}</span>
          <span className="text-micro text-subtle">{formatDateKo(entry.entry_date, "EEE")}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1">
            {emotions.map((m) => (
              <span key={m} className="size-2 rounded-full" style={{ background: emotionColor(m) }} title={m} />
            ))}
            {intensity >= 4 && (
              <span className="ml-0.5 inline-flex items-center text-micro font-semibold text-foreground" title="감정 강도">
                <Zap className="size-3" />
                {intensity}
              </span>
            )}
          </span>
          <span className={cn("mt-0.5 line-clamp-2 text-caption", intensity >= 4 ? "text-foreground" : "text-muted")}>
            {entry.summary ? (
              <>
                <span className="font-medium text-foreground">{entry.summary.title}</span>
                {entry.summary.points[0] && <> — {entry.summary.points[0]}</>}
              </>
            ) : (
              truncate(entry.content, 120)
            )}
          </span>
          {chips.size > 0 && (
            <span className="mt-1 flex flex-wrap gap-1">
              {[...chips.entries()].slice(0, 4).map(([id, c]) => (
                <span
                  key={id}
                  className={cn("rounded-full px-1.5 py-px text-micro", id === highlight ? "font-semibold text-foreground" : "text-muted")}
                  style={{ background: `color-mix(in oklab, ${emotionColor(c.emotion)} ${id === highlight ? 30 : 14}%, transparent)` }}
                >
                  {c.name}
                </span>
              ))}
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}

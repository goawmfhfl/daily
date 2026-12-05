"use client";

import * as React from "react";
import Link from "next/link";
import { Link2, Search } from "lucide-react";
import { useEntries, useEntryFactors } from "@/lib/query/hooks";
import { useSetCellFactors } from "@/lib/query/dream";
import { buildFactorIndex } from "@/lib/emotion-timeline";
import { habitEmotionSplit, SPLIT_MIN_DAYS } from "@/lib/dream-progress";
import { FACTOR_KIND_LABEL } from "@/lib/constants";
import { addDaysKey, cn, formatDateKo } from "@/lib/utils";
import type { DreamCellRow, FactorEntityRow } from "@/lib/types";
import { EmotionDot } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import type { DreamModel } from "./model";

/** 이름이 비슷한지 (띄어쓰기 무시, 포함되거나 두 글자 조각이 겹침) */
function similar(a: string, b: string) {
  const x = a.replace(/\s+/g, "");
  const y = b.replace(/\s+/g, "");
  if (!x || !y) return 0;
  if (x.includes(y) || y.includes(x)) return 1;
  const grams = (s: string) => new Set(Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)));
  const gx = grams(x);
  const gy = grams(y);
  let both = 0;
  gx.forEach((g) => gy.has(g) && both++);
  return both / Math.max(1, Math.min(gx.size, gy.size));
}

/**
 * 칸과 기록·감정 잇기 (Phase 5).
 * - 반복 칸: 한 날 vs 해야 했는데 안 한 날의 감정 (최근 12주, 기록 있는 날만)
 * - 이어진 감정 요인: 그 요인과 함께 느낀 감정과 인용 → 기록
 */
export function CellEmotions({ model, cell, readOnly }: { model: DreamModel; cell: DreamCellRow; readOnly: boolean }) {
  const entries = useEntries();
  const factors = useEntryFactors();
  const habit = cell.kind === "habit" && cell.habit_id ? model.ctx.habits.get(cell.habit_id) : undefined;

  const split = React.useMemo(() => {
    if (!habit || !entries.data) return null;
    return habitEmotionSplit(habit, model.ctx.checks.get(habit.id), entries.data, model.today, addDaysKey(model.today, -83));
  }, [habit, entries.data, model.ctx.checks, model.today]);

  return (
    <div className="space-y-4">
      {split && <SplitView split={split} />}
      {factors.data && entries.data && factors.data.entities.length > 0 && (
        <LinkedFactors model={model} cell={cell} readOnly={readOnly} data={factors.data} entries={entries.data} />
      )}
    </div>
  );
}

function SplitView({ split }: { split: NonNullable<ReturnType<typeof habitEmotionSplit>> }) {
  if (!split.enough) {
    return (
      <p className="text-micro text-subtle">
        한 날과 안 한 날이 {SPLIT_MIN_DAYS}일씩 쌓이면 그날의 감정을 나란히 보여 드려요 (지금 기록 있는 날 {split.doneDays}·{split.missedDays}일).
      </p>
    );
  }
  const rows = split.rows.filter((r) => Math.abs(r.done - r.missed) >= 0.15).slice(0, 3);
  return (
    <div className="space-y-2">
      <p className="text-caption font-medium text-muted">
        한 날 vs 안 한 날의 감정
        <span className="ml-1.5 font-normal text-subtle">최근 12주 · 기록 있는 날 {split.doneDays}·{split.missedDays}일</span>
      </p>
      {rows.length === 0 ? (
        <p className="text-caption text-subtle">두 쪽 감정이 비슷했어요.</p>
      ) : (
        <ul className="space-y-1.5">
          {rows.map((r) => (
            <li key={r.emotion} className="flex items-center gap-2 text-caption">
              <EmotionDot emotion={r.emotion} />
              <span className="w-12 shrink-0 font-medium">{r.emotion}</span>
              <span className="tabular text-foreground">한 날 {Math.round(r.done * 100)}%</span>
              <span className="text-subtle">·</span>
              <span className="tabular text-muted">안 한 날 {Math.round(r.missed * 100)}%</span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-micro text-subtle">함께 나타난 것일 뿐, 원인이라는 뜻은 아니에요.</p>
    </div>
  );
}

function LinkedFactors({
  model,
  cell,
  readOnly,
  data,
  entries,
}: {
  model: DreamModel;
  cell: DreamCellRow;
  readOnly: boolean;
  data: { factors: import("@/lib/types").EntryFactorRow[]; entities: FactorEntityRow[] };
  entries: import("@/lib/types").EntryWithTags[];
}) {
  const [picking, setPicking] = React.useState(false);
  const index = React.useMemo(() => buildFactorIndex(data.factors, data.entities), [data]);
  const linked = React.useMemo(() => {
    const ids = model.data.cellFactors.filter((f) => f.cell_id === cell.id).map((f) => f.entity_id);
    const ents = ids.map((id) => index.entity(id)).filter((e): e is FactorEntityRow => !!e && !e.hidden);
    return [...new Map(ents.map((e) => [e.id, e])).values()];
  }, [model.data.cellFactors, cell.id, index]);

  const summary = React.useMemo(() => {
    const ids = new Set(linked.map((e) => e.id));
    const date = new Map(entries.filter((e) => !e.risk_flag).map((e) => [e.id, e.entry_date]));
    const counts = new Map<string, number>();
    const quotes: { entryId: string; date: string; quote: string; emotion: string }[] = [];
    for (const [entryId, list] of index.byEntry) {
      const d = date.get(entryId);
      if (!d) continue;
      for (const f of list) {
        if (!ids.has(f.entity_id)) continue;
        counts.set(f.emotion, (counts.get(f.emotion) ?? 0) + 1);
        quotes.push({ entryId, date: d, quote: f.quote, emotion: f.emotion });
      }
    }
    quotes.sort((a, b) => (a.date < b.date ? 1 : -1));
    return { counts: [...counts].sort((a, b) => b[1] - a[1]), quotes: quotes.slice(0, 3) };
  }, [linked, entries, index]);

  if (readOnly && linked.length === 0) return null;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-caption font-medium text-muted">
          이 실천에서 느낀 감정
          <span className="ml-1.5 font-normal text-subtle">기록에서 찾은 감정 요인과 이어요</span>
        </p>
        {!readOnly && !picking && (
          <Button variant="ghost" size="sm" onClick={() => setPicking(true)}>
            <Link2 className="size-3.5" /> {linked.length ? "바꾸기" : "요인 잇기"}
          </Button>
        )}
      </div>
      {picking ? (
        <FactorPicker cell={cell} entities={data.entities} initial={linked.map((e) => e.id)} onDone={() => setPicking(false)} />
      ) : linked.length === 0 ? (
        <p className="text-caption text-subtle">기록에 이 실천이 요인으로 나왔다면 이어 보세요. 그때 느낀 감정이 여기에 모여요.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5">
            {linked.map((e) => (
              <Link
                key={e.id}
                href={`/timeline/factors/${e.id}`}
                className="inline-flex h-7 items-center rounded-full border border-border px-2.5 text-caption text-muted hover:border-border-strong hover:text-foreground"
              >
                {e.name}
              </Link>
            ))}
          </div>
          {summary.counts.length === 0 ? (
            <p className="text-caption text-subtle">아직 이 요인이 나온 기록이 없어요.</p>
          ) : (
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-caption">
              {summary.counts.map(([em, n]) => (
                <span key={em} className="inline-flex items-center gap-1.5">
                  <EmotionDot emotion={em} /> {em} <span className="tabular text-muted">{n}</span>
                </span>
              ))}
            </div>
          )}
          {summary.quotes.length > 0 && (
            <ul className="space-y-1">
              {summary.quotes.map((q, i) => (
                <li key={i}>
                  <Link href={`/entries/${q.entryId}`} className="flex items-start gap-2 rounded-md px-1 py-1 text-caption hover:bg-surface-2">
                    <EmotionDot emotion={q.emotion} className="mt-1.5" />
                    <span className="flex-1 text-muted">“{q.quote}”</span>
                    <span className="shrink-0 text-subtle">{formatDateKo(q.date, "M/d")}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function FactorPicker({
  cell,
  entities,
  initial,
  onDone,
}: {
  cell: DreamCellRow;
  entities: FactorEntityRow[];
  initial: string[];
  onDone: () => void;
}) {
  const toast = useToast();
  const save = useSetCellFactors();
  const [q, setQ] = React.useState("");
  const [picked, setPicked] = React.useState(new Set(initial));
  const usable = React.useMemo(() => entities.filter((e) => !e.hidden && !e.merged_into), [entities]);
  const list = React.useMemo(() => {
    const query = q.trim();
    const scored = usable.map((e) => ({
      e,
      score: query ? similar(e.name, query) + (e.aliases.some((a) => a.includes(query)) ? 0.5 : 0) : similar(e.name, cell.title),
    }));
    return scored
      .filter((s) => picked.has(s.e.id) || (query ? s.score > 0 : s.score >= 0.34))
      .sort((a, b) => Number(picked.has(b.e.id)) - Number(picked.has(a.e.id)) || b.score - a.score)
      .slice(0, 12)
      .map((s) => s.e);
  }, [usable, q, cell.title, picked]);

  function toggle(id: string) {
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="요인 이름 찾기 (예: 자전거, 엄마)" className="pl-9" />
      </div>
      {list.length === 0 ? (
        <p className="text-caption text-subtle">{q ? "찾는 요인이 없어요." : "비슷한 이름의 요인이 없어요. 이름으로 찾아보세요."}</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {list.map((e) => (
            <button
              key={e.id}
              type="button"
              aria-pressed={picked.has(e.id)}
              onClick={() => toggle(e.id)}
              className={cn(
                "inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-caption transition-colors",
                picked.has(e.id) ? "border-transparent bg-accent-soft text-accent" : "border-border text-muted hover:text-foreground",
              )}
            >
              {e.name}
              <span className="text-micro opacity-70">{FACTOR_KIND_LABEL[e.kind]}</span>
            </button>
          ))}
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onDone}>
          취소
        </Button>
        <Button
          size="sm"
          loading={save.isPending}
          onClick={() =>
            save.mutate(
              { id: cell.id, entity_ids: [...picked] },
              {
                onSuccess: onDone,
                onError: (e) => toast.push({ tone: "error", title: "잇지 못했습니다", description: e.message }),
              },
            )
          }
        >
          저장
        </Button>
      </div>
    </div>
  );
}

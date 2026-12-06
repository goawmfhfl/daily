"use client";

import Link from "next/link";
import { cn, josa } from "@/lib/utils";
import { emotionColor } from "@/components/charts/chart-shared";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { periodLabel, type FlowRow } from "@/lib/emotion-timeline";
import type { PeriodKind } from "@/lib/types";

/** 감정 하나의 상위 요인이 최근 몇 주(달)에 걸쳐 어떻게 나타났는지. 칸을 누르면 그 기간으로 */
export function FactorFlow({
  emotion,
  kind,
  cols,
  rows,
  selected,
  onPick,
}: {
  emotion: string;
  kind: PeriodKind;
  cols: string[];
  rows: FlowRow[];
  selected: string;
  onPick: (start: string) => void;
}) {
  if (rows.length === 0) return null;
  const color = emotionColor(emotion);
  const max = Math.max(1, ...rows.flatMap((r) => r.counts));

  return (
    <Card>
      <CardHeader
        title={`${josa(emotion, "을/를")} 만든 요인의 흐름`}
        description={`최근 ${cols.length}${kind === "week" ? "주" : "달"} · 칸이 진할수록 그 ${kind === "week" ? "주" : "달"}에 자주 나왔어요`}
      />
      <CardBody className="pt-4">
        <div className="-mx-1 overflow-x-auto px-1">
          <table className="w-full border-separate border-spacing-y-1 text-caption">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 bg-surface pr-2 text-left font-normal" />
                {cols.map((c) => (
                  <th key={c} className={cn("px-0.5 text-center text-micro font-normal tabular", c === selected ? "font-semibold text-foreground" : "text-subtle")}>
                    {periodLabel(c, kind, true)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.entity.id}>
                  <th scope="row" className="sticky left-0 z-10 max-w-[7rem] bg-surface pr-2 text-left font-medium">
                    <Link href={`/dashboard/factors/${r.entity.id}`} className="block truncate hover:underline">
                      {r.entity.name}
                    </Link>
                  </th>
                  {r.counts.map((n, i) => (
                    <td key={cols[i]} className="px-0.5 text-center">
                      <button
                        type="button"
                        onClick={() => onPick(cols[i])}
                        aria-label={`${periodLabel(cols[i], kind)} ${r.entity.name} ${n}번`}
                        title={`${periodLabel(cols[i], kind)} · ${n}번`}
                        className={cn(
                          "mx-auto flex size-7 items-center justify-center rounded-md text-micro tabular transition-transform hover:scale-105",
                          cols[i] === selected && "ring-1 ring-foreground/40",
                          n === 0 ? "bg-surface-2/60 text-transparent" : "text-foreground",
                        )}
                        style={n > 0 ? { background: `color-mix(in oklab, ${color} ${25 + (n / max) * 65}%, transparent)` } : undefined}
                      >
                        {n || ""}
                      </button>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardBody>
    </Card>
  );
}

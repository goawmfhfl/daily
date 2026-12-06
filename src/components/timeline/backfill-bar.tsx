"use client";

import * as React from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { useBackfillFactors, useBackfillState } from "@/lib/query/hooks";
import { Button } from "@/components/ui/button";
import type { EntryFactorsResponse } from "@/lib/types";

/**
 * 아직 요인을 뽑지 않은 기록이 있으면 몇 개씩 읽어 나간다.
 * 처음 대시보드를 열 때 자동으로 시작하고, 멈추면 "다시 시도"로 이어 간다.
 */
export function BackfillBar({ data }: { data: EntryFactorsResponse | undefined }) {
  const backfill = useBackfillFactors();
  const state = useBackfillState();
  const pending = data?.pending ?? 0;
  const running = state?.status === "pending";

  // 이 세션에서 아직 한 번도 돌리지 않았을 때만 자동으로 (실패 뒤엔 버튼으로)
  const started = React.useRef(false);
  React.useEffect(() => {
    if (!data?.aiAvailable || pending === 0 || state || started.current) return;
    started.current = true;
    backfill.mutate({ total: pending });
  }, [data?.aiAvailable, pending, state, backfill]);

  if (!data?.aiAvailable) return null;
  if (!running && pending === 0) return null;

  const total = Math.max(state?.total ?? pending, pending);
  const done = Math.max(0, total - pending);
  const stopped = !running && pending > 0;

  return (
    <div className="rounded-lg border border-border bg-surface px-4 py-3" role="status" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-caption">
          <Sparkles className="size-3.5 shrink-0 text-accent" />
          {stopped
            ? state?.error
              ? `기록을 읽다가 멈췄어요 (${state.error}). ${pending}개 남았어요.`
              : `기록 ${pending}개는 아직 읽지 못했어요.`
            : `지난 기록을 읽고 감정별 요인을 찾고 있어요 · ${done}/${total}`}
        </p>
        {stopped && (
          <Button variant="ghost" size="sm" onClick={() => backfill.mutate({ total: pending })}>
            <RefreshCw className="size-3.5" /> 다시 시도
          </Button>
        )}
      </div>
      {!stopped && (
        <>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${total ? Math.max(4, (done / total) * 100) : 4}%` }} />
          </div>
          <p className="mt-1.5 text-micro text-subtle">한 번만 하면 돼요. 다른 화면으로 가도 계속 읽어요.</p>
        </>
      )}
    </div>
  );
}

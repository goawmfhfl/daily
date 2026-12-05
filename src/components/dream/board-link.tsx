"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { forgetBoard } from "@/lib/query/dream";
import { Archive, Trash2 } from "lucide-react";
import { kstDate } from "@/lib/dream-progress";
import { cn, formatDateKo } from "@/lib/utils";
import { DeleteBoardDialog } from "./delete-board";
import type { DreamModel } from "./model";

/** 보관한 판을 보는 중이면 꿈 탭 안의 링크에 ?board= 를 붙여 그 판에 머문다 */
export function withBoard(model: DreamModel, href: string) {
  const id = model.readOnly ? model.data.board?.id : null;
  if (!id) return href;
  return `${href}${href.includes("?") ? "&" : "?"}board=${id}`;
}

const TABS = [
  { key: "mandalart", href: "/dream", label: "만다라트" },
  { key: "progress", href: "/dream/progress", label: "진척" },
  { key: "review", href: "/dream/review", label: "돌아보기" },
] as const;

/** 보관한 판 띠: 기간 · 그 판의 만다라트/진척/돌아보기 · 지금 판으로 */
export function ArchivedBanner({ model, current }: { model: DreamModel; current?: (typeof TABS)[number]["key"] }) {
  const board = model.data.board;
  const router = useRouter();
  const qc = useQueryClient();
  const [deleting, setDeleting] = React.useState(false);
  if (!model.readOnly || !board?.archived_at) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg border border-border bg-surface-2 px-3 py-2 text-caption text-muted">
      <span className="flex items-center gap-1.5">
        <Archive className="size-3.5 shrink-0" />
        보관한 판 · {formatDateKo(board.started_on, "yyyy.M.d")} – {formatDateKo(kstDate(board.archived_at), "yyyy.M.d")} (읽기만)
      </span>
      <span className="flex flex-wrap items-center gap-1">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={withBoard(model, t.href)}
            aria-current={current === t.key ? "page" : undefined}
            className={cn(
              "rounded-md px-2 py-1 hover:bg-surface-3 hover:text-foreground",
              current === t.key && "bg-surface font-medium text-foreground",
            )}
          >
            {t.label}
          </Link>
        ))}
        <span className="mx-1 text-subtle" aria-hidden>
          ·
        </span>
        <Link href="/dream" className="px-1 font-medium text-foreground underline-offset-2 hover:underline">
          지금 판으로
        </Link>
        <button
          type="button"
          onClick={() => setDeleting(true)}
          className="ml-1 inline-flex items-center gap-1 rounded-md px-2 py-1 text-subtle transition-colors hover:bg-danger-soft hover:text-danger"
        >
          <Trash2 className="size-3.5" aria-hidden />판 삭제
        </button>
      </span>
      <DeleteBoardDialog open={deleting} board={board} onClose={() => setDeleting(false)} onDeleted={() => {
          router.replace("/dream");
          setTimeout(() => forgetBoard(qc, board.id), 2000);
        }}
      />
    </div>
  );
}

"use client";

import * as React from "react";
import { ArchiveRestore } from "lucide-react";
import { useRestoreCategory, useRestoreCell } from "@/lib/query/dream";
import type { DreamCategoryRow, DreamCellRow } from "@/lib/types";
import { Button, type ButtonProps } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

type Size = ButtonProps["size"];

/** 보관한 카테고리 되살리기: 같이 보관한 칸도 함께 돌아온다 */
export function RestoreCategoryButton({
  category,
  size = "sm",
  variant = "secondary",
  className,
  onDone,
}: {
  category: DreamCategoryRow;
  size?: Size;
  variant?: ButtonProps["variant"];
  className?: string;
  onDone?: () => void;
}) {
  const toast = useToast();
  const restore = useRestoreCategory();
  return (
    <Button
      variant={variant}
      size={size}
      className={className}
      loading={restore.isPending}
      onClick={() =>
        restore.mutate(category.id, {
          onSuccess: ({ cells, unlinked }) => {
            toast.push({
              tone: "success",
              title: `${category.name}을(를) 되살렸어요`,
              description: [
                cells.length ? `같이 보관한 칸 ${cells.length}개도 돌아왔어요.` : null,
                unlinked ? `지속활동이 다른 칸에 이어져 있던 ${unlinked}개는 연결을 풀었어요.` : null,
              ]
                .filter(Boolean)
                .join(" ") || undefined,
            });
            onDone?.();
          },
          onError: (e) => toast.push({ tone: "error", title: "되살리지 못했습니다", description: e.message }),
        })
      }
    >
      <ArchiveRestore className="size-3.5" /> 되살리기
    </Button>
  );
}

/** 보관한 칸 되살리기 (카테고리가 살아 있을 때만) */
export function RestoreCellButton({
  cell,
  categoryLive,
  size = "sm",
  variant = "secondary",
  className,
  onDone,
}: {
  cell: DreamCellRow;
  categoryLive: boolean;
  size?: Size;
  variant?: ButtonProps["variant"];
  className?: string;
  onDone?: () => void;
}) {
  const toast = useToast();
  const restore = useRestoreCell();
  if (!categoryLive) return <p className={className ? `${className} text-micro text-subtle` : "text-micro text-subtle"}>카테고리를 먼저 되살리면 이 칸도 되살릴 수 있어요</p>;
  return (
    <Button
      variant={variant}
      size={size}
      className={className}
      loading={restore.isPending}
      onClick={() =>
        restore.mutate(cell.id, {
          onSuccess: ({ unlinked }) => {
            toast.push({
              tone: "success",
              title: "칸을 되살렸어요",
              description: unlinked ? "지속활동이 다른 칸에 이어져 있어 연결은 풀었어요. 고치기에서 다시 이어 주세요." : undefined,
            });
            onDone?.();
          },
          onError: (e) => toast.push({ tone: "error", title: "되살리지 못했습니다", description: e.message }),
        })
      }
    >
      <ArchiveRestore className="size-3.5" /> 되살리기
    </Button>
  );
}

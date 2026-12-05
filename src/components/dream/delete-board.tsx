"use client";

import * as React from "react";
import { useDeleteBoard, useDreamBoard } from "@/lib/query/dream";
import { kstDate } from "@/lib/dream-progress";
import { formatDateKo } from "@/lib/utils";
import type { DreamBoardRow } from "@/lib/types";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

/** 보관한 판 삭제 확인. 열면 그 판을 받아 무엇이 함께 지워지는지 센다 */
export function DeleteBoardDialog({
  open,
  board,
  onClose,
  onDeleted,
}: {
  open: boolean;
  board: DreamBoardRow;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const toast = useToast();
  const del = useDeleteBoard();
  const data = useDreamBoard(open ? board.id : null).data;
  const period = `${formatDateKo(board.started_on, "yyyy.M.d")} – ${board.archived_at ? formatDateKo(kstDate(board.archived_at), "yyyy.M.d") : ""}`;
  const parts = data
    ? [
        data.categories.length && `카테고리 ${data.categories.length}개`,
        data.cells.length && `칸 ${data.cells.length}개`,
        data.reviews.length && `돌아보기 ${data.reviews.length}개`,
      ].filter(Boolean)
    : [];
  const what = parts.length ? `${parts.join(", ")}와 그동안 적은 값·메모가` : "카테고리·칸·값·메모·돌아보기가";
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="보관한 판을 삭제할까요?"
      description={`${board.dream ? `“${board.dream}” ` : ""}(${period}) 판의 ${what} 모두 지워지고 되돌릴 수 없어요. 이어진 지속활동은 남아요.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            취소
          </Button>
          <Button
            variant="danger"
            loading={del.isPending}
            onClick={() =>
              del.mutate(board.id, {
                onSuccess: () => {
                  toast.push({ tone: "success", title: "보관한 판을 삭제했어요" });
                  onClose();
                  onDeleted?.();
                },
                onError: (e) => toast.push({ tone: "error", title: "삭제하지 못했습니다", description: e.message }),
              })
            }
          >
            판 삭제
          </Button>
        </>
      }
    />
  );
}

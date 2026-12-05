"use client";

import * as React from "react";
import Link from "next/link";
import { RotateCw } from "lucide-react";
import { useCreateBoard, useUpdateBoard } from "@/lib/query/dream";
import { formatDateKo } from "@/lib/utils";
import { kstDate } from "@/lib/dream-progress";
import type { DreamData } from "@/lib/types";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

/** 가운데 꿈 고치기 · 새 판 시작 · 보관한 판 */
export function DreamSheet({ data, open, onClose }: { data: DreamData; open: boolean; onClose: () => void }) {
  return (
    <Dialog sheet open={open} onClose={onClose} title="가운데: 꿈" description="되고 싶은 모습을 한 문장으로. 언제든 고칠 수 있어요.">
      {open && data.board && <DreamForm key={data.board.id} data={data} onClose={onClose} />}
    </Dialog>
  );
}

function DreamForm({ data, onClose }: { data: DreamData; onClose: () => void }) {
  const toast = useToast();
  const update = useUpdateBoard();
  const create = useCreateBoard();
  const board = data.board!;
  const [dream, setDream] = React.useState(board.dream);
  const [note, setNote] = React.useState(board.note ?? "");
  const [renew, setRenew] = React.useState(false);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    update.mutate(
      { id: board.id, dream: dream.trim(), note: note.trim() || null },
      {
        onSuccess: onClose,
        onError: (err) =>
          toast.push({
            tone: "error",
            title: "저장하지 못했습니다",
            description: err.message,
          }),
      },
    );
  }

  return (
    <>
      <form onSubmit={submit} className="space-y-4">
        <Field label="꿈">
          <Textarea
            value={dream}
            onChange={(e) => setDream(e.target.value)}
            rows={2}
            maxLength={200}
            autoResize
            className="min-h-20 text-heading"
            placeholder="예: 몸과 마음이 단단하고, 하고 싶은 일을 고를 수 있는 사람"
          />
        </Field>
        <Field label="메모 (선택)" hint="왜 이 꿈인지, 이 꿈을 이루면 어떤 하루를 보내고 있을지.">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={2000} autoResize className="min-h-24" />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            취소
          </Button>
          <Button type="submit" loading={update.isPending}>
            저장
          </Button>
        </div>

        <div className="space-y-2 border-t border-border pt-4">
          <p className="text-caption text-muted">
            {formatDateKo(board.started_on, "yyyy년 M월 d일")}에 시작한 판이에요. 해가 바뀌거나 꿈이 바뀌면 새 판으로 넘길 수 있어요.
          </p>
          <Button type="button" variant="secondary" size="sm" onClick={() => setRenew(true)}>
            <RotateCw className="size-3.5" /> 새 판 시작
          </Button>
          {data.archivedBoards.length > 0 && (
            <ul className="space-y-1 pt-1">
              {data.archivedBoards.map((b) => (
                <li key={b.id}>
                  <Link
                    href={`/dream?board=${b.id}`}
                    onClick={onClose}
                    className="text-caption text-muted underline-offset-2 hover:text-foreground hover:underline"
                  >
                    {formatDateKo(b.started_on, "yyyy.M.d")} – {formatDateKo(kstDate(b.archived_at!), "yyyy.M.d")} 판
                    {b.dream ? ` · ${b.dream.slice(0, 24)}` : ""}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </form>
      <Dialog
        open={renew}
        onClose={() => setRenew(false)}
        title="새 판을 시작할까요?"
        description="지금 카테고리와 칸을 그대로 복사해 새 판을 만들어요. 끝낸 '한 번' 칸은 빼고, 숫자 칸은 지금 값에서 이어가요. 지금 판은 보관되어 언제든 볼 수 있어요."
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenew(false)}>
              취소
            </Button>
            <Button
              loading={create.isPending}
              onClick={() =>
                create.mutate(
                  { dream: dream.trim(), renew: true },
                  {
                    onSuccess: () => {
                      setRenew(false);
                      onClose();
                      toast.push({
                        tone: "success",
                        title: "새 판을 시작했어요",
                      });
                    },
                    onError: (err) =>
                      toast.push({
                        tone: "error",
                        title: "새 판을 만들지 못했습니다",
                        description: err.message,
                      }),
                  },
                )
              }
            >
              새 판 시작
            </Button>
          </>
        }
      />
    </>
  );
}

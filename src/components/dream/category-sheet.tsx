"use client";

import * as React from "react";
import Link from "next/link";
import { Archive, ChevronRight, Trash2 } from "lucide-react";
import { useArchiveCategory, useDeleteCategory, useDream, useSaveCategory } from "@/lib/query/dream";
import { CATEGORY_EMOJIS, CATEGORY_PRESETS, DREAM_COLORS, catColor, defaultColor } from "@/lib/dream";
import { cn } from "@/lib/utils";
import type { DreamCategoryRow } from "@/lib/types";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { EmojiPicker } from "@/components/ui/emoji-picker";
import { useToast } from "@/components/ui/toast";

export type CategoryTarget = { mode: "edit"; id: string } | { mode: "new"; position: number };

/** 카테고리 만들기·고치기: 이름 · 이모지 · 색 · 이 영역에서 되고 싶은 모습 · 보관 */
export function CategorySheet({
  boardId,
  categories,
  target,
  onClose,
}: {
  boardId: string;
  categories: DreamCategoryRow[];
  target: CategoryTarget | null;
  onClose: () => void;
}) {
  const key = target ? (target.mode === "edit" ? target.id : `new:${target.position}`) : "";
  const cat = target?.mode === "edit" ? categories.find((c) => c.id === target.id) : undefined;
  return (
    <Dialog sheet open={!!target} onClose={onClose} title={cat ? `${cat.emoji ?? ""} ${cat.name}`.trim() : "새 카테고리"}>
      {target && <CategoryForm key={key} boardId={boardId} categories={categories} target={target} cat={cat} onClose={onClose} />}
    </Dialog>
  );
}

function CategoryForm({
  boardId,
  categories,
  target,
  cat,
  onClose,
}: {
  boardId: string;
  categories: DreamCategoryRow[];
  target: CategoryTarget;
  cat: DreamCategoryRow | undefined;
  onClose: () => void;
}) {
  const toast = useToast();
  const save = useSaveCategory();
  const archive = useArchiveCategory();
  const position = cat?.position ?? (target.mode === "new" ? target.position : 0);
  const [name, setName] = React.useState(cat?.name ?? "");
  const [emoji, setEmoji] = React.useState<string | null>(cat?.emoji ?? null);
  const [color, setColor] = React.useState<string>(cat?.color ?? defaultColor(position));
  const [vision, setVision] = React.useState(cat?.vision ?? "");
  const [confirm, setConfirm] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const used = new Set(categories.filter((c) => !c.archived_at).map((c) => c.name));
  const presets = CATEGORY_PRESETS.filter((p) => !used.has(p.name));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const body = {
      name: name.trim(),
      emoji,
      color,
      vision: vision.trim() || null,
    };
    save.mutate(cat ? { id: cat.id, ...body } : { board_id: boardId, position, ...body }, {
      onSuccess: onClose,
      onError: (err) =>
        toast.push({
          tone: "error",
          title: "저장하지 못했습니다",
          description: err.message,
        }),
    });
  }

  return (
    <>
      <form onSubmit={submit} className="space-y-4">
        {!cat && presets.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <button
                key={p.name}
                type="button"
                onClick={() => {
                  setName(p.name);
                  setEmoji(p.emoji);
                }}
                className={cn(
                  "inline-flex h-8 items-center gap-1 rounded-full border px-3 text-caption transition-colors",
                  name === p.name ? "border-transparent bg-accent-soft text-accent" : "border-border text-muted hover:text-foreground",
                )}
              >
                {p.emoji} {p.name}
              </button>
            ))}
          </div>
        )}
        <Field label="이름">
          <div className="flex items-center gap-2">
            <EmojiPicker value={emoji} onChange={setEmoji} options={CATEGORY_EMOJIS} />
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 건강" maxLength={20} autoFocus={!cat} />
          </div>
        </Field>
        <div className="space-y-1.5">
          <p className="text-caption font-medium text-muted">색</p>
          <div className="flex flex-wrap gap-2">
            {DREAM_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                aria-pressed={color === c}
                onClick={() => setColor(c)}
                className={cn(
                  "size-7 rounded-full ring-offset-2 ring-offset-surface transition-transform hover:scale-110",
                  color === c && "ring-2",
                )}
                style={{
                  background: catColor({ color: c, position }),
                  ["--tw-ring-color" as string]: catColor({
                    color: c,
                    position,
                  }),
                }}
              />
            ))}
          </div>
        </div>
        <Field label="이 영역에서 되고 싶은 모습 (선택)" hint="한 줄이면 충분해요. 칸을 고를 때 기준이 돼요.">
          <Input
            value={vision}
            onChange={(e) => setVision(e.target.value)}
            placeholder="예: 계단을 뛰어 올라도 숨이 차지 않는 몸"
            maxLength={120}
          />
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {cat ? (
            <div className="flex items-center gap-1">
              <Button type="button" variant="ghost" size="sm" onClick={() => setConfirm(true)}>
                <Archive className="size-3.5" /> 보관
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setConfirmDelete(true)}
                className="hover:bg-danger-soft hover:text-danger"
              >
                <Trash2 className="size-3.5" /> 삭제
              </Button>
              <Link
                href={`/dream/c/${cat.id}`}
                onClick={onClose}
                className="inline-flex items-center gap-0.5 px-2 text-caption text-muted hover:text-foreground"
              >
                자세히 <ChevronRight className="size-3.5" />
              </Link>
            </div>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              취소
            </Button>
            <Button type="submit" loading={save.isPending} disabled={!name.trim()}>
              저장
            </Button>
          </div>
        </div>
      </form>
      {cat && (
        <Dialog
          open={confirm}
          onClose={() => setConfirm(false)}
          title={`${cat.name}을(를) 보관할까요?`}
          description="이 카테고리와 그 안의 칸이 만다라트에서 사라져요. 지난 기록과 점수는 남고, 이어진 지속활동도 그대로예요. 만다라트의 보관함에서 다시 되살릴 수 있어요."
          footer={
            <>
              <Button variant="ghost" onClick={() => setConfirm(false)}>
                취소
              </Button>
              <Button
                variant="danger"
                loading={archive.isPending}
                onClick={() =>
                  archive.mutate(cat.id, {
                    onSuccess: () => {
                      setConfirm(false);
                      onClose();
                      toast.push({
                        tone: "success",
                        title: "카테고리를 보관했어요",
                        description: "만다라트 위 보관함에서 되살릴 수 있어요.",
                      });
                    },
                    onError: (err) =>
                      toast.push({
                        tone: "error",
                        title: "보관하지 못했습니다",
                        description: err.message,
                      }),
                  })
                }
              >
                보관
              </Button>
            </>
          }
        />
      )}
      {cat && (
        <DeleteCategoryDialog
          open={confirmDelete}
          category={cat}
          onClose={() => setConfirmDelete(false)}
          onDeleted={onClose}
        />
      )}
    </>
  );
}

/** 카테고리 삭제 확인 (되돌릴 수 없음). 그 안의 칸·값·메모도 함께 지워지고, 이어진 지속활동은 남는다 */
export function DeleteCategoryDialog({
  open,
  category,
  onClose,
  onDeleted,
}: {
  open: boolean;
  category: DreamCategoryRow;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const toast = useToast();
  const del = useDeleteCategory();
  const dream = useDream();
  const cells = (dream.data?.cells ?? []).filter((c) => c.category_id === category.id).length;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`${category.name}을(를) 삭제할까요?`}
      description={`카테고리${cells ? `와 그 안의 칸 ${cells}개(보관한 칸 포함)` : ""}, 그동안 적은 값·메모가 모두 지워지고 되돌릴 수 없어요. 이어진 지속활동은 남아요. 기록을 남기고 싶다면 보관을 써 주세요.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            취소
          </Button>
          <Button
            variant="danger"
            loading={del.isPending}
            onClick={() =>
              del.mutate(category.id, {
                onSuccess: () => {
                  toast.push({ tone: "success", title: "카테고리를 삭제했어요" });
                  onClose();
                  onDeleted?.();
                },
                onError: (e) => toast.push({ tone: "error", title: "삭제하지 못했습니다", description: e.message }),
              })
            }
          >
            삭제
          </Button>
        </>
      }
    />
  );
}

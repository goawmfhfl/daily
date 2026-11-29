"use client";

import * as React from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";
import { BookCover } from "./book-cover";
import type { BookRow } from "@/lib/types";

/** 올리기 전에 기기에서 줄인다: 긴 변 900px, JPEG */
const MAX_SIDE = 900;

export async function shrinkImage(file: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("이미지를 처리하지 못했어요.");
  // 투명한 PNG 가 검게 나오지 않게
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("이미지를 처리하지 못했어요."))), "image/jpeg", 0.86),
  );
}

export interface CoverDraft {
  /** 새로 고른 이미지 (줄인 것). null 이면 표지 빼기 */
  blob: Blob | null;
  preview: string | null;
}

/**
 * 표지 고르기: 눌러서 파일 선택, 끌어다 놓기, 붙여넣기(웹에서 복사한 이미지).
 * draft 가 undefined 면 아직 손대지 않은 상태 (지금 표지를 보여 준다).
 */
export function CoverPicker({
  book,
  draft,
  onChange,
  className,
}: {
  book: Pick<BookRow, "id" | "title" | "author" | "cover_path">;
  draft: CoverDraft | undefined;
  onChange: (draft: CoverDraft | undefined) => void;
  className?: string;
}) {
  const toast = useToast();
  const input = React.useRef<HTMLInputElement>(null);
  const [over, setOver] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const take = React.useCallback(
    async (file: Blob | null | undefined) => {
      if (!file) return;
      if (!file.type.startsWith("image/")) {
        toast.push({ tone: "error", title: "이미지 파일만 넣을 수 있어요" });
        return;
      }
      setBusy(true);
      try {
        const blob = await shrinkImage(file);
        onChange({ blob, preview: URL.createObjectURL(blob) });
      } catch {
        toast.push({ tone: "error", title: "이 이미지는 열 수 없어요", description: "JPG나 PNG로 다시 시도해 주세요." });
      } finally {
        setBusy(false);
      }
    },
    [onChange, toast],
  );

  // 창 어디서든 붙여넣기 (이 고르기 칸이 떠 있는 동안)
  React.useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (!file) return;
      e.preventDefault();
      void take(file);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [take]);

  // 미리보기 주소 정리
  const preview = draft?.preview ?? null;
  React.useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const hasCover = draft ? !!draft.blob : !!book.cover_path;
  const shown = draft && !draft.blob ? { ...book, cover_path: null } : book;

  return (
    <div className={cn("space-y-2", className)}>
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void take(e.dataTransfer.files[0]);
        }}
        aria-label="표지 이미지 고르기"
        className={cn(
          "group relative block w-full rounded-[6px] outline-none transition-transform focus-visible:ring-2 focus-visible:ring-accent/50",
          over && "scale-[1.02]",
        )}
      >
        <BookCover book={shown} preview={preview} size="md" />
        <span
          className={cn(
            "absolute inset-0 flex flex-col items-center justify-center gap-1.5 rounded-[6px] bg-black/45 text-caption font-medium text-white transition-opacity",
            over || busy ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
            !hasCover && !busy && "opacity-100 bg-black/30",
          )}
        >
          <ImagePlus className="size-5" />
          {busy ? "줄이는 중…" : over ? "여기에 놓기" : hasCover ? "표지 바꾸기" : "표지 넣기"}
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void take(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <p className="text-center text-micro leading-snug text-subtle">눌러서 고르기 · 끌어다 놓기 · 붙여넣기</p>
      {hasCover && (
        <button
          type="button"
          onClick={() => onChange(book.cover_path ? { blob: null, preview: null } : undefined)}
          className="mx-auto flex items-center gap-1 text-micro font-medium text-muted hover:text-danger"
        >
          <Trash2 className="size-3" /> 표지 빼기
        </button>
      )}
    </div>
  );
}

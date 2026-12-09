"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { BookmarkCheck, BookmarkPlus } from "lucide-react";
import { useAddZhVocab, useZhLookup, useZhVocab, useZhVocabJobs } from "@/lib/query/hooks";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";

/** 풀어 줄 만한 선택인지: 한자가 있고, 너무 길지 않게 (문장까지 20자) */
const MAX_LEN = 20;
const EDGE = /^[\s\p{P}\p{S}\d]+|[\s\p{P}\p{S}\d]+$/gu;

function cleanSelection(raw: string) {
  const t = raw.replace(/\s+/g, "").replace(EDGE, "");
  if (!t || [...t].length > MAX_LEN || !/\p{Script=Han}/u.test(t)) return null;
  return t;
}

/** 선택한 글이 들어 있는 문장 (AI가 문맥에 맞는 뜻을 고르게) */
function sentenceAround(container: Element | null, text: string) {
  const all = (container?.textContent ?? "").replace(/\s+/g, "");
  const sentence = all.split(/(?<=[。！？；!?])/).find((s) => s.includes(text));
  return (sentence ?? all.slice(0, 120)).trim() || null;
}

interface Picked {
  text: string;
  context: string | null;
  /** 선택 영역 (화면 기준) */
  rect: { top: number; bottom: number; left: number; width: number };
}

/**
 * 안쪽 글에서 중국어를 드래그(모바일은 길게 눌러 선택)하면
 * 선택 옆에 작은 카드가 떠서 병음 · 품사 · 문맥 속 뜻을 바로 보여 준다 (단어장에 있으면 저장된 뜻).
 * 카드의 "단어장에 추가"를 누르면 그때 단어장 AI가 뜻 · 예문 카드를 만든다.
 * 문맥은 가장 가까운 [data-zh-context] 요소의 글에서 그 문장을 찾아 쓴다.
 */
export function SelectToVocab({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const cardRef = React.useRef<HTMLDivElement>(null);
  /** 마지막으로 누른 곳이 카드 안인지 (모바일은 카드를 누르면 선택이 풀리므로 그때는 카드를 둔다) */
  const insideRef = React.useRef(false);
  const [picked, setPicked] = React.useState<Picked | null>(null);

  const read = React.useCallback(() => {
    const sel = window.getSelection();
    const root = ref.current;
    if (!sel || sel.isCollapsed || sel.rangeCount === 0 || !root) {
      if (insideRef.current) return;
      return setPicked(null);
    }
    const range = sel.getRangeAt(0);
    if (!root.contains(range.commonAncestorContainer)) return setPicked(null);
    const text = cleanSelection(sel.toString());
    if (!text) return setPicked(null);
    const r = range.getBoundingClientRect();
    if (!r.width && !r.height) return setPicked(null);
    // 스크롤로 선택이 화면 밖에 있으면 숨긴다
    if (r.bottom < 0 || r.top > window.innerHeight) return setPicked(null);
    const node = range.startContainer.nodeType === 1 ? (range.startContainer as Element) : range.startContainer.parentElement;
    setPicked({
      text,
      context: sentenceAround(node?.closest("[data-zh-context]") ?? null, text),
      rect: { top: r.top, bottom: r.bottom, left: r.left, width: r.width },
    });
  }, []);

  React.useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    // 드래그하는 동안 계속 바뀌므로 잠깐 멈춘 뒤에 읽는다
    const onChange = () => {
      if (t) clearTimeout(t);
      t = setTimeout(read, 200);
    };
    const onDown = (e: PointerEvent) => {
      const inside = !!cardRef.current?.contains(e.target as Node);
      insideRef.current = inside;
      // 선택이 이미 풀린 채로 바깥을 누르면 selectionchange 가 없으니 여기서 닫는다
      if (!inside && (window.getSelection()?.isCollapsed ?? true)) setPicked(null);
    };
    const close = () => {
      insideRef.current = false;
      setPicked(null);
    };
    // 스크롤하면 카드가 선택을 따라간다 (선택이 풀린 뒤면 닫는다)
    let frame: ReturnType<typeof setTimeout> | null = null;
    const onScroll = () => {
      if (frame) return;
      frame = setTimeout(() => {
        frame = null;
        if (window.getSelection()?.isCollapsed ?? true) close();
        else read();
      }, 30);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      window.getSelection()?.removeAllRanges();
      close();
    };
    document.addEventListener("selectionchange", onChange);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (t) clearTimeout(t);
      if (frame) clearTimeout(frame);
      document.removeEventListener("selectionchange", onChange);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", onScroll);
    };
  }, [read]);

  return (
    <div ref={ref} className={className}>
      {children}
      {picked && createPortal(<LookupCard ref={cardRef} picked={picked} />, document.body)}
    </div>
  );
}

const CARD_W = 300;
/** 카드 높이 어림 (위 · 아래 어디에 둘지 고를 때만) */
const CARD_H = 160;

function LookupCard({ picked, ref }: { picked: Picked; ref: React.Ref<HTMLDivElement> }) {
  const vocab = useZhVocab();
  const add = useAddZhVocab();
  const jobs = useZhVocabJobs();
  const savedItem = vocab.data?.find((v) => v.hanzi === picked.text || v.input === picked.text);
  // 단어장에 있으면 저장된 뜻을 바로 보여 주고 AI 에 묻지 않는다
  const lookup = useZhLookup(picked.text, picked.context, !savedItem);
  const pending = jobs.some((j) => j.status === "pending" && j.text === picked.text);

  const pinyin = savedItem?.pinyin ?? lookup.data?.pinyin;
  const pos = savedItem ? savedItem.part_of_speech : lookup.data?.part_of_speech;
  const meaning = savedItem ? savedItem.meaning : lookup.data?.meaning;

  function save() {
    if (savedItem || pending) return;
    // 결과 알림 · 단어장 반영은 훅이 맡는다 (화면을 떠나도 끝까지). 카드는 뜻을 계속 보게 둔다
    add.mutate({ text: picked.text, context: picked.context });
  }

  // 데스크톱은 선택 위에, 터치 화면은 기본 메뉴가 위에 뜨므로 아래에 (자리가 없으면 반대로)
  const coarse = window.matchMedia?.("(pointer: coarse)").matches;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(CARD_W, vw - 24);
  const left = Math.min(Math.max(picked.rect.left + picked.rect.width / 2, width / 2 + 12), vw - width / 2 - 12);
  const fitsBelow = picked.rect.bottom + 12 + CARD_H < vh;
  const fitsAbove = picked.rect.top - 12 - CARD_H > 0;
  const above = coarse ? !fitsBelow && fitsAbove : fitsAbove || !fitsBelow;
  const top = above ? picked.rect.top - 10 : picked.rect.bottom + 10;

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={`${picked.text} 뜻`}
      // 누르는 순간 선택이 풀리지 않게 (데스크톱)
      onMouseDown={(e) => e.preventDefault()}
      style={{ top, left, width }}
      className={cn(
        "fixed z-[60] -translate-x-1/2 rounded-xl border border-border bg-surface p-3.5 shadow-lg animate-fade-in",
        above && "-translate-y-full",
      )}
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span lang="zh-CN" className="text-[1.25rem] font-semibold leading-snug">{picked.text}</span>
        {pinyin ? (
          <span className="text-caption text-muted">{pinyin}</span>
        ) : (
          lookup.isPending && <Skeleton className="h-3.5 w-20" />
        )}
      </div>

      <div className="mt-1.5 min-h-5 text-caption leading-relaxed">
        {meaning ? (
          <p className="line-clamp-4 text-foreground/90">
            {pos && <span className="mr-1.5 rounded bg-surface-2 px-1.5 py-0.5 text-micro text-muted">{pos}</span>}
            {meaning}
          </p>
        ) : lookup.isError ? (
          <p className="text-subtle">
            뜻을 찾지 못했어요 ·{" "}
            <button type="button" onClick={() => void lookup.refetch()} className="font-medium text-foreground underline underline-offset-2">
              다시 찾기
            </button>
          </p>
        ) : lookup.isPending ? (
          <p className="inline-flex items-center gap-1.5 text-subtle">
            <Spinner className="size-3.5" /> 뜻 찾는 중…
          </p>
        ) : (
          <p className="text-subtle">뜻을 찾지 못했어요</p>
        )}
      </div>

      <div className="mt-3 flex justify-end">
        <button
          type="button"
          onClick={save}
          disabled={!!savedItem || pending}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-caption font-semibold transition-colors",
            savedItem
              ? "text-accent"
              : pending
                ? "bg-surface-2 text-muted"
                : "bg-primary text-primary-foreground hover:opacity-90",
          )}
        >
          {pending ? (
            <Spinner className="size-3.5" />
          ) : savedItem ? (
            <BookmarkCheck className="size-3.5" />
          ) : (
            <BookmarkPlus className="size-3.5" />
          )}
          {savedItem ? "단어장에 있음" : pending ? "예문 만드는 중…" : "단어장에 추가"}
        </button>
      </div>
    </div>
  );
}

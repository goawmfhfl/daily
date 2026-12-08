"use client";

import * as React from "react";
import { BookmarkCheck, BookmarkPlus, Ear, Mic, Snail, Sparkles, Square, Volume2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { playSpeech, usePlayState } from "@/lib/talk-audio";
import { useAddZhVocab, useZhVocab, useZhVocabJobs } from "@/lib/query/hooks";
import type { TalkAiMessage, TalkExpression, TalkGender, TalkUserMessage } from "@/lib/types";
import { ZhSentence } from "@/components/chinese/zh-sentence";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";

/* 회화 연습 화면들이 함께 쓰는 조각: 듣기 버튼, 말풍선, 표현 줄, 점수 점 */

/** 듣기 · 천천히 듣기 */
export function PlayButtons({
  id,
  text,
  gender,
  slow = true,
  className,
}: {
  id: string;
  text: string;
  gender: TalkGender;
  slow?: boolean;
  className?: string;
}) {
  const st = usePlayState();
  const toast = useToast();
  async function play(key: string, isSlow: boolean) {
    const ok = await playSpeech({ key, text, gender, slow: isSlow });
    if (!ok) toast.push({ tone: "error", title: "소리를 내지 못했어요", description: "한 번 더 눌러 주세요." });
  }
  const btn = (key: string, isSlow: boolean) => {
    const playing = st.playing === key;
    const loading = st.loading === key;
    return (
      <button
        type="button"
        onClick={() => void play(key, isSlow)}
        aria-label={playing ? "멈추기" : isSlow ? "천천히 듣기" : "듣기"}
        title={isSlow ? "천천히 듣기 (0.75배)" : "듣기"}
        className={cn(
          "inline-flex size-7 items-center justify-center rounded-full transition-colors",
          playing ? "bg-accent text-accent-foreground" : "text-muted hover:bg-surface-2 hover:text-foreground",
        )}
      >
        {loading ? (
          <Spinner className="size-3.5" />
        ) : playing ? (
          <Square className="size-3 fill-current" />
        ) : isSlow ? (
          <Snail className="size-4" />
        ) : (
          <Volume2 className="size-4" />
        )}
      </button>
    );
  };
  return (
    <span className={cn("inline-flex items-center", className)}>
      {btn(id, false)}
      {slow && btn(`${id}:slow`, true)}
    </span>
  );
}

/** 상대의 말 */
export function AiBubble({
  id,
  msg,
  gender,
  role,
  showPinyin,
  showKo,
  listen,
}: {
  id: string;
  msg: TalkAiMessage;
  gender: TalkGender;
  role: string;
  showPinyin: boolean;
  showKo: boolean;
  /** 듣기 모드: 글자를 가리고 소리만 (누르면 보임) */
  listen: boolean;
}) {
  const [ko, setKo] = React.useState(false);
  const [shown, setShown] = React.useState(false);
  const hidden = listen && !shown;
  return (
    <div className="flex max-w-[92%] flex-col items-start gap-1 sm:max-w-[85%]">
      <span className="px-1 text-micro font-medium text-subtle">{role}</span>
      <div className="rounded-2xl rounded-tl-md border border-border bg-surface px-4 py-3 shadow-sm">
        {hidden ? (
          <button
            type="button"
            onClick={() => setShown(true)}
            className="flex items-center gap-2 py-1 text-caption text-muted hover:text-foreground"
          >
            <Ear className="size-4" />
            듣고 알아들어 보세요 · <span className="underline underline-offset-2">글자 보기</span>
          </button>
        ) : (
          <ZhSentence segments={msg.segments} showPinyin={showPinyin} size="md" context={msg.hanzi} />
        )}
        {(showKo || ko) && !hidden && <p className="mt-2 text-caption text-muted">{msg.ko}</p>}
        <div className="-mb-1 -ml-1 mt-1.5 flex items-center gap-1">
          <PlayButtons id={id} text={msg.hanzi} gender={gender} />
          {!showKo && !hidden && (
            <button
              type="button"
              onClick={() => setKo((v) => !v)}
              className="ml-1 rounded-full px-2 py-0.5 text-micro font-medium text-subtle hover:bg-surface-2 hover:text-foreground"
            >
              {ko ? "해석 접기" : "해석"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** 받아쓴 글자: 확신이 낮았던 글자는 점선 밑줄 */
export function SpokenText({ text, unclear, className }: { text: string; unclear: number[]; className?: string }) {
  if (!unclear.length) return <span lang="zh-CN" className={className}>{text}</span>;
  const set = new Set(unclear);
  return (
    <span lang="zh-CN" className={className}>
      {[...text].map((c, i) =>
        set.has(i) ? (
          <span
            key={i}
            title="또렷하게 들리지 않았어요"
            className="underline decoration-warning decoration-dotted decoration-2 underline-offset-4"
          >
            {c}
          </span>
        ) : (
          <React.Fragment key={i}>{c}</React.Fragment>
        ),
      )}
    </span>
  );
}

/** 내 말 (+ 접힌 "더 자연스럽게") */
export function UserBubble({ id, msg, pending }: { id: string; msg: TalkUserMessage; pending?: boolean }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="ml-auto flex max-w-[92%] flex-col items-end gap-1 sm:max-w-[85%]">
      <div
        className={cn(
          "rounded-2xl rounded-tr-md bg-accent-soft px-4 py-2.5 text-[1.0625rem] leading-relaxed text-foreground",
          pending && "opacity-70",
        )}
      >
        <SpokenText text={msg.text} unclear={msg.unclear} />
      </div>
      <div className="flex items-center gap-2 px-1 text-micro text-subtle">
        {msg.via === "voice" && (
          <span className="inline-flex items-center gap-0.5">
            <Mic className="size-3" /> 말함
          </span>
        )}
        {msg.unclear.length > 0 && <span className="text-warning">밑줄: 또렷하게 들리지 않은 글자</span>}
        {msg.fix && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 font-medium text-muted hover:text-foreground"
          >
            <Sparkles className="size-3" /> {open ? "접기" : "더 자연스럽게"}
          </button>
        )}
      </div>
      {open && msg.fix && (
        <div className="w-full rounded-lg border border-dashed border-border-strong/70 bg-surface px-3 py-2 animate-fade-in">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p lang="zh-CN" className="text-body font-medium">{msg.fix.hanzi}</p>
              <p className="text-micro text-subtle">{msg.fix.pinyin}</p>
            </div>
            <PlayButtons id={`${id}:fix`} text={msg.fix.hanzi} gender="female" className="-mr-1 shrink-0" />
          </div>
          {msg.fix.note && <p className="mt-1 text-caption text-muted">{msg.fix.note}</p>}
        </div>
      )}
    </div>
  );
}

/** 상대가 답을 쓰는 중 */
export function TypingBubble({ role }: { role: string }) {
  return (
    <div className="flex flex-col items-start gap-1">
      <span className="px-1 text-micro font-medium text-subtle">{role}</span>
      <div className="flex gap-1 rounded-2xl rounded-tl-md border border-border bg-surface px-4 py-3.5 shadow-sm">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="size-1.5 rounded-full bg-subtle animate-pulse-soft"
            style={{ animationDelay: `${i * 0.2}s` }}
          />
        ))}
      </div>
    </div>
  );
}

/** 단어장에 넣기 (이미 있으면 표시) */
export function AddToVocab({ hanzi, context }: { hanzi: string; context?: string }) {
  const vocab = useZhVocab();
  const add = useAddZhVocab();
  const jobs = useZhVocabJobs();
  const saved = vocab.data?.some((v) => v.hanzi === hanzi);
  const pending = jobs.some((j) => j.status === "pending" && j.text === hanzi);
  return (
    <button
      type="button"
      onClick={() => add.mutate({ text: hanzi, context: context ?? null })}
      disabled={saved || pending}
      title={saved ? "단어장에 있어요" : "단어장에 추가"}
      aria-label={saved ? "단어장에 있어요" : "단어장에 추가"}
      className={cn(
        "inline-flex size-7 items-center justify-center rounded-full transition-colors",
        saved ? "text-accent" : "text-muted hover:bg-surface-2 hover:text-foreground disabled:opacity-60",
      )}
    >
      {pending ? (
        <Spinner className="size-3.5" />
      ) : saved ? (
        <BookmarkCheck className="size-4" />
      ) : (
        <BookmarkPlus className="size-4" />
      )}
    </button>
  );
}

/** 표현 한 줄: 한자 · 병음 · 뜻 + 듣기 (+ 단어장) */
export function ExpressionRow({
  id,
  e,
  gender = "female",
  note,
  vocab = true,
}: {
  id: string;
  e: TalkExpression;
  gender?: TalkGender;
  note?: string;
  vocab?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-2 py-2.5">
      <div className="min-w-0">
        <p lang="zh-CN" className="text-[1.0625rem] font-medium leading-snug">{e.hanzi}</p>
        <p className="text-micro text-subtle">{e.pinyin}</p>
        <p className="mt-0.5 text-caption text-muted">{e.ko}</p>
        {note && <p className="mt-0.5 text-micro text-subtle">{note}</p>}
      </div>
      <span className="-mr-1 flex shrink-0 items-center">
        <PlayButtons id={id} text={e.hanzi} gender={gender} />
        {vocab && <AddToVocab hanzi={e.hanzi} />}
      </span>
    </div>
  );
}

/** 1~5 점 */
export function ScoreDots({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("inline-flex gap-1", className)} aria-label={`5점 중 ${value}점`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={cn("size-2 rounded-full", i <= value ? "bg-accent" : "bg-surface-3")} />
      ))}
    </span>
  );
}

"use client";

import * as React from "react";
import { ChevronDown, RefreshCw } from "lucide-react";
import type { HskSetRow, HskStudyRow, HskWrongRow } from "@/lib/types";
import { hskStudyText, isOrderSet } from "@/lib/hsk";
import { useHskStudy, useZhVocab } from "@/lib/query/hooks";
import { cn } from "@/lib/utils";
import { Chip } from "@/components/ui/chip";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { PlayButtons } from "@/components/talk/talk-bits";
import { AddWord } from "./hsk-solve";

/*
 * 오답노트 단어 공부: 틀린 세트의 단어를 병음 · 뜻과 함께 보고 바로 단어장에 넣는다.
 * 1) 틀린 문항 단어 — 단어 보기(정답 · 내 답 포함)와, 틀린 문항의 근거 문장(듣기 · 3부분) · 빈칸 문장(1 · 2부분)에 나온 단어
 * 2) 지문(대본) 속 단어 — 나머지. 아주 쉬운 기초어는 뺀다
 * 병음 · 뜻은 채점 화면의 '문장 공부'와 같은 풀이(세트마다 한 번 만들어 저장)를 쓴다.
 */

/** 목록에서 빼는 기초어 (대명사 · 조사 · 아주 흔한 부사 · 동사) */
const BASIC = new Set(
  (
    "我们 你们 他们 她们 它们 咱们 自己 大家 这个 那个 这些 那些 这里 那里 这儿 那儿 这样 那样 这么 那么 什么 怎么 怎么样 为什么 哪里 哪儿 " +
    "因为 所以 但是 可是 而且 如果 虽然 还是 或者 然后 就是 不是 还有 已经 一直 一起 一定 一下 一点 一些 一个 一样 " +
    "可以 能够 应该 需要 知道 觉得 认为 喜欢 没有 不要 不会 不能 时候 现在 今天 明天 昨天 以后 以前 东西 事情 问题 " +
    "非常 比较 特别 真的 还要 只是 只要 不过 这种 那种 有些 很多 许多 所有 每个 每天 怎样 起来 出来 下来 上去 过来"
  ).split(" "),
);

const isWord = (s: string) => /^[一-鿿]{2,}$/.test(s) && !BASIC.has(s);
/** 보기가 모두 짧은 단어 · 구라 단어 공부에 넣을 만한지 (문장 보기는 뺀다) */
const wordLikeOptions = (options: string[]) => options.every((o) => /^[一-鿿]{1,6}$/.test(o));
/** 보기 설명 "개인 사진 — 이유" / "个人照片 개인 사진 — 이유" 에서 뜻만 */
function noteMeaning(note: string | undefined, option: string) {
  let m = (note ?? "").split(/\s+—\s+/)[0].trim();
  if (m.startsWith(option)) m = m.slice(option.length).trim();
  return m;
}

interface WordItem {
  hanzi: string;
  pinyin: string;
  ko: string;
  /** 단어장 카드를 만들 때 문맥으로 줄 문장 */
  context: string;
  /** "3번 정답" · "3번 내 답" · "3번 근거" */
  tags: { label: string; tone: "answer" | "mine" | "key" }[];
}

function collect(set: HskSetRow, wrong: HskWrongRow[], study: HskStudyRow | undefined) {
  const { text, marks } = hskStudyText(set);
  const sentences = (study?.sentences ?? []).map((s) => ({ ...s, text: text.slice(s.from, s.to) }));
  const lookup = new Map<string, { pinyin: string; ko: string }>();
  for (const s of sentences) for (const g of s.segments) if (!lookup.has(g.hanzi)) lookup.set(g.hanzi, g);

  const seen = new Map<string, WordItem>();
  const key: WordItem[] = [];
  const rest: WordItem[] = [];
  const push = (list: WordItem[], w: WordItem) => {
    const had = seen.get(w.hanzi);
    if (had) {
      for (const t of w.tags) if (!had.tags.some((x) => x.label === t.label)) had.tags.push(t);
      return;
    }
    seen.set(w.hanzi, w);
    list.push(w);
  };

  // 듣기 · 3부분은 문항 근거 문장, 1 · 2부분은 빈칸(정답)이 들어간 문장
  const keyWord = set.section === "listening" || set.part === 3 ? "근거" : "문장";
  for (const wr of [...wrong].sort((a, b) => a.blank_no - b.blank_no)) {
    const b = set.blanks.find((x) => x.no === wr.blank_no);
    if (!b) continue;
    // 단어 보기: 정답 · 내 답 먼저, 나머지 보기도 (헷갈린 단어끼리 같이 익히게)
    if (b.kind !== "sentence" && wordLikeOptions(b.options)) {
      const ctx = b.evidence ?? sentences.find((s) => s.text.includes(b.options[b.answer]))?.text ?? b.stem ?? "";
      const order = [b.answer, wr.selected, ...b.options.map((_, i) => i)].filter((v, i, a) => a.indexOf(v) === i);
      for (const i of order) {
        const o = b.options[i];
        if (!o) continue;
        const hit = lookup.get(o);
        push(key, {
          hanzi: o,
          pinyin: hit?.pinyin ?? "",
          ko: noteMeaning(b.option_notes[i], o) || hit?.ko || "",
          context: ctx,
          tags:
            i === b.answer
              ? [{ label: `${b.no}번 정답`, tone: "answer" }]
              : i === wr.selected
                ? [{ label: `${b.no}번 내 답`, tone: "mine" }]
                : [],
        });
      }
    }
    // 근거 · 정답이 들어간 문장의 단어
    const order = isOrderSet(set) ? set.choices?.[b.answer]?.text : undefined;
    const hot = sentences.filter(
      (s) =>
        marks.some((m) => m.no === b.no && m.kind !== "underline" && s.from < m.to && m.from < s.to) ||
        (order ? order.includes(s.text.trim()) : false),
    );
    for (const s of hot) {
      for (const g of s.segments) {
        if (isWord(g.hanzi)) push(key, { hanzi: g.hanzi, pinyin: g.pinyin, ko: g.ko, context: s.text, tags: [{ label: `${b.no}번 ${keyWord}`, tone: "key" }] });
      }
    }
  }
  for (const s of sentences) {
    for (const g of s.segments) if (isWord(g.hanzi)) push(rest, { hanzi: g.hanzi, pinyin: g.pinyin, ko: g.ko, context: s.text, tags: [] });
  }
  return { key, rest };
}

const PAGE = 24;

export function WrongWords({ set, wrong }: { set: HskSetRow; wrong: HskWrongRow[] }) {
  const study = useHskStudy(set.id);
  const vocab = useZhVocab();
  const [onlyNew, setOnlyNew] = React.useState(false);
  const [more, setMore] = React.useState(false);
  // 지문에 없는 보기 단어는 풀이에 병음이 없어, 목록을 열 때만 병음 사전을 받아 채운다
  const [pinyinOf, setPinyinOf] = React.useState<((s: string) => string) | null>(null);
  React.useEffect(() => {
    let alive = true;
    void import("pinyin-pro").then((m) => {
      if (alive) setPinyinOf(() => (s: string) => m.pinyin(s));
    });
    return () => {
      alive = false;
    };
  }, []);
  const { key, rest } = React.useMemo(() => collect(set, wrong, study.data), [set, wrong, study.data]);
  const saved = React.useMemo(() => new Set((vocab.data ?? []).map((v) => v.hanzi)), [vocab.data]);
  const keep = (w: WordItem) => !onlyNew || !saved.has(w.hanzi);
  const keyShown = key.filter(keep);
  const restShown = rest.filter(keep);
  const savedCount = [...key, ...rest].filter((w) => saved.has(w.hanzi)).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-caption text-muted">
          단어 <b className="tabular text-foreground">{key.length + rest.length}</b>개
          {savedCount > 0 && <span className="ml-1">· 단어장에 {savedCount}개 있음</span>}
        </p>
        <Chip size="sm" className="ml-auto" selected={onlyNew} onClick={() => setOnlyNew((v) => !v)}>
          단어장에 없는 것만
        </Chip>
      </div>

      {keyShown.length > 0 && (
        <section className="space-y-2">
          <p className="text-micro font-semibold text-subtle">틀린 문항 단어</p>
          <WordGrid words={keyShown} setId={set.id} saved={saved} pinyinOf={pinyinOf} />
        </section>
      )}

      {study.isPending ? (
        <div className="space-y-2" aria-busy>
          <p className="flex items-center gap-2 text-caption text-muted">
            <Spinner className="size-4" /> 지문 단어에 병음과 뜻을 붙이고 있어요 · 세트마다 처음 한 번만 30초 안팎
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        </div>
      ) : study.isError ? (
        <p className="flex flex-wrap items-center gap-2 text-caption text-muted">
          지문 단어 풀이를 불러오지 못했어요.
          <button
            type="button"
            onClick={() => void study.refetch()}
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium text-foreground hover:bg-surface-2"
          >
            <RefreshCw className="size-3.5" /> 다시 시도
          </button>
        </p>
      ) : (
        restShown.length > 0 && (
          <section className="space-y-2">
            <p className="text-micro font-semibold text-subtle">
              {set.section === "listening" ? "대본" : "지문"} 속 단어 <span className="tabular">{restShown.length}</span>
            </p>
            <WordGrid words={more ? restShown : restShown.slice(0, PAGE)} setId={set.id} saved={saved} pinyinOf={pinyinOf} />
            {!more && restShown.length > PAGE && (
              <button
                type="button"
                onClick={() => setMore(true)}
                className="flex w-full items-center justify-center gap-1 rounded-lg py-2 text-caption font-medium text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
              >
                <ChevronDown className="size-4" /> {restShown.length - PAGE}개 더 보기
              </button>
            )}
          </section>
        )
      )}

      {onlyNew && keyShown.length === 0 && restShown.length === 0 && !study.isPending && (
        <p className="text-caption text-muted">이 세트의 단어는 모두 단어장에 있어요.</p>
      )}
    </div>
  );
}

function WordGrid({
  words,
  setId,
  saved,
  pinyinOf,
}: {
  words: WordItem[];
  setId: string;
  saved: Set<string>;
  pinyinOf: ((s: string) => string) | null;
}) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {words.map((w) => {
        const py = w.pinyin || pinyinOf?.(w.hanzi) || "";
        return (
        <li
          key={w.hanzi}
          className={cn(
            "flex items-start gap-2 rounded-lg border px-3 py-2",
            saved.has(w.hanzi) ? "border-transparent bg-surface-2/40" : "border-border bg-surface",
          )}
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span lang="zh-CN" className="text-[1.0625rem] font-semibold">{w.hanzi}</span>
              {py && <span className="text-caption text-subtle">{py}</span>}
              {w.tags.map((t) => (
                <span
                  key={t.label}
                  className={cn(
                    "rounded-full px-1.5 py-px text-[0.6875rem] font-semibold",
                    t.tone === "answer" && "bg-success-soft text-success",
                    t.tone === "mine" && "bg-danger-soft text-danger",
                    t.tone === "key" && "bg-warning-soft text-warning",
                  )}
                >
                  {t.label}
                </span>
              ))}
            </div>
            {w.ko && <p className="mt-0.5 text-caption leading-snug text-muted">{w.ko}</p>}
          </div>
          <PlayButtons id={`hskw:${setId}:${w.hanzi}`} text={w.hanzi} gender="female" slow={false} className="mt-0.5" />
          <AddWord word={w.hanzi} context={w.context} />
        </li>
        );
      })}
    </ul>
  );
}

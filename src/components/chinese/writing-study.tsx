"use client";

import * as React from "react";
import { ArrowRight, BookmarkPlus } from "lucide-react";
import { useAddZhVocab, useZhVocab, useZhVocabJobs } from "@/lib/query/hooks";
import type { ZhMistakePattern, ZhStudyKind, ZhStudyPick } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AddWord } from "@/components/hsk/hsk-solve";
import { PlayButtons } from "@/components/talk/talk-bits";

const KIND_LABEL: Record<ZhStudyKind, string> = { structure: "문장 구조", idiom: "숙어", word: "단어" };

/** 접어 두지 않고 보여 줄 예 (많이 틀릴수록 길어지지 않게) */
const MAX_EXAMPLES = 3;

/** 자주 틀리는 패턴: 이번 글과 지난 글에서 실제로 고친 곳을 근거로 보여 준다 */
export function MistakePatterns({ patterns }: { patterns: ZhMistakePattern[] }) {
  return (
    <ul className="space-y-4">
      {patterns.map((p, i) => (
        <li key={i} className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-body font-semibold">{p.title_ko}</p>
            <span className="text-micro tabular text-subtle">
              이번 글 {p.now.length}곳{p.past.length > 0 && ` · 지난 글 ${p.past.length}곳`}
            </span>
          </div>
          <p className="text-caption leading-relaxed text-foreground/85">{p.tip_ko}</p>
          <ul className="space-y-0.5">
            {[...p.now, ...p.past].slice(0, MAX_EXAMPLES).map((e, j) => (
              <li key={j} lang="zh-CN" className="flex flex-wrap items-baseline gap-x-2 text-caption">
                <span className="text-danger line-through decoration-danger/60">{e.original}</span>
                <ArrowRight className="size-3 self-center text-subtle" />
                <span className="font-medium text-success">{e.corrected || "(빼기)"}</span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/** 외우면 도움이 될 것: 하나씩 단어장에 넣는다. 문장 구조는 그 구조로 만든 문장이 들어간다 */
export function StudyPicks({ id, picks, showPinyin }: { id: string; picks: ZhStudyPick[]; showPinyin: boolean }) {
  return (
    <ul className="divide-y divide-border">
      {picks.map((s, i) => (
        <li key={i} className="space-y-1 py-3 first:pt-0 last:pb-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Badge>{KIND_LABEL[s.kind]}</Badge>
                {s.pattern && <span className="text-caption font-medium text-accent">{s.pattern}</span>}
              </div>
              <p data-zh-context lang="zh-CN" className="text-[1.125rem] font-medium leading-snug">{s.hanzi}</p>
            </div>
            <span className="flex shrink-0 items-center gap-1">
              <PlayButtons id={`${id}:study${i}`} text={s.hanzi} gender="female" />
              <AddWord word={s.hanzi} context={s.example?.hanzi ?? ""} />
            </span>
          </div>
          {showPinyin && <p className="text-caption text-subtle">{s.pinyin}</p>}
          <p className="text-caption">{s.meaning_ko}</p>
          <p className="text-caption leading-relaxed text-muted">{s.why_ko}</p>
          {s.example && (
            <p className="text-caption leading-relaxed text-muted">
              <span data-zh-context lang="zh-CN" className="mr-1.5 text-foreground/90">{s.example.hanzi}</span>
              {s.example.ko}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

/** 아직 단어장에 없는 것을 한 번에 */
export function AddAllPicks({ picks }: { picks: ZhStudyPick[] }) {
  const vocab = useZhVocab();
  const add = useAddZhVocab();
  const jobs = useZhVocabJobs();
  if (!vocab.data) return null;
  const left = picks.filter(
    (s) =>
      !vocab.data.some((v) => v.hanzi === s.hanzi || v.input === s.hanzi) &&
      !jobs.some((j) => j.status === "pending" && j.text === s.hanzi),
  );
  if (left.length < 2) return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => left.forEach((s) => add.mutate({ text: s.hanzi, context: s.example?.hanzi ?? null }))}
    >
      <BookmarkPlus className="size-3.5" /> {left.length}개 모두 단어장에
    </Button>
  );
}

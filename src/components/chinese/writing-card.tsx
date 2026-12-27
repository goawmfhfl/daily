"use client";

import * as React from "react";
import { ArrowRight, BookOpen, Check, Copy, GraduationCap, PenLine, Repeat2, Sparkles, Trash2 } from "lucide-react";
import { ZH_VOCAB_MAX_INPUT } from "@/lib/constants";
import { CORRECTION_KIND_LABEL } from "@/lib/hsk-writing";
import { useDeleteZhWriting } from "@/lib/query/hooks";
import type { ZhWritingRow } from "@/lib/types";
import { cn, relativeDayLabel, todayKey } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { MarkedEssay, locate } from "@/components/hsk/hsk-writing-result";
import { AddToVocab, PlayButtons } from "@/components/talk/talk-bits";
import { AddAllPicks, MistakePatterns, StudyPicks } from "./writing-study";
import { ZhSentence } from "./zh-sentence";

function Block({ title, action, children }: { title: React.ReactNode; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-2 border-t border-border px-5 py-4">
      <div className="flex min-h-7 items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-caption font-medium text-muted">{title}</p>
        {action && <span className="-mr-1 flex shrink-0 items-center">{action}</span>}
      </div>
      {children}
    </div>
  );
}

/** 듣기 + 단어장 (단어장은 길이 제한이 있어 긴 글에는 붙이지 않는다) */
function SentenceActions({ id, hanzi }: { id: string; hanzi: string }) {
  return (
    <>
      <PlayButtons id={id} text={hanzi} gender="female" />
      {hanzi.length <= ZH_VOCAB_MAX_INPUT && <AddToVocab hanzi={hanzi} />}
    </>
  );
}

/** 틀린 것과, 틀리지는 않지만 중국 사람은 그렇게 말하지 않는 것을 나눠 보여 준다 */
const KIND_LABEL = { ...CORRECTION_KIND_LABEL, expression: "더 자연스럽게" };

/** 첨삭 한 건: 내 글(고친 곳 표시) → 고친 이유 → 중국 사람이 쓴 것처럼 고친 문장 → 자주 틀리는 패턴 → 외울 표현 → 선생님 한마디 */
export function WritingCard({
  writing: w,
  showPinyin,
  highlight,
  onRewrite,
}: {
  writing: ZhWritingRow;
  showPinyin: boolean;
  highlight?: boolean;
  onRewrite: () => void;
}) {
  const f = w.feedback;
  const toast = useToast();
  const del = useDeleteZhWriting();
  const [active, setActive] = React.useState<number | null>(null);
  const [confirm, setConfirm] = React.useState(false);
  const marks = React.useMemo(() => locate(w.body, f.corrections), [w.body, f.corrections]);
  const perfect = f.corrected === w.body;

  async function copy() {
    try {
      await navigator.clipboard.writeText(f.corrected);
      toast.push({ tone: "success", title: "고친 문장을 복사했습니다" });
    } catch {
      toast.push({ tone: "error", title: "복사하지 못했습니다" });
    }
  }

  return (
    <article className={cn("surface-card overflow-hidden", highlight && "border-accent/40 shadow-md")}>
      <div className="space-y-2 px-5 py-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-micro font-medium text-subtle">
            {relativeDayLabel(todayKey(new Date(w.created_at)), todayKey())} · 내가 쓴 글
          </p>
          {marks.length > 0 && <Badge>고친 곳 {marks.length}</Badge>}
        </div>
        <MarkedEssay body={w.body} marks={marks} active={active} onPick={setActive} />
        <p className="whitespace-pre-line text-caption text-muted">{w.intent_ko ?? f.meaning_ko}</p>
        {perfect && (
          <p className="flex items-center gap-2 rounded-lg bg-success-soft/60 px-3.5 py-2.5 text-caption text-success">
            <Check className="size-3.5" /> 고칠 곳이 없어요. 중국 사람도 이렇게 써요.
          </p>
        )}
        {marks.length > 0 && (
          <ol className="divide-y divide-border pt-1">
            {marks.map((m) => (
              <li key={m.n} className={cn("-mx-2 flex gap-3 px-2 py-2.5 transition-colors", active === m.n && "bg-accent-soft/40")}>
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-surface-2 text-micro font-semibold tabular text-muted">
                  {m.n}
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-start gap-2">
                    <p lang="zh-CN" className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 text-body">
                      <span className="text-danger line-through decoration-danger/60">{m.c.original}</span>
                      <ArrowRight className="size-3.5 self-center text-subtle" />
                      <span className="font-semibold text-success">{m.c.corrected || "(빼기)"}</span>
                    </p>
                    <Badge className="shrink-0">{KIND_LABEL[m.c.kind]}</Badge>
                  </div>
                  <p className="text-caption leading-relaxed text-muted">{m.c.reason_ko}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>

      <Block title={perfect ? "내 문장" : f.natural ? "고친 문장" : <><Sparkles className="size-3.5 text-accent" /> 중국 사람이라면 이렇게</>} action={<SentenceActions id={`${w.id}:fix`} hanzi={f.corrected} />}>
        <ZhSentence segments={f.segments} showPinyin={showPinyin} context={f.corrected} size="md" />
      </Block>

      {/* 2026-12-27 전 첨삭에만 있다 */}
      {f.natural && (
        <Block
          title={<><Sparkles className="size-3.5 text-accent" /> 중국 사람이라면</>}
          action={<SentenceActions id={`${w.id}:nat`} hanzi={f.natural.hanzi} />}
        >
          <p data-zh-context lang="zh-CN" className="whitespace-pre-line text-[1.125rem] font-medium leading-relaxed">
            {f.natural.hanzi}
          </p>
          {showPinyin && <p className="text-caption text-subtle">{f.natural.pinyin}</p>}
          {f.natural.note_ko && <p className="text-caption leading-relaxed text-muted">{f.natural.note_ko}</p>}
        </Block>
      )}

      {!!f.patterns?.length && (
        <Block title={<><Repeat2 className="size-4" /> 자주 틀리는 패턴</>}>
          <MistakePatterns patterns={f.patterns} />
        </Block>
      )}

      {!!f.study?.length && (
        <Block title={<><BookOpen className="size-4" /> 외우면 도움이 될 표현</>} action={<AddAllPicks picks={f.study} />}>
          <StudyPicks id={w.id} picks={f.study} showPinyin={showPinyin} />
        </Block>
      )}

      {(f.good.length > 0 || f.comment_ko) && (
        <Block title={<><GraduationCap className="size-4" /> 선생님 한마디</>}>
          {f.comment_ko && <p className="text-body leading-relaxed">{f.comment_ko}</p>}
          {f.good.length > 0 && (
            <ul className="space-y-1.5">
              {f.good.map((g, i) => (
                <li key={i} className="text-caption leading-relaxed">
                  <span lang="zh-CN" className="mr-1.5 rounded bg-success-soft px-1.5 py-0.5 text-body font-medium text-success">
                    {g.quote}
                  </span>
                  <span className="text-muted">{g.note_ko}</span>
                </li>
              ))}
            </ul>
          )}
        </Block>
      )}

      <div className="flex flex-wrap items-center justify-end gap-1 border-t border-border bg-surface-2/40 px-3 py-1.5">
        <Button variant="ghost" size="sm" onClick={onRewrite} className="mr-auto" title="하려던 말만 보고 처음부터 다시 써 봐요">
          <PenLine className="size-3.5" /> 다시 써 보기
        </Button>
        <Button variant="ghost" size="sm" onClick={copy}>
          <Copy className="size-3.5" /> 복사
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setConfirm(true)} className="text-danger hover:text-danger">
          <Trash2 className="size-3.5" /> 삭제
        </Button>
      </div>

      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="이 글을 삭제할까요?"
        description="첨삭도 함께 삭제되며 되돌릴 수 없습니다."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>취소</Button>
            <Button
              variant="danger"
              loading={del.isPending}
              onClick={() =>
                del.mutate(w.id, {
                  onError: (e) => toast.push({ tone: "error", title: "삭제 실패", description: e.message }),
                })
              }
            >
              삭제
            </Button>
          </>
        }
      />
    </article>
  );
}

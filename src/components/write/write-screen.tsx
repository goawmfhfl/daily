"use client";

import * as React from "react";
import { MessageCircle, PenLine, Sparkles, Sun, Sunrise } from "lucide-react";
import { ENTRY_POLISH_MAX, type UserSettings } from "@/lib/constants";
import { formatDateKo } from "@/lib/utils";
import { WeatherLine } from "./weather-line";
import {
  useCreateEntry,
  useDailyBrief,
  usePolishDialogue,
  usePolishEntry,
  useSaveTags,
  useSetEntryTime,
  useTodayMessage,
  type SaveEntryResponse,
} from "@/lib/query/hooks";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { useToast } from "@/components/ui/toast";
import { Card, CardBody } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { TagConfirm, type ConfirmedTag } from "./tag-confirm";
import { SummaryView } from "@/components/entries/entry-summary";
import { HabitChecklist } from "./habit-checklist";
import { HabitGoals } from "./habit-goals";
import { TodoList } from "./todo-list";
import { DialogueComposer, EMPTY_DIALOGUE, type DialogueDraft } from "./dialogue-composer";
import { loadDraft, saveDraft, type DialogueUpgrade, type DraftPolish } from "@/lib/write-draft";
import { PolishButton, PolishResult } from "@/components/chinese/ko-polish";
import { DailyBriefDialog } from "./daily-brief-dialog";
import { TodayDialog } from "./today-dialog";

const BRIEF_SEEN = "daily:brief-seen:";
const TODAY_SEEN = "daily:today-seen:";

/** 이 사용자가 "어제의 나" · "오늘의 나"를 마지막으로 자동으로 본 날 */
function seenOn(prefix: string, userId: string) {
  try {
    return window.localStorage.getItem(prefix + userId);
  } catch {
    return null;
  }
}

function markSeen(prefix: string, userId: string, today: string) {
  try {
    window.localStorage.setItem(prefix + userId, today);
  } catch {
    // 저장소를 못 쓰면 다음 방문에 또 뜰 뿐
  }
}

type Phase = "idle" | "saving" | "confirm";
type SaveResponse = SaveEntryResponse;

export function WriteScreen({
  userId,
  today,
  settings,
  aiAvailable,
}: {
  /** 초안을 사용자별로 보관하기 위한 id */
  userId: string;
  /** 기기 기준 오늘 (yyyy-MM-dd) */
  today: string;
  settings: UserSettings;
  aiAvailable: boolean;
}) {
  const toast = useToast();
  const createEntry = useCreateEntry();
  const saveTags = useSaveTags();
  const setTime = useSetEntryTime();
  const polish = usePolishEntry();
  const dialoguePolish = usePolishDialogue();
  // 이전에 쓰다 만 초안이 있으면 그대로 이어서 (다른 탭·새로고침 후에도)
  const [initial] = React.useState(() => loadDraft(userId));
  const [mode, setMode] = React.useState<"free" | "dialogue">(initial?.mode ?? settings.default_mode);
  const [content, setContent] = React.useState(initial?.content ?? "");
  // 자유 메모·셀프 대화 모두 여기서 들고 있어 모드를 오가도 작성 중인 내용이 유지된다
  const [dialogue, setDialogue] = React.useState<DialogueDraft>(initial?.dialogue ?? EMPTY_DIALOGUE);
  // 다듬기는 입력칸의 글을 업그레이드한 글로 바로 바꾼다. 그 뒤에 직접 고쳐도 저장하기 전까지는 원래 글로 되돌릴 수 있다
  const [upgrade, setUpgrade] = React.useState<DraftPolish | null>(initial?.polish ?? null);
  const [dialogueUpgrade, setDialogueUpgrade] = React.useState<DialogueUpgrade | null>(initial?.dialoguePolish ?? null);

  // 입력할 때마다 이 브라우저에 보관 (내용이 비면 지운다)
  React.useEffect(() => {
    saveDraft(userId, { mode, content, dialogue, polish: upgrade, dialoguePolish: dialogueUpgrade });
  }, [userId, mode, content, dialogue, upgrade, dialogueUpgrade]);
  const [phase, setPhase] = React.useState<Phase>("idle");
  const [saved, setSaved] = React.useState<SaveResponse | null>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  // 어제의 나: 설정이 켜져 있고 오늘 아직 안 봤으면 처음 들어올 때 한 번 자동으로 띄운다
  const [autoBrief] = React.useState(() => settings.morning_brief && seenOn(BRIEF_SEEN, userId) !== today);
  const [briefOpen, setBriefOpen] = React.useState(false);
  const [briefDismissed, setBriefDismissed] = React.useState(false);
  const brief = useDailyBrief(today, autoBrief || briefOpen);
  const briefStatus = brief.data?.status;
  const showAuto = autoBrief && !briefDismissed && briefStatus === "ok";
  React.useEffect(() => {
    // 결과를 받았으면(보여줄 게 없어도) 오늘은 다시 자동으로 띄우지 않는다
    if (autoBrief && briefStatus) markSeen(BRIEF_SEEN, userId, today);
  }, [autoBrief, briefStatus, userId, today]);
  const closeBrief = React.useCallback(() => {
    setBriefOpen(false);
    setBriefDismissed(true);
  }, []);

  // 오늘의 나: 처음 들어올 때 바로 받기 시작하고, 어제의 나가 닫힌 뒤에(띄울 게 없었으면 바로) 한 번 띄운다
  const [autoToday] = React.useState(() => settings.today_message && seenOn(TODAY_SEEN, userId) !== today);
  const [todayOpen, setTodayOpen] = React.useState(false);
  const [todayDismissed, setTodayDismissed] = React.useState(false);
  const todayMsg = useTodayMessage(today, autoToday || todayOpen);
  const todayStatus = todayMsg.data?.status;
  const briefSettled = !autoBrief || briefDismissed || brief.isError || (briefStatus !== undefined && !showAuto);
  const showAutoToday =
    autoToday && !todayDismissed && briefSettled && !briefOpen && todayStatus === "ok";
  React.useEffect(() => {
    // 띄웠거나 보여 줄 게 없으면 오늘은 다시 자동으로 띄우지 않는다 (만들다 실패했으면 다음 방문에 다시)
    if (autoToday && (showAutoToday || todayStatus === "few" || todayStatus === "no_ai")) markSeen(TODAY_SEEN, userId, today);
  }, [autoToday, showAutoToday, todayStatus, userId, today]);
  const closeToday = React.useCallback(() => {
    setTodayOpen(false);
    setTodayDismissed(true);
  }, []);

  const dateKey = today;

  /** 저장에 성공하면 true */
  async function save(text: string, entryMode: "free" | "dialogue"): Promise<boolean> {
    if (!text.trim() || polish.isPending || dialoguePolish.isPending) return false;
    setPhase("saving");
    try {
      // 저장 결과(태그 포함)는 기록 캐시에 바로 들어가므로 다른 화면을 다시 불러올 필요가 없다
      const res = await createEntry.mutateAsync({
        content: text,
        mode: entryMode,
        entry_date: dateKey,
      });
      setSaved(res);
      // 대화를 저장할 때는 자유 메모에 쓰던 글을 건드리지 않는다 (대화는 DialogueComposer 가 비운다)
      if (entryMode === "free") {
        setContent("");
        setUpgrade(null);
      }
      if (res.suggestion) {
        setPhase("confirm");
      } else {
        setPhase("idle");
        toast.push({
          tone: "success",
          title: "기록이 저장되었습니다",
          description: res.ai_error ?? undefined,
        });
      }
      return true;
    } catch (e) {
      setPhase("idle");
      toast.push({
        tone: "error",
        title: "저장하지 못했습니다",
        description: e instanceof Error ? e.message : undefined,
      });
      return false;
    }
  }

  function changeContent(next: string) {
    setContent(next);
    // 다 지우고 새로 쓰기 시작하면 이전 글의 되돌리기는 필요 없다
    if (!next.trim()) setUpgrade(null);
  }

  function runPolish() {
    if (!content.trim() || phase !== "idle" || polish.isPending) return;
    const original = content;
    polish.mutate(original.trim(), {
      onSuccess: (result) => {
        if (!result.changed) {
          toast.push({ tone: "success", title: "이미 좋은 글이라 그대로 두었어요" });
          return;
        }
        setContent(result.polished);
        setUpgrade((prev) => ({ original, result, prev }));
      },
      onError: (e) => toast.push({ tone: "error", title: "글을 다듬지 못했습니다", description: e.message }),
    });
  }

  function undoPolish() {
    if (!upgrade) return;
    const edited = content !== upgrade.result.polished;
    if (edited && !window.confirm("다듬은 뒤에 직접 고친 내용은 사라져요. 다듬기 전 글로 되돌릴까요?")) return;
    setContent(upgrade.original);
    setUpgrade(upgrade.prev);
  }

  /** 떠오른 시각을 골랐으면 저장 (실패해도 기록·태그는 그대로) */
  function saveTime(id: string, occurredAt: Date | null) {
    if (!occurredAt) return;
    setTime.mutate(
      { id, occurred_at: occurredAt.toISOString() },
      { onError: (e) => toast.push({ tone: "error", title: "시각을 저장하지 못했습니다", description: e.message }) },
    );
  }

  async function confirmTags(tags: ConfirmedTag[], occurredAt: Date | null) {
    if (!saved) return;
    saveTime(saved.entry.id, occurredAt);
    try {
      await saveTags.mutateAsync({ id: saved.entry.id, tags });
      toast.push({ tone: "success", title: "태그가 저장되었습니다" });
    } catch (e) {
      toast.push({
        tone: "error",
        title: "태그 저장 실패",
        description: e instanceof Error ? e.message : undefined,
      });
    } finally {
      setPhase("idle");
      setSaved(null);
      textareaRef.current?.focus();
    }
  }

  function skipTags(occurredAt: Date | null) {
    if (saved) saveTime(saved.entry.id, occurredAt);
    setPhase("idle");
    setSaved(null);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      void save(content, "free");
    }
  }

  const composerDisabled = phase !== "idle" || polish.isPending || dialoguePolish.isPending;
  const tooLongToPolish = content.trim().length > ENTRY_POLISH_MAX;

  return (
    // 한 줄로: 입력 → 저장 후 확인 → 지속 활동 (넓은 화면에서도 가로로 벌리지 않는다)
    <div className="mx-auto max-w-3xl space-y-6">
      <DailyBriefDialog open={briefOpen || showAuto} onClose={closeBrief} today={today} query={brief} />
      <TodayDialog open={(todayOpen || showAutoToday) && !briefOpen && !showAuto} onClose={closeToday} today={today} query={todayMsg} />

      <section className="min-w-0">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="text-caption font-medium text-accent">
                {formatDateKo(dateKey, "yyyy년 M월 d일 EEEE")}
              </p>
              <button
                type="button"
                onClick={() => setBriefOpen(true)}
                className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-0.5 text-micro font-semibold text-muted transition-colors hover:bg-surface-3 hover:text-foreground"
              >
                <Sunrise className="size-3.5" />
                어제의 나
              </button>
              <button
                type="button"
                onClick={() => setTodayOpen(true)}
                className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-0.5 text-micro font-semibold text-accent transition-colors hover:bg-accent-soft/70"
              >
                <Sun className="size-3.5" />
                오늘의 나
              </button>
            </div>
            <WeatherLine className="mt-2" />
          </div>
          <Segmented<"free" | "dialogue">
            value={mode}
            onChange={(v) => {
              if (composerDisabled) return;
              setMode(v);
            }}
            options={[
              { value: "free", label: "자유 메모", icon: <PenLine className="size-4" /> },
              { value: "dialogue", label: "대화형", icon: <MessageCircle className="size-4" /> },
            ]}
          />
        </div>

        <Card className="overflow-hidden">
          {mode === "free" ? (
            <CardBody className="p-0">
              <Textarea
                ref={textareaRef}
                value={content}
                onChange={(e) => changeContent(e.target.value)}
                onKeyDown={onKeyDown}
                disabled={composerDisabled}
                autoResize
                placeholder="아무렇게나 적어도 괜찮습니다. 감정, 사건, 상황은 저장 후 AI가 태그로 제안합니다."
                className="min-h-[220px] rounded-none border-0 bg-transparent px-5 py-5 text-[1.0625rem] leading-[1.75] shadow-none focus:ring-0 sm:min-h-[280px]"
                autoFocus
              />
              {upgrade && (
                <div className="px-4 pb-4">
                  <PolishResult
                    original={upgrade.original}
                    result={upgrade.result}
                    onUndo={undoPolish}
                    foldOriginal
                    disabled={composerDisabled}
                  />
                </div>
              )}
              <div className="flex items-center justify-between gap-3 border-t border-border bg-surface-2/50 px-4 py-3 sm:justify-end">
                <span className="text-micro text-subtle">
                  {content.length > 0 ? `${content.length}자` : ""}
                  {tooLongToPolish && ` · 다듬기는 ${ENTRY_POLISH_MAX.toLocaleString("ko-KR")}자까지`}
                  {/* 좁은 화면은 버튼이 둘이라 단축키 안내는 넓은 화면에서만 */}
                  <span className="hidden sm:inline">{content.length > 0 ? " · " : ""}⌘/Ctrl + Enter</span>
                </span>
                <div className="flex shrink-0 items-center gap-2">
                  <PolishButton
                    onClick={runPolish}
                    loading={polish.isPending}
                    disabled={!content.trim() || !aiAvailable || tooLongToPolish || phase !== "idle"}
                  />
                  <Button
                    onClick={() => save(content, "free")}
                    disabled={!content.trim() || composerDisabled}
                    loading={phase === "saving"}
                  >
                    저장
                  </Button>
                </div>
              </div>
            </CardBody>
          ) : (
            <DialogueComposer
              draft={dialogue}
              onDraftChange={setDialogue}
              upgrade={dialogueUpgrade}
              onUpgradeChange={setDialogueUpgrade}
              polish={dialoguePolish}
              aiAvailable={aiAvailable}
              saving={phase === "saving"}
              onSave={(text) => save(text, "dialogue")}
            />
          )}
        </Card>

        {!aiAvailable && (
          <p className="mt-3 text-caption text-warning">
            OPENAI_API_KEY 가 설정되지 않아 저장은 되지만 태그 제안과 AI 응답은 생략됩니다.
          </p>
        )}

      </section>

      <AfterSave saved={saved} phase={phase} onConfirm={confirmTags} onSkip={skipTags} />
      <TodoList today={dateKey} />
      <HabitChecklist dateKey={dateKey} />
      <HabitGoals dateKey={dateKey} />
    </div>
  );
}

function AfterSave({
  saved,
  phase,
  onConfirm,
  onSkip,
}: {
  saved: SaveResponse | null;
  phase: Phase;
  onConfirm: (tags: ConfirmedTag[], occurredAt: Date | null) => void;
  onSkip: (occurredAt: Date | null) => void;
}) {
  if (phase === "saving") {
    return (
      <Card>
        <CardBody className="space-y-3">
          <div className="flex items-center gap-2 text-caption text-muted">
            <Sparkles className="size-4 animate-pulse-soft text-accent" />
            저장하고 요약과 태그를 만드는 중…
          </div>
          <div className="space-y-2">
            <div className="h-3 w-4/5 animate-pulse-soft rounded bg-surface-3" />
            <div className="h-3 w-3/5 animate-pulse-soft rounded bg-surface-3" />
          </div>
        </CardBody>
      </Card>
    );
  }
  if (phase !== "confirm" || !saved?.suggestion) return null;
  return (
    <>
      <Card className="animate-fade-up border-accent/30 bg-accent-soft/40">
        <CardBody className="space-y-2">
          <div className="flex items-center gap-2">
            <Badge tone="accent">AI</Badge>
          </div>
          <p className="text-body leading-relaxed">{saved.suggestion.reply}</p>
        </CardBody>
      </Card>
      {saved.entry.summary && (
        <Card className="animate-fade-up">
          <CardBody className="space-y-2.5">
            <p className="text-micro font-semibold text-muted">이렇게 요약해 뒀어요</p>
            <SummaryView summary={saved.entry.summary} size="sm" />
          </CardBody>
        </Card>
      )}
      <TagConfirm
        key={saved.entry.id}
        suggestion={saved.suggestion}
        savedAt={saved.entry.created_at}
        onConfirm={onConfirm}
        onSkip={onSkip}
      />
    </>
  );
}

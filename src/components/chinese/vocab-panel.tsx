"use client";

import * as React from "react";
import { AlertCircle, AlertTriangle, BookOpen, Check, Minus, Play, Plus, RefreshCw, RotateCw, Search, Sparkles, X } from "lucide-react";
import {
  ZH_VOCAB_KINDS,
  ZH_VOCAB_KIND_LABEL,
  ZH_VOCAB_MAX_INPUT,
  type ZhVocabKind,
} from "@/lib/constants";
import type { ZhVocabRow } from "@/lib/types";
import {
  useAddZhVocab,
  useDismissZhVocabJob,
  useMoreZhExamples,
  useToday,
  useRegenerateZhVocab,
  useRegeneratingIds,
  useStartZhVocab,
  useZhVocabJobs,
  type ZhVocabJob,
} from "@/lib/query/hooks";
import { Spinner } from "@/components/ui/spinner";
import { Card, CardBody } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { SectionTitle } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Pagination } from "@/components/ui/pagination";
import { useToast } from "@/components/ui/toast";
import { VocabCard } from "./vocab-card";
import { VocabTestSetup, shuffle } from "./vocab-test-setup";
import { VocabTest } from "./vocab-test";
import { STATUS_META, vocabStatus, wrongCount, type VocabStatus } from "@/lib/zh-review";
import { cn, todayKey } from "@/lib/utils";
import { nonKoreanFields } from "@/lib/zh-lang";

type Filter = "all" | ZhVocabKind;

/** 목록 위 외운 정도 칩 순서 (틀린 단어는 구분선 뒤에 따로) */
const STATUS_ORDER: VocabStatus[] = ["new", "learning", "due", "scheduled", "mastered"];

type StatusFilter = VocabStatus;

/** 단어장 한 쪽에 보여 줄 카드 수 */
const PAGE_SIZE = 20;

export function VocabPanel({
  items,
  showPinyin,
  hide,
  pinyinToggle,
  aiAvailable,
}: {
  items: ZhVocabRow[];
  showPinyin: boolean;
  /** 뜻만 보고 중국어 떠올리기 */
  hide: boolean;
  pinyinToggle: React.ReactNode;
  aiAvailable: boolean;
}) {
  const toast = useToast();
  const add = useAddZhVocab();
  const jobs = useZhVocabJobs();
  const dismiss = useDismissZhVocabJob();
  const [text, setText] = React.useState("");
  const [filter, setFilter] = React.useState<Filter>("all");
  const [q, setQ] = React.useState("");
  const [status, setStatus] = React.useState<StatusFilter | null>(null);
  /** 외우지 않음을 볼 때: 외우기 시작할 단어 고르기 */
  const [picked, setPicked] = React.useState<Set<string>>(() => new Set());
  const start = useStartZhVocab();
  const moreExamples = useMoreZhExamples();
  const sectionRef = React.useRef<HTMLElement>(null);
  /** 진행 중인 단어 시험 (시작할 때 문제 순서를 고정) */
  const [session, setSession] = React.useState<{ key: number; queue: string[]; tones: boolean; retry: number } | null>(null);
  const today = useToday() ?? todayKey();
  /** 중복 입력으로 찾아간 카드 (언제 찾아갔는지와 함께) */
  const [jump, setJump] = React.useState<{ id: string; at: number } | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const cardRefs = React.useRef(new Map<string, HTMLElement>());
  const listTopRef = React.useRef<HTMLDivElement>(null);
  /** 몇 쪽을 보는지 — 거르는 조건이 바뀌면 1쪽으로 돌아간다 */
  const filterKey = `${filter}|${status ?? ""}|${q.trim().toLowerCase()}`;
  const [paging, setPaging] = React.useState({ key: filterKey, page: 1 });

  const trimmed = text.trim();
  // 진행 중·실패한 요청은 위에 카드로, 최근 것이 위로
  const active = React.useMemo(
    () =>
      jobs
        .filter((j) => j.status === "pending" || j.status === "error")
        .sort((a, b) => b.submittedAt - a.submittedAt),
    [jobs],
  );
  const pendingCount = active.filter((j) => j.status === "pending").length;

  // 가장 최근 사건(새로 완성된 카드 또는 중복으로 찾아간 카드)을 강조
  const focusId = React.useMemo(() => {
    const done = jobs
      .filter((j) => j.status === "success" && j.itemId && !j.duplicate)
      .sort((a, b) => b.submittedAt - a.submittedAt)[0];
    if (jump && (!done || jump.at > done.submittedAt)) return jump.id;
    return done?.itemId ?? null;
  }, [jobs, jump]);

  function goTo(id: string) {
    setFilter("all");
    setStatus(null);
    setQ("");
    // 조건을 모두 풀면 전체 목록이 되므로, 그 카드가 들어 있는 쪽으로 넘긴다
    const index = Math.max(0, items.findIndex((v) => v.id === id));
    setPaging({ key: "all||", page: Math.floor(index / PAGE_SIZE) + 1 });
    setJump({ id, at: Date.now() });
    requestAnimationFrame(() =>
      cardRefs.current.get(id)?.scrollIntoView({ behavior: "smooth", block: "center" }),
    );
  }

  /**
   * 보내자마자 입력창을 비워 다음 단어를 바로 쓸 수 있게 한다.
   * 이미 있거나 만드는 중인 항목은 요청을 보내지 않는다.
   */
  function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (!trimmed) return;
    const existing = items.find((v) => v.hanzi === trimmed || v.input === trimmed);
    if (existing) {
      toast.push({ tone: "info", title: "이미 단어장에 있는 항목이에요", description: existing.hanzi });
      setText("");
      goTo(existing.id);
      return;
    }
    if (active.some((j) => j.status === "pending" && j.text === trimmed)) {
      toast.push({ tone: "info", title: "지금 만드는 중이에요", description: trimmed });
      setText("");
      return;
    }
    add.mutate({ text: trimmed });
    setText("");
    inputRef.current?.focus();
  }

  function retry(job: ZhVocabJob) {
    dismiss(job.mutationId);
    add.mutate({ text: job.text, context: job.context });
  }

  const counts = React.useMemo(() => {
    const c: Record<Filter, number> = { all: items.length, word: 0, idiom: 0, sentence: 0 };
    for (const v of items) c[v.kind] += 1;
    return c;
  }, [items]);

  const filtered = React.useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = items.filter((v) => {
      if (filter !== "all" && v.kind !== filter) return false;
      if (status && vocabStatus(v, today) !== status) return false;
      if (!needle) return true;
      return (
        v.hanzi.includes(needle) ||
        v.pinyin.toLowerCase().includes(needle) ||
        v.meaning.toLowerCase().includes(needle) ||
        v.input.toLowerCase().includes(needle)
      );
    });
    // 틀린 단어는 많이 틀린 순, 같으면 최근에 틀린 순
    if (status === "wrong") {
      list.sort((a, b) => wrongCount(b) - wrongCount(a) || (b.last_wrong_at ?? "").localeCompare(a.last_wrong_at ?? ""));
    }
    return list;
  }, [items, filter, q, status, today]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = paging.key === filterKey ? Math.min(paging.page, pageCount) : 1;
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // 외우지 않음 칩을 고르면 카드마다 고름 칸이 생겨 여러 개를 한 번에 외우기 시작할 수 있다
  const pickMode = status === "new";
  /** 고른 것 중 지금 목록에 있는 외우지 않음 단어만 (옮겨졌거나 찾기로 빠진 건 뺀다) */
  const pickedNow = React.useMemo(() => {
    if (!pickMode) return new Set<string>();
    const visible = new Set(filtered.map((v) => v.id));
    return new Set([...picked].filter((id) => visible.has(id)));
  }, [pickMode, filtered, picked]);
  const pagePicked = paged.filter((v) => pickedNow.has(v.id)).length;

  function changeStatus(next: StatusFilter | null) {
    setStatus(next);
    setPicked(new Set());
  }
  function togglePick(id: string) {
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function togglePage() {
    const all = pagePicked === paged.length;
    setPicked((cur) => {
      const next = new Set(cur);
      for (const v of paged) {
        if (all) next.delete(v.id);
        else next.add(v.id);
      }
      return next;
    });
  }
  function togglePickAll() {
    setPicked(pickedNow.size === filtered.length ? new Set() : new Set(filtered.map((v) => v.id)));
  }
  function startPicked() {
    const ids = [...pickedNow];
    if (!ids.length) return;
    start.mutate(ids, {
      onSuccess: (items) => {
        setPicked(new Set());
        toast.push({ tone: "success", title: `${items.length}개를 외우는 중으로 옮겼어요`, description: "이제 단어 시험에 나와요." });
      },
      onError: (e) => toast.push({ tone: "error", title: "옮기지 못했습니다", description: e.message }),
    });
  }
  /** 시험 카드의 "골라서 시작하기": 외우지 않음 목록으로 데려간다 */
  function pickNew() {
    changeStatus("new");
    requestAnimationFrame(() => sectionRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  }

  function changePage(next: number) {
    setPaging({ key: filterKey, page: next });
    // 아래쪽에서 쪽을 넘기면 새 쪽의 첫 카드부터 보이게 목록 위로 올린다
    requestAnimationFrame(() => {
      const top = listTopRef.current;
      if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView({ block: "start" });
    });
  }

  const statusCounts = React.useMemo(() => {
    const c: Record<StatusFilter, number> = { new: 0, learning: 0, wrong: 0, due: 0, scheduled: 0, mastered: 0 };
    for (const v of items) c[vocabStatus(v, today)] += 1;
    return c;
  }, [items, today]);

  return (
    <div className="space-y-8">
      <Card>
        <CardBody className="space-y-3">
          <form onSubmit={submit} className="flex gap-2">
            <Input
              ref={inputRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                // 한글 조합 중 Enter 는 글자 확정용이라 보내지 않는다
                if (e.key === "Enter" && e.nativeEvent.isComposing) e.preventDefault();
              }}
              maxLength={ZH_VOCAB_MAX_INPUT}
              enterKeyHint="send"
              placeholder="단어·숙어·문장 입력 (예: 来得及, 马马虎虎, 여유가 없다)"
              className="h-11 text-[1.0625rem]"
            />
            <Button type="submit" size="lg" className="h-11" disabled={!trimmed || !aiAvailable}>
              <Plus className="size-4" /> 추가
            </Button>
          </form>
          <p className="flex items-center gap-1.5 text-caption text-subtle">
            <Sparkles className="size-3.5 text-accent" />
            중국어나 한국어로 넣으면 AI가 병음, 뜻, 해석, 예문 3개를 만들어 함께 저장합니다. 기다리지 않고 계속 넣어도 됩니다.
          </p>
          {!aiAvailable && (
            <p className="text-caption text-warning">OPENAI_API_KEY 가 설정되지 않아 카드를 만들 수 없습니다.</p>
          )}
        </CardBody>
      </Card>

      <NotKoreanBanner items={items} />

      {items.length > 0 && (
        <VocabTestSetup
          items={items}
          today={today}
          onStart={(queue, tones) => {
            setSession({ key: Date.now(), queue, tones, retry: 0 });
            // 늘 같은 예문으로 답을 외우지 않게, 예문이 모자란 단어는 시험 보는 동안 더 만들어 둔다
            if (aiAvailable) void moreExamples(queue);
          }}
          onPickNew={pickNew}
        />
      )}
      {session && (
        <VocabTest
          key={session.key}
          queue={session.queue}
          items={items}
          today={today}
          tones={session.tones}
          showPinyin={showPinyin}
          retry={session.retry}
          onClose={() => setSession(null)}
          onRetry={(ids) => setSession((s) => s && { key: Date.now(), queue: shuffle(ids), tones: s.tones, retry: s.retry + 1 })}
        />
      )}

      <section ref={sectionRef} className="scroll-mt-16 space-y-3 md:scroll-mt-6">
        <SectionTitle action={pinyinToggle}>
          {`단어장 ${items.length}`}
          {pendingCount > 0 && (
            <span className="ml-2 normal-case tracking-normal text-accent">· {pendingCount}개 만드는 중</span>
          )}
        </SectionTitle>

        {items.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Segmented<Filter>
                value={filter}
                onChange={setFilter}
                options={[
                  { value: "all", label: `전체 ${counts.all}` },
                  ...ZH_VOCAB_KINDS.map((k) => ({ value: k, label: `${ZH_VOCAB_KIND_LABEL[k]} ${counts[k]}` })),
                ]}
              />
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="한자, 병음, 뜻으로 찾기"
                  className="pl-9"
                />
              </div>
            </div>
            <StatusChips value={status} counts={statusCounts} onChange={changeStatus} />
          </div>
        )}

        {active.length > 0 && (
          <ul className="space-y-2">
            {active.map((j) => (
              <li key={j.mutationId}>
                <JobCard job={j} onRetry={() => retry(j)} onDismiss={() => dismiss(j.mutationId)} />
              </li>
            ))}
          </ul>
        )}

        {items.length === 0 && active.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="size-5" />}
            title="단어장이 비어 있습니다"
            description="외우고 싶은 단어나 숙어를 위에 넣어 보세요. 번역 탭에서 단어를 눌러 바로 추가할 수도 있습니다."
          />
        ) : filtered.length === 0 && items.length > 0 ? (
          <p className="rounded-lg border border-dashed border-border-strong/70 px-4 py-8 text-center text-caption text-muted">
            {status === "wrong" && statusCounts.wrong === 0
              ? "틀린 단어가 없어요. 단어 시험에서 틀리면 여기 따로 모이고, ‘다시 외우기’를 누르면 외우는 중으로 옮겨져요."
              : "조건에 맞는 항목이 없습니다."}
          </p>
        ) : (
          <div ref={listTopRef} className="scroll-mt-16 space-y-4 md:scroll-mt-6">
          {/* 예문·해석 속 모르는 단어도 드래그하면 뜻 · 병음, 원하면 단어장에 추가 */}
          <div>
          <ul className="space-y-3">
            {paged.map((v) => (
              <li key={v.id}>
                <VocabCard
                  ref={(el) => {
                    if (el) cardRefs.current.set(v.id, el);
                    else cardRefs.current.delete(v.id);
                  }}
                  item={v}
                  showPinyin={showPinyin}
                  hide={hide}
                  today={today}
                  highlight={v.id === focusId}
                  pick={pickMode ? { on: pickedNow.has(v.id), onToggle: () => togglePick(v.id) } : undefined}
                />
              </li>
            ))}
          </ul>
          </div>
          {pickMode && (
            <StartBar
              total={filtered.length}
              picked={pickedNow.size}
              pageSize={paged.length}
              pagePicked={pagePicked}
              onTogglePage={togglePage}
              onTogglePickAll={togglePickAll}
              onStart={startPicked}
              loading={start.isPending}
            />
          )}
          {pageCount > 1 && (
            <div className="space-y-1.5 pt-2">
              <Pagination page={page} pageCount={pageCount} onChange={changePage} />
              <p className="text-center text-micro text-subtle tabular">
                {filtered.length}개 중 {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)}
              </p>
            </div>
          )}
          </div>
        )}
      </section>
    </div>
  );
}

/**
 * 외우지 않음 목록 아래에 붙어 따라오는 막대: 고른 단어를 한 번에 외우는 중으로 옮긴다.
 * 휴대폰에서는 아래 탭 막대 위에 뜬다.
 */
function StartBar({
  total,
  picked,
  pageSize,
  pagePicked,
  onTogglePage,
  onTogglePickAll,
  onStart,
  loading,
}: {
  total: number;
  picked: number;
  pageSize: number;
  pagePicked: number;
  onTogglePage: () => void;
  onTogglePickAll: () => void;
  onStart: () => void;
  loading: boolean;
}) {
  const pageAll = pageSize > 0 && pagePicked === pageSize;
  return (
    <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] z-30 md:bottom-6">
      <div className="flex items-center gap-2.5 rounded-xl border border-border bg-surface/95 py-2 pl-2 pr-2 shadow-lg backdrop-blur sm:pl-3">
        <button
          type="button"
          role="checkbox"
          aria-checked={pageAll ? true : pagePicked > 0 ? "mixed" : false}
          onClick={onTogglePage}
          title="이 쪽 카드 모두 고르기"
          className="flex shrink-0 items-center gap-2 rounded-md p-1.5 text-caption font-medium text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
        >
          <span
            className={cn(
              "flex size-[18px] items-center justify-center rounded-[5px] border transition-colors",
              pagePicked > 0 ? "border-accent bg-accent text-accent-foreground" : "border-border-strong bg-surface",
            )}
          >
            {pageAll ? <Check className="size-3" strokeWidth={3} /> : pagePicked > 0 && <Minus className="size-3" strokeWidth={3} />}
          </span>
          <span className="hidden sm:inline">이 쪽 {pageSize}개</span>
        </button>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-caption font-medium">
            {picked ? (
              <>
                <span className="tabular text-accent">{picked}</span>개 고름
              </>
            ) : (
              <span className="text-muted">외우기 시작할 단어 고르기</span>
            )}
          </p>
          <button
            type="button"
            onClick={onTogglePickAll}
            className="text-micro font-medium text-subtle underline-offset-2 hover:text-foreground hover:underline"
          >
            {picked === total ? "고름 풀기" : `전부 고르기 · ${total}`}
          </button>
        </div>
        <Button variant="accent" size="sm" className="shrink-0" disabled={!picked} loading={loading} onClick={onStart}>
          {!loading && <Play className="size-3.5" />}
          외우기 시작{picked ? ` · ${picked}` : ""}
        </Button>
      </div>
    </div>
  );
}

/**
 * 목록 위 거르기: 외운 정도별·틀린 단어 칩. 개수가 바로 보이고, 누른 칩을 다시 누르면(또는 ✕) 풀린다.
 * 0개인 상태는 숨긴다. 틀린 단어 칩은 0개여도 남겨 두어 어디에 모이는지 알 수 있게 한다.
 * 틀린 단어를 고르면 많이 틀린 순으로 보여 준다.
 */
function StatusChips({
  value,
  counts,
  onChange,
}: {
  value: StatusFilter | null;
  counts: Record<StatusFilter, number>;
  onChange: (v: StatusFilter | null) => void;
}) {
  const toggle = (v: StatusFilter) => onChange(value === v ? null : v);
  const shown = STATUS_ORDER.filter((s) => counts[s] > 0 || value === s);
  return (
    // 칩이 많지 않아 옆으로 숨기지 않고 줄을 바꿔 다 보이게 한다
    <div role="group" aria-label="외운 정도·틀린 단어로 거르기" className="flex flex-wrap items-center gap-1.5">
      {shown.map((s) => (
        <FilterChip
          key={s}
          on={value === s}
          onClick={() => toggle(s)}
          dot={STATUS_META[s].bar}
          label={STATUS_META[s].label}
          n={counts[s]}
        />
      ))}
      {/* 줄이 바뀌는 휴대폰에서는 구분선이 줄 끝에 남지 않게 뺀다 */}
      <span aria-hidden className="mx-1 hidden h-4 w-px shrink-0 bg-border-strong sm:block" />
      <FilterChip
        on={value === "wrong"}
        onClick={() => toggle("wrong")}
        dot={STATUS_META.wrong.bar}
        label={STATUS_META.wrong.label}
        n={counts.wrong}
        danger
      />
      {value === "wrong" && counts.wrong > 0 && (
        <span className="shrink-0 whitespace-nowrap pl-1 text-micro text-subtle">많이 틀린 순</span>
      )}
    </div>
  );
}

function FilterChip({
  on,
  onClick,
  dot,
  label,
  n,
  danger,
}: {
  on: boolean;
  onClick: () => void;
  dot: string;
  label: string;
  n: number;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      title={on ? "누르면 거르기를 풀어요" : undefined}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border pl-2.5 text-caption font-medium transition-colors",
        on ? "pr-2" : "pr-3",
        on
          ? danger
            ? "border-transparent bg-danger text-background"
            : "border-transparent bg-primary text-primary-foreground"
          : "border-border bg-surface text-muted hover:border-border-strong hover:text-foreground",
      )}
    >
      {/* 칩이 칠해져도 점이 묻히지 않게 둘레를 두른다 */}
      <span className="size-2 rounded-full ring-2 ring-surface" style={{ background: dot }} aria-hidden />
      {label}
      <span className={cn("tabular", on ? "opacity-70" : "text-subtle")}>{n}</span>
      {on && <X className="size-3.5 opacity-70" aria-hidden />}
    </button>
  );
}

/** 만드는 중이거나 실패한 요청 하나 */
function JobCard({
  job,
  onRetry,
  onDismiss,
}: {
  job: ZhVocabJob;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  if (job.status === "error") {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-danger/30 bg-danger-soft/50 px-4 py-3 animate-fade-in">
        <AlertCircle className="mt-0.5 size-4 shrink-0 text-danger" />
        <div className="min-w-0 flex-1">
          <p className="text-caption font-semibold">
            <span lang="zh-CN">“{job.text}”</span> 카드를 만들지 못했습니다
          </p>
          {job.error && <p className="mt-0.5 text-caption text-muted">{job.error}</p>}
        </div>
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RotateCw className="size-3.5" /> 다시 시도
        </Button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="닫기"
          className="rounded-md p-1.5 text-subtle hover:bg-surface-2 hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>
    );
  }
  return (
    <div className="surface-card flex items-center gap-3 px-4 py-3 animate-fade-in" aria-busy>
      <Spinner className="size-4 text-accent" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-body font-medium">
          <span lang="zh-CN">{job.text}</span>
        </p>
        <p className="text-micro text-subtle">병음 · 뜻 · 예문 만드는 중</p>
      </div>
      <div className="hidden w-28 space-y-1.5 sm:block" aria-hidden>
        <Skeleton className="h-2" />
        <Skeleton className="h-2 w-2/3" />
      </div>
    </div>
  );
}

/**
 * 뜻·해석이 한국어로 만들어지지 않은 카드가 있으면 한꺼번에 다시 만들 수 있게 알려 준다.
 * 동시에 3개씩 보내고, 끝나면 몇 개 고쳤는지 알려 준다.
 */
function NotKoreanBanner({ items }: { items: ZhVocabRow[] }) {
  const toast = useToast();
  const regen = useRegenerateZhVocab();
  const running = useRegeneratingIds();
  const [busy, setBusy] = React.useState(false);
  const broken = React.useMemo(
    () => items.filter((v) => !v.source_translation_id && nonKoreanFields(v).length > 0),
    [items],
  );
  if (!broken.length && !busy) return null;

  async function fixAll() {
    setBusy(true);
    const queue = broken.filter((v) => !running.has(v.id)).map((v) => v.id);
    let ok = 0;
    let failed = 0;
    const worker = async () => {
      for (let id = queue.shift(); id; id = queue.shift()) {
        try {
          await regen.mutateAsync(id);
          ok++;
        } catch {
          failed++;
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    setBusy(false);
    toast.push({
      tone: failed ? "error" : "success",
      title: failed ? `${ok}개 고쳤고 ${failed}개는 실패했어요` : `${ok}개 카드를 한국어로 다시 만들었어요`,
      description: failed ? "남은 카드는 카드의 다시 만들기 버튼으로 다시 시도해 주세요." : undefined,
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3">
      <AlertTriangle className="size-4 shrink-0 text-warning" />
      <p className="min-w-0 flex-1 text-caption text-foreground/90">
        {busy ? (
          <>한국어로 다시 만드는 중 · 남은 카드 {broken.length}개</>
        ) : (
          <>
            뜻이나 해석이 한국어로 만들어지지 않은 카드가 <b className="tabular">{broken.length}</b>개 있어요.
          </>
        )}
      </p>
      <Button size="sm" variant="secondary" onClick={fixAll} loading={busy}>
        <RefreshCw className="size-3.5" /> 모두 다시 만들기
      </Button>
    </div>
  );
}

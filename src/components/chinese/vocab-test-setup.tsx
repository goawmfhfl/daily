"use client";

import * as React from "react";
import { Check, PenLine } from "lucide-react";
import type { ZhVocabRow } from "@/lib/types";
import { ZH_VOCAB_KINDS, ZH_VOCAB_KIND_LABEL, type ZhVocabKind } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { useLocalFlag, useLocalPref, usePrefRaw, writePref } from "@/lib/local-pref";
import { STATUS_META, vocabStatus, wrongCount, type VocabStatus } from "@/lib/zh-review";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";

/**
 * 시험 볼 수 있는 묶음.
 * - 외우지 않음은 시험에 내지 않는다. 카드에서 '외우기 시작'으로 외우는 중에 옮겨야 들어온다.
 * - 외움·완전히 외움은 복습 날짜가 되면 '복습할 때'로 들어온다.
 * - 틀린 단어는 외우는 중과 섞이지 않게 따로 모아, 그것만 골라 다시 시험 볼 수 있다.
 */
export const TEST_GROUPS = ["learning", "due", "wrong"] as const;
export type TestGroup = (typeof TEST_GROUPS)[number];

const GROUP_HINT: Record<TestGroup, string> = {
  learning: "외우기 시작한 단어",
  due: "복습 날짜가 된 단어",
  wrong: "시험에서 틀린 단어. 맞히면 복습으로",
};

const SIZES = ["10", "20", "50", "all"] as const;
type Size = (typeof SIZES)[number];

const GROUPS_KEY = "daily:zh-test-groups";
const KINDS_KEY = "daily:zh-test-kinds";
const SIZE_KEY = "daily:zh-test-size";
export const TONE_KEY = "daily:zh-test-tone";

/** 쉼표로 저장한 여러 값 고르기 (없으면 모두) */
function useMultiPref<T extends string>(key: string, all: readonly T[]) {
  const raw = usePrefRaw(key);
  const value = React.useMemo(() => {
    if (raw === null) return new Set(all);
    return new Set(raw.split(",").filter((v): v is T => (all as readonly string[]).includes(v)));
  }, [raw, all]);
  const toggle = React.useCallback(
    (v: T) => {
      const next = new Set(value);
      if (next.has(v)) next.delete(v);
      else next.add(v);
      writePref(key, all.filter((x) => next.has(x)).join(","));
    },
    [value, key, all],
  );
  return [value, toggle] as const;
}

export function shuffle<T>(list: T[]) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * 고른 묶음에서 문제를 뽑는다. 수를 줄일 때는 복습할 때(오래된 순) → 틀린 단어(많이 틀린 순)
 * → 외우는 중(오래 안 본 순) 차례로 채우고, 뽑은 뒤에는 순서를 섞는다.
 */
function buildTest(pool: ZhVocabRow[], today: string, size: Size) {
  const by = (s: VocabStatus) => pool.filter((v) => vocabStatus(v, today) === s);
  const ordered = [
    ...by("due").sort((a, b) => (a.due_on ?? "").localeCompare(b.due_on ?? "")),
    ...by("wrong").sort(
      (a, b) => wrongCount(b) - wrongCount(a) || (a.last_wrong_at ?? "").localeCompare(b.last_wrong_at ?? ""),
    ),
    ...by("learning").sort((a, b) => (a.last_reviewed_at ?? "").localeCompare(b.last_reviewed_at ?? "")),
  ];
  const picked = size === "all" ? ordered : ordered.slice(0, Number(size));
  return shuffle(picked.map((v) => v.id));
}

/** 묶음 고르기 칸 하나 */
function PickTile({
  on,
  n,
  label,
  hint,
  dot,
  onClick,
}: {
  on: boolean;
  n: number;
  label: string;
  hint: string;
  dot: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      title={hint}
      className={cn(
        "flex min-w-0 flex-col items-start rounded-lg border px-3 py-2.5 text-left transition-colors sm:px-3.5 sm:py-3",
        on ? "border-accent/60 bg-accent-soft/50" : "border-border bg-surface hover:border-border-strong",
        !n && "opacity-60",
      )}
    >
      <span className="flex items-center gap-1.5 whitespace-nowrap text-micro font-semibold sm:text-caption">
        <span className="hidden size-2 rounded-full sm:block" style={{ background: dot }} aria-hidden />
        {label}
      </span>
      <span className="mt-1.5 flex w-full items-center justify-between gap-2">
        <span className="text-title font-semibold tabular leading-none">{n}</span>
        <span
          className={cn(
            "flex size-4 shrink-0 items-center justify-center rounded-[4px] border",
            on ? "border-accent bg-accent text-accent-foreground" : "border-border-strong",
          )}
          aria-hidden
        >
          {on && <Check className="size-3" strokeWidth={3} />}
        </span>
      </span>
      <span className="mt-1.5 hidden text-micro text-subtle sm:block">{hint}</span>
    </button>
  );
}

/**
 * 단어장 위: 단어 시험. 외우는 중 / 복습할 때 / 틀린 단어 중 고른 묶음으로
 * 뜻을 보고 중국어(병음 또는 한자)를 입력하는 시험을 본다.
 */
export function VocabTestSetup({
  items,
  today,
  onStart,
  onPickNew,
}: {
  items: ZhVocabRow[];
  today: string;
  onStart: (queue: string[], tones: boolean) => void;
  /** 외우지 않음 목록으로 가서 골라 외우기 시작 */
  onPickNew?: () => void;
}) {
  const [groups, toggleGroup] = useMultiPref<TestGroup>(GROUPS_KEY, TEST_GROUPS);
  const [kinds, toggleKind] = useMultiPref<ZhVocabKind>(KINDS_KEY, ZH_VOCAB_KINDS);
  const [size, setSize] = useLocalPref<Size>(SIZE_KEY, "20", SIZES);
  const [tones, toggleTones] = useLocalFlag(TONE_KEY, false);

  const { counts, rest, pool } = React.useMemo(() => {
    const c: Record<VocabStatus, number> = { new: 0, learning: 0, wrong: 0, due: 0, scheduled: 0, mastered: 0 };
    const p: ZhVocabRow[] = [];
    for (const v of items) {
      if (!kinds.has(v.kind)) continue;
      const s = vocabStatus(v, today);
      c[s] += 1;
      if ((groups as Set<string>).has(s)) p.push(v);
    }
    return { counts: c, rest: { fresh: c.new, scheduled: c.scheduled, mastered: c.mastered }, pool: p };
  }, [items, today, kinds, groups]);

  const total = size === "all" ? pool.length : Math.min(pool.length, Number(size));

  return (
    <Card>
      <CardBody className="space-y-4">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <PenLine className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-heading font-semibold">단어 시험</p>
            <p className="text-caption text-muted">
              한국어 뜻을 보고 중국어를 입력합니다. 병음으로 쳐도, 한자로 써도 됩니다.
            </p>
          </div>
        </div>

        {/* 묶음 고르기 */}
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="시험 볼 단어 묶음">
          {TEST_GROUPS.map((g) => (
            <PickTile
              key={g}
              on={groups.has(g)}
              n={counts[g]}
              label={STATUS_META[g].label}
              hint={GROUP_HINT[g]}
              dot={STATUS_META[g].bar}
              onClick={() => toggleGroup(g)}
            />
          ))}
        </div>

        {/* 범위·문제 수·성조 */}
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="종류">
            {ZH_VOCAB_KINDS.map((k) => {
              const on = kinds.has(k);
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => toggleKind(k)}
                  aria-pressed={on}
                  className={cn(
                    "inline-flex h-8 items-center gap-1 rounded-full border px-3 text-caption font-medium transition-colors",
                    on
                      ? "border-transparent bg-primary text-primary-foreground"
                      : "border-border bg-surface text-muted hover:text-foreground",
                  )}
                >
                  {on && <Check className="size-3" strokeWidth={3} />}
                  {ZH_VOCAB_KIND_LABEL[k]}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-3 sm:ml-auto">
            <Segmented<Size>
              size="sm"
              value={size}
              onChange={setSize}
              options={SIZES.map((s) => ({ value: s, label: s === "all" ? "모두" : `${s}문제` }))}
            />
            <label className="inline-flex cursor-pointer select-none items-center gap-2 text-caption font-medium text-muted">
              <input type="checkbox" checked={tones} onChange={toggleTones} className="size-4 accent-[var(--accent)]" />
              성조까지 채점
            </label>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center">
          <p className="min-w-0 flex-1 text-caption text-subtle">
            {pool.length ? (
              <>
                고른 단어 <b className="tabular text-foreground">{pool.length}</b>개 중{" "}
                <b className="tabular text-foreground">{total}</b>문제를 섞어서 냅니다.
                {size !== "all" && pool.length > total && " 복습할 때가 된 단어부터 뽑아요."}
              </>
            ) : groups.size === 0 || kinds.size === 0 ? (
              "시험 볼 묶음과 종류를 골라 주세요."
            ) : groups.size === 1 && groups.has("wrong") ? (
              "틀린 단어가 없어요. 시험에서 틀린 단어가 여기 모여요."
            ) : (
              "고른 묶음에 시험 볼 단어가 없어요."
            )}
            <span className="mt-0.5 block text-micro">틀린 단어는 외우는 중과 따로 모여요. 카드의 ‘다시 외우기’를 누르면 외우는 중으로 옮겨져요.</span>
            {rest.fresh > 0 && (
              <span className="mt-0.5 block text-micro">
                외우지 않음 {rest.fresh}개는 ‘외우기 시작’을 누르면 외우는 중으로 들어와요.
                {onPickNew && (
                  <button
                    type="button"
                    onClick={onPickNew}
                    className="ml-1.5 font-semibold text-accent underline-offset-2 hover:underline"
                  >
                    골라서 시작하기 →
                  </button>
                )}
              </span>
            )}
            {(rest.scheduled > 0 || rest.mastered > 0) && (
              <span className="mt-0.5 block text-micro">
                외움 {rest.scheduled} · 완전히 외움 {rest.mastered}은 복습 날짜가 되면 ‘복습할 때’로 들어옵니다.
              </span>
            )}
          </p>
          <Button
            variant="accent"
            disabled={!total}
            onClick={() => onStart(buildTest(pool, today, size), tones)}
            className="w-full sm:w-auto"
          >
            시험 시작{total ? ` · ${total}문제` : ""}
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

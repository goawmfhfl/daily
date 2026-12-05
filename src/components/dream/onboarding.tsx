"use client";

import * as React from "react";
import { Plus, Sparkles, X } from "lucide-react";
import { useCreateBoard } from "@/lib/query/dream";
import { CATEGORY_EMOJIS, CATEGORY_PRESETS, DREAM_COLORS, catColor, defaultColor, type DreamColor } from "@/lib/dream";
import { cn } from "@/lib/utils";
import type { HabitRow } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { EmojiPicker } from "@/components/ui/emoji-picker";
import { useToast } from "@/components/ui/toast";

interface Picked {
  name: string;
  emoji: string | null;
  /** null 이면 자리마다 다른 기본색 */
  color: DreamColor | null;
}

/**
 * 처음 만들기: 꿈 한 문장 → 카테고리 고르기 (8개를 다 안 채워도 됨) → 이미 있는 지속활동 넣기.
 * 실천 칸은 판을 만든 뒤 카테고리마다 1~3개만 먼저 만들게 안내한다.
 */
export function DreamOnboarding({ habits }: { habits: HabitRow[] }) {
  const toast = useToast();
  const create = useCreateBoard();
  const [step, setStep] = React.useState(0);
  const [dream, setDream] = React.useState("");
  const [picked, setPicked] = React.useState<Picked[]>([]);
  const [custom, setCustom] = React.useState("");
  const [habitCat, setHabitCat] = React.useState<Record<string, string>>({});
  const active = habits.filter((h) => h.active);
  const lastStep = active.length > 0 ? 2 : 1;

  function toggle(p: { name: string; emoji: string | null }) {
    setPicked((list) =>
      list.some((x) => x.name === p.name) ? list.filter((x) => x.name !== p.name) : list.length >= 8 ? list : [...list, { ...p, color: null }],
    );
  }
  function addCustom() {
    const name = custom.trim().slice(0, 20);
    if (!name || picked.some((p) => p.name === name) || picked.length >= 8) return;
    setPicked((l) => [...l, { name, emoji: null, color: null }]);
    setCustom("");
  }

  function finish() {
    const categories = picked.map((p, i) => ({
      position: i,
      name: p.name,
      emoji: p.emoji,
      color: p.color ?? defaultColor(i),
    }));
    const links = Object.entries(habitCat)
      .filter(([, v]) => v !== "")
      .map(([habit_id, pos]) => ({ habit_id, position: Number(pos) }));
    create.mutate(
      { dream: dream.trim(), categories, habits: links },
      {
        onError: (e) =>
          toast.push({
            tone: "error",
            title: "판을 만들지 못했습니다",
            description: e.message,
          }),
      },
    );
  }

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-6 flex items-center gap-2 text-caption text-subtle">
        {[0, 1, 2].slice(0, lastStep + 1).map((i) => (
          <span key={i} className={cn("h-1 flex-1 rounded-full", i <= step ? "bg-accent" : "bg-surface-3")} />
        ))}
      </div>

      {step === 0 && (
        <section className="space-y-5 animate-fade-up">
          <div>
            <p className="mb-1 flex items-center gap-1.5 text-caption font-medium text-accent">
              <Sparkles className="size-3.5" /> 만다라트 만들기
            </p>
            <h1 className="text-title font-semibold sm:text-display">가운데에 꿈을 한 문장으로</h1>
            <p className="mt-1.5 text-body text-muted">내가 되고 싶은 모습이에요. 완벽하지 않아도 돼요. 언제든 고칠 수 있어요.</p>
          </div>
          <Textarea
            value={dream}
            onChange={(e) => setDream(e.target.value)}
            rows={3}
            maxLength={200}
            autoResize
            autoFocus
            className="min-h-24 text-heading"
            placeholder="예: 몸과 마음이 단단하고, 하고 싶은 일을 고를 수 있는 사람"
          />
          <div className="flex justify-end">
            <Button onClick={() => setStep(1)} disabled={!dream.trim()}>
              다음
            </Button>
          </div>
        </section>
      )}

      {step === 1 && (
        <section className="space-y-5 animate-fade-up">
          <div>
            <h1 className="text-title font-semibold sm:text-display">어떤 영역에서 자랄까요?</h1>
            <p className="mt-1.5 text-body text-muted">
              꿈을 둘러싼 카테고리를 골라요. 최대 8개, 다 채우지 않아도 돼요. 이름은 나중에 바꿀 수 있어요.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {CATEGORY_PRESETS.map((p) => {
              const on = picked.some((x) => x.name === p.name);
              return (
                <button
                  key={p.name}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(p)}
                  disabled={!on && picked.length >= 8}
                  className={cn(
                    "inline-flex h-10 items-center gap-1.5 rounded-full border px-4 text-body transition-colors disabled:opacity-40",
                    on
                      ? "border-transparent bg-accent text-accent-foreground"
                      : "border-border bg-surface text-muted hover:text-foreground",
                  )}
                >
                  {p.emoji} {p.name}
                </button>
              );
            })}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addCustom();
            }}
            className="flex gap-2"
          >
            <Input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="직접 쓰기 (예: 신앙, 반려동물)" maxLength={20} />
            <Button type="submit" variant="secondary" disabled={!custom.trim() || picked.length >= 8}>
              <Plus className="size-4" /> 더하기
            </Button>
          </form>
          {picked.length > 0 && (
            <p className="-mb-2 text-micro text-subtle">동그라미를 누르면 색이, 이모지를 누르면 이모지가 바뀌어요. 나중에 카테고리를 열어 바꿀 수도 있어요.</p>
          )}
          {picked.length > 0 && (
            <ol className="space-y-1.5">
              {picked.map((p, i) => (
                <li key={p.name} className="flex items-center gap-2 rounded-lg border border-border bg-surface px-2 py-1.5">
                  <span className="w-5 text-center text-micro text-subtle">{i + 1}</span>
                  <button
                    type="button"
                    title="색 바꾸기 (누를 때마다 다음 색)"
                    aria-label={`${p.name} 색 바꾸기`}
                    onClick={() =>
                      setPicked((l) =>
                        l.map((x, j) => {
                          if (x.name !== p.name) return x;
                          const cur = x.color ?? defaultColor(j);
                          return { ...x, color: DREAM_COLORS[(DREAM_COLORS.indexOf(cur) + 1) % DREAM_COLORS.length] };
                        }),
                      )
                    }
                    className="size-6 shrink-0 rounded-full ring-2 ring-surface transition-transform hover:scale-110"
                    style={{ background: catColor({ color: p.color, position: i }) }}
                  />
                  <EmojiPicker
                    size="sm"
                    value={p.emoji}
                    options={CATEGORY_EMOJIS}
                    onChange={(emoji) => setPicked((l) => l.map((x) => (x.name === p.name ? { ...x, emoji } : x)))}
                  />
                  <span className="flex-1 text-body">{p.name}</span>
                  <button
                    type="button"
                    onClick={() => setPicked((l) => l.filter((x) => x.name !== p.name))}
                    className="rounded p-1 text-subtle hover:bg-surface-2 hover:text-foreground"
                    aria-label={`${p.name} 빼기`}
                  >
                    <X className="size-4" />
                  </button>
                </li>
              ))}
            </ol>
          )}
          <div className="flex justify-between">
            <Button variant="ghost" onClick={() => setStep(0)}>
              이전
            </Button>
            {lastStep === 1 ? (
              <Button onClick={finish} loading={create.isPending} disabled={!picked.length}>
                만다라트 만들기
              </Button>
            ) : (
              <Button onClick={() => setStep(2)} disabled={!picked.length}>
                다음
              </Button>
            )}
          </div>
        </section>
      )}

      {step === 2 && (
        <section className="space-y-5 animate-fade-up">
          <div>
            <h1 className="text-title font-semibold sm:text-display">이어 오던 활동을 넣을까요?</h1>
            <p className="mt-1.5 text-body text-muted">
              지속활동을 카테고리에 넣으면 반복 칸이 돼요. 체크는 지금처럼 쓰기 화면에서 하고, 만다라트에도 함께 보여요.
            </p>
          </div>
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
            {active.map((h) => (
              <li key={h.id} className="flex items-center gap-3 px-3 py-2">
                <span className="w-6 text-center">{h.emoji ?? "·"}</span>
                <span className="min-w-0 flex-1 truncate text-body">{h.name}</span>
                <Select
                  value={habitCat[h.id] ?? ""}
                  onChange={(e) => setHabitCat((m) => ({ ...m, [h.id]: e.target.value }))}
                  className="h-9 w-40 shrink-0 text-caption"
                  aria-label={`${h.name} 카테고리`}
                >
                  <option value="">넣지 않음</option>
                  {picked.map((p, i) => (
                    <option key={p.name} value={i}>
                      {p.emoji ? `${p.emoji} ` : ""}
                      {p.name}
                    </option>
                  ))}
                </Select>
              </li>
            ))}
          </ul>
          <div className="flex justify-between">
            <Button variant="ghost" onClick={() => setStep(1)}>
              이전
            </Button>
            <Button onClick={finish} loading={create.isPending}>
              만다라트 만들기
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}

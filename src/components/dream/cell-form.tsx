"use client";

import * as React from "react";
import { useSaveCell, type CellInput, type HabitLinkInput } from "@/lib/query/dream";
import { useUpdateHabit } from "@/lib/query/hooks";
import { CELL_KIND_HINT, CELL_KIND_LABEL } from "@/lib/dream";
import { ALL_WEEKDAYS } from "@/lib/constants";
import { isCountHabit, scheduleLabel } from "@/lib/habit-goal";
import type { DreamCellKind, DreamCellRow, DreamMeasure, HabitRow } from "@/lib/types";
import { Plus, Repeat } from "lucide-react";
import { cn } from "@/lib/utils";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Button } from "@/components/ui/button";
import { HabitSchedulePicker, type HabitScheduleValue } from "@/components/ui/habit-schedule-picker";
import { EmojiPicker } from "@/components/ui/emoji-picker";
import { useToast } from "@/components/ui/toast";

const KINDS: DreamCellKind[] = ["note", "habit", "task", "number"];

/** 빈 문자열은 null, 숫자가 아니면 undefined */
function parseNum(s: string): number | null | undefined {
  const t = s.replace(/,/g, "").trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * 실천 칸 만들기·고치기. 반복이면 지속활동을 새로 만들거나 이미 있는 것을 고른다.
 * 이미 이어진 지속활동의 요일·횟수는 여기서 바로 고친다 (지속활동 설정과 같은 값).
 */
export function CellForm({
  cell,
  slot,
  habits,
  takenHabitIds,
  onDone,
  onCancel,
}: {
  /** 고칠 칸 (없으면 새로) */
  cell?: DreamCellRow;
  /** 새 칸의 카테고리·자리 */
  slot?: { category_id: string; position: number };
  habits: HabitRow[];
  /** 다른 칸에 이미 이어진 지속활동 */
  takenHabitIds: Set<string>;
  onDone: (cell: DreamCellRow) => void;
  onCancel: () => void;
}) {
  const toast = useToast();
  const save = useSaveCell();
  const updateHabit = useUpdateHabit();
  const linkedHabit = cell?.habit_id ? habits.find((h) => h.id === cell.habit_id) : undefined;

  const [title, setTitle] = React.useState(cell?.title ?? "");
  const [kind, setKind] = React.useState<DreamCellKind>(cell?.kind ?? "habit");
  const [note, setNote] = React.useState(cell?.note ?? "");
  const [dueOn, setDueOn] = React.useState(cell?.due_on ?? "");
  const [unit, setUnit] = React.useState(cell?.unit ?? "");
  const [startValue, setStartValue] = React.useState(cell?.start_value?.toString() ?? "");
  const [targetValue, setTargetValue] = React.useState(cell?.target_value?.toString() ?? "");
  const [measure, setMeasure] = React.useState<DreamMeasure>(cell?.measure ?? "latest");
  // 이을 수 있는 지속활동: 다른 칸에 이어지지 않은 것. 지금 이어진 것 → 이름이 비슷한 것 → 하는 중 → 쉬는 중 순
  const free = React.useMemo(() => {
    const own = habits.filter((h) => !takenHabitIds.has(h.id) || h.id === cell?.habit_id);
    const rank = (h: HabitRow) => (h.id === cell?.habit_id ? 0 : 1);
    return own
      .map((h, i) => ({ h, i, sim: nameSimilarity(h.name, title) }))
      .sort((a, b) => rank(a.h) - rank(b.h) || Number(b.sim >= SIMILAR) - Number(a.sim >= SIMILAR) || Number(b.h.active) - Number(a.h.active) || a.i - b.i)
      .map(({ h, sim }) => ({ habit: h, similar: sim >= SIMILAR }));
  }, [habits, takenHabitIds, cell?.habit_id, title]);

  // 고른 지속활동: 직접 고르기 전에는 지금 이어진 것, 없으면 이름이 같은 것, 없으면 새로
  const [choice, setChoice] = React.useState<string | null>(null);
  const sameName = linkedHabit ? undefined : free.find((f) => sameHabitName(f.habit.name, title))?.habit;
  const picked = habits.find((h) => h.id === (choice ?? linkedHabit?.id ?? sameName?.id));
  const linking = choice !== NEW && !!picked;
  const auto = choice === null && !!sameName;

  // 요일·횟수·이모지는 고른 지속활동 것을 보여 주고, 고치면 그 지속활동에 대해서만 기억한다
  const selectedKey = linking ? picked.id : NEW;
  const [draft, setDraft] = React.useState<{ key: string; schedule: HabitScheduleValue; emoji: string | null } | null>(null);
  const shown = draft?.key === selectedKey ? draft : { schedule: scheduleOf(linking ? picked : undefined), emoji: linking ? picked.emoji : null };
  const { schedule, emoji } = shown;
  const setSchedule = (v: HabitScheduleValue) => setDraft({ key: selectedKey, schedule: v, emoji });
  const setEmoji = (v: string | null) => setDraft({ key: selectedKey, schedule, emoji: v });

  function pickHabit(id: string) {
    setChoice(id);
    const h = habits.find((x) => x.id === id);
    // 새 칸이고 이름을 아직 안 적었으면 지속활동 이름을 그대로
    if (h && !title.trim()) setTitle(h.name);
  }

  const busy = save.isPending || updateHabit.isPending;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const name = title.trim();
    if (!name) return;
    const body: CellInput = { title: name, kind, note: note.trim() || null };
    if (kind === "task" || kind === "number") body.due_on = dueOn || null;
    if (kind === "number") {
      const target = parseNum(targetValue);
      const start = parseNum(startValue);
      if (target === null || target === undefined) {
        toast.push({ tone: "error", title: "목표값을 숫자로 입력하세요" });
        return;
      }
      if (start === undefined) {
        toast.push({ tone: "error", title: "시작값은 숫자로 입력하세요" });
        return;
      }
      Object.assign(body, { unit: unit.trim() || null, start_value: start, target_value: target, measure });
    }
    let habit: HabitLinkInput | undefined;
    if (kind === "habit") {
      if (linking) {
        if (picked.id !== cell?.habit_id || cell?.kind !== "habit") habit = { mode: "link", habit_id: picked.id };
      } else {
        habit = { mode: "new", ...schedule, emoji };
      }
    }
    try {
      // 이은 지속활동의 요일·횟수·이모지를 바꿨으면 지속활동도 고친다
      if (kind === "habit" && linking) {
        const changed =
          scheduleLabel(picked) !== scheduleLabel(schedule) ||
          picked.weekdays.join() !== [...schedule.weekdays].sort().join() ||
          (picked.emoji ?? null) !== (emoji ?? null);
        if (changed) await updateHabit.mutateAsync({ id: picked.id, ...schedule, emoji });
      }
      const res = cell
        ? await save.mutateAsync({ id: cell.id, ...body, ...(habit ? { habit } : {}) })
        : await save.mutateAsync({ ...slot!, ...body, ...(habit ? { habit } : {}) });
      onDone(res.cell);
    } catch (err) {
      toast.push({ tone: "error", title: "칸을 저장하지 못했습니다", description: err instanceof Error ? err.message : undefined });
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="이름">
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="예: 주 3회 근력 운동"
          maxLength={40}
          autoFocus={!cell}
        />
      </Field>

      <div className="space-y-1.5">
        <p className="text-caption font-medium text-muted">어떻게 셀까</p>
        <Segmented
          fullWidth
          value={kind}
          onChange={setKind}
          options={KINDS.map((k) => ({ value: k, label: CELL_KIND_LABEL[k] }))}
        />
        <p className="text-caption text-subtle">{CELL_KIND_HINT[kind]}</p>
      </div>

      {kind === "habit" && (
        <div className="space-y-3 rounded-lg border border-border p-3">
          {free.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-caption font-medium text-muted">어느 지속활동으로 셀까</p>
              <div role="radiogroup" aria-label="이을 지속활동" className="-mx-1 max-h-96 space-y-0.5 overflow-y-auto px-1">
                {free.map(({ habit: h, similar }) => (
                  <HabitChoice
                    key={h.id}
                    on={linking && picked.id === h.id}
                    onClick={() => pickHabit(h.id)}
                    lead={h.emoji ?? <Repeat className="size-3.5 text-subtle" />}
                    name={h.name}
                    sub={[
                      scheduleLabel(h),
                      h.id === cell?.habit_id ? "지금 이어진 활동" : sameHabitName(h.name, title) ? "이름이 같아요" : similar ? "이름이 비슷해요" : null,
                      h.active ? null : "쉬는 중",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  />
                ))}
                <HabitChoice
                  on={!linking}
                  onClick={() => setChoice(NEW)}
                  lead={<Plus className="size-3.5 text-subtle" />}
                  name="새 지속활동 만들기"
                  sub="칸 이름으로 만들어요"
                />
              </div>
              {auto && <p className="text-caption text-accent">이름이 같은 지속활동이 있어 그대로 이어요. 지난 체크도 함께 셉니다.</p>}
            </div>
          )}
          <div className="flex items-start gap-2">
            <EmojiPicker value={emoji} onChange={setEmoji} size="sm" />
            <HabitSchedulePicker value={schedule} onChange={setSchedule} presets size="sm" className="min-w-0 flex-1" />
          </div>
          <p className="text-caption text-subtle">
            {linking
              ? "요일·횟수·이모지를 바꾸면 지속활동 설정도 함께 바뀌어요."
              : isCountHabit(schedule)
                ? "칸 이름으로 지속활동을 만들어요. 쓰기 화면에 날마다 나타나고, 정한 횟수를 채우면 그 기간은 끝이에요."
                : "칸 이름으로 지속활동을 만들어요. 쓰기 화면의 '오늘 이어간 활동'에 나타나요."}
          </p>
          {takenHabitIds.size > 0 && (
            <p className="text-micro text-subtle">다른 칸에 이어진 지속활동 {takenHabitIds.size}개는 목록에 없어요 · 지속활동 하나는 칸 하나에만 이어요.</p>
          )}
        </div>
      )}

      {kind === "number" && (
        <div className="space-y-3 rounded-lg border border-border p-3">
          <Segmented
            size="sm"
            value={measure}
            onChange={setMeasure}
            options={[
              { value: "latest", label: "현재값" },
              { value: "sum", label: "누적" },
            ]}
          />
          <p className="text-caption text-subtle">
            {measure === "latest"
              ? "마지막에 적은 값이 지금 상태예요 (체중, 점수, 잔고). 줄이는 목표도 돼요."
              : "적은 값을 더해요 (읽은 책, 저축, 달린 거리). 시작값은 이미 해 둔 만큼."}
          </p>
          <div className="grid grid-cols-3 gap-2">
            <Field label="시작값">
              <Input inputMode="decimal" value={startValue} onChange={(e) => setStartValue(e.target.value)} placeholder={measure === "sum" ? "0" : "80"} />
            </Field>
            <Field label="목표값">
              <Input inputMode="decimal" value={targetValue} onChange={(e) => setTargetValue(e.target.value)} placeholder={measure === "sum" ? "24" : "72"} />
            </Field>
            <Field label="단위">
              <Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder={measure === "sum" ? "권" : "kg"} maxLength={10} />
            </Field>
          </div>
        </div>
      )}

      {(kind === "task" || kind === "number") && (
        <Field label="기한 (선택)">
          <Input type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} />
        </Field>
      )}

      <Field label="왜 하는지 (선택)">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} autoResize className="min-h-16" />
      </Field>

      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" onClick={onCancel}>
          취소
        </Button>
        <Button type="submit" loading={busy} disabled={!title.trim()}>
          저장
        </Button>
      </div>
    </form>
  );
}

const NEW = "new";
/** 이름이 이만큼 비슷하면 위로 올리고 "이름이 비슷해요" */
const SIMILAR = 0.5;

const squash = (s: string) => s.replace(/\s+/g, "").toLowerCase();
function sameHabitName(a: string, b: string) {
  return !!squash(b) && squash(a) === squash(b);
}
/** 두 이름이 얼마나 비슷한지 (0~1, 띄어쓰기 무시한 두 글자씩 겹침) */
function nameSimilarity(a: string, b: string) {
  const pairs = (s: string) => {
    const t = squash(s);
    return Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2));
  };
  const x = pairs(a);
  const y = pairs(b);
  if (!x.length || !y.length) return 0;
  const left = [...y];
  let hit = 0;
  for (const p of x) {
    const i = left.indexOf(p);
    if (i >= 0) {
      hit++;
      left.splice(i, 1);
    }
  }
  return (2 * hit) / (x.length + y.length);
}

function HabitChoice({ on, onClick, lead, name, sub }: { on: boolean; onClick: () => void; lead: React.ReactNode; name: string; sub: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-md border px-2.5 py-2 text-left transition-colors",
        on ? "border-accent bg-accent/[0.06]" : "border-transparent hover:bg-surface-2",
      )}
    >
      <span className={cn("flex size-4 shrink-0 items-center justify-center rounded-full border-2", on ? "border-accent" : "border-border-strong")}>
        {on && <span className="size-1.5 rounded-full bg-accent" />}
      </span>
      <span className="flex w-5 shrink-0 justify-center" aria-hidden>
        {lead}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-caption font-medium text-foreground">{name}</span>
        <span className="block truncate text-micro text-subtle">{sub}</span>
      </span>
    </button>
  );
}

/** 지속활동의 요일·횟수. 없으면 매일 */
function scheduleOf(h: HabitRow | undefined): HabitScheduleValue {
  return h
    ? { weekdays: h.weekdays?.length ? h.weekdays : ALL_WEEKDAYS, period: h.period, target: h.target }
    : { weekdays: ALL_WEEKDAYS, period: null, target: null };
}

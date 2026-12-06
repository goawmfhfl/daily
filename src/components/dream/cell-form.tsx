"use client";

import * as React from "react";
import { useSaveCell, type CellInput, type HabitLinkInput } from "@/lib/query/dream";
import { useUpdateHabit } from "@/lib/query/hooks";
import { CELL_KIND_HINT, CELL_KIND_LABEL } from "@/lib/dream";
import { ALL_WEEKDAYS } from "@/lib/constants";
import { isCountHabit, scheduleLabel } from "@/lib/habit-goal";
import type { DreamCellKind, DreamCellRow, DreamMeasure, HabitRow } from "@/lib/types";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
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
  const free = habits.filter((h) => !takenHabitIds.has(h.id) || h.id === cell?.habit_id);
  const [habitMode, setHabitMode] = React.useState<"new" | "link">(linkedHabit ? "link" : "new");
  const [habitId, setHabitId] = React.useState(linkedHabit?.id ?? free[0]?.id ?? "");
  const [schedule, setSchedule] = React.useState<HabitScheduleValue>(scheduleOf(linkedHabit));
  const [emoji, setEmoji] = React.useState<string | null>(linkedHabit?.emoji ?? null);

  const picked = habits.find((h) => h.id === habitId);
  // 다른 지속활동을 고르면 그 요일·횟수·이모지를 보여 준다
  function pickHabit(id: string) {
    setHabitId(id);
    const h = habits.find((x) => x.id === id);
    if (h) {
      setSchedule(scheduleOf(h));
      setEmoji(h.emoji);
    }
  }
  function switchMode(m: "new" | "link") {
    setHabitMode(m);
    if (m === "link") pickHabit(habitId);
    else if (linkedHabit) {
      setSchedule(scheduleOf(undefined));
      setEmoji(null);
    }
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
      if (habitMode === "link") {
        if (!habitId) {
          toast.push({ tone: "error", title: "이을 지속활동을 고르세요" });
          return;
        }
        if (habitId !== cell?.habit_id || cell?.kind !== "habit") habit = { mode: "link", habit_id: habitId };
      } else {
        habit = { mode: "new", ...schedule, emoji };
      }
    }
    try {
      // 이미 이어진 지속활동의 요일·횟수·이모지를 바꿨으면 지속활동도 고친다
      const target = habitMode === "link" ? picked : undefined;
      if (kind === "habit" && target) {
        const changed =
          scheduleLabel(target) !== scheduleLabel(schedule) ||
          target.weekdays.join() !== [...schedule.weekdays].sort().join() ||
          (target.emoji ?? null) !== (emoji ?? null);
        if (changed) await updateHabit.mutateAsync({ id: target.id, ...schedule, emoji });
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
            <Segmented
              size="sm"
              value={habitMode}
              onChange={switchMode}
              options={[
                { value: "new", label: "새 지속활동으로" },
                { value: "link", label: "이미 있는 지속활동" },
              ]}
            />
          )}
          {habitMode === "link" && free.length > 0 && (
            <Select value={habitId} onChange={(e) => pickHabit(e.target.value)} aria-label="이을 지속활동">
              {free.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.emoji ? `${h.emoji} ` : ""}
                  {h.name} · {scheduleLabel(h)}
                  {h.active ? "" : " (쉬는 중)"}
                </option>
              ))}
            </Select>
          )}
          <div className="flex items-start gap-2">
            <EmojiPicker value={emoji} onChange={setEmoji} size="sm" />
            <HabitSchedulePicker value={schedule} onChange={setSchedule} presets size="sm" className="min-w-0 flex-1" />
          </div>
          <p className="text-caption text-subtle">
            {habitMode === "link"
              ? "요일·횟수·이모지를 바꾸면 지속활동 설정도 함께 바뀌어요."
              : isCountHabit(schedule)
                ? "칸 이름으로 지속활동을 만들어요. 쓰기 화면에 날마다 나타나고, 정한 횟수를 채우면 그 기간은 끝이에요."
                : "칸 이름으로 지속활동을 만들어요. 쓰기 화면의 '오늘 이어간 활동'에 나타나요."}
          </p>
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

/** 지속활동의 요일·횟수. 없으면 매일 */
function scheduleOf(h: HabitRow | undefined): HabitScheduleValue {
  return h
    ? { weekdays: h.weekdays?.length ? h.weekdays : ALL_WEEKDAYS, period: h.period, target: h.target }
    : { weekdays: ALL_WEEKDAYS, period: null, target: null };
}

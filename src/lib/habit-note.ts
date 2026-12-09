import type { HabitCheckRow } from "@/lib/types";

/*
 * 활동 메모: 지속활동을 체크하고 남기는 한 줄. 체크(활동 × 날짜) 하나에 메모 하나.
 * 체크를 풀어도 메모는 지우지 않고 숨긴다 (다시 체크하면 돌아온다). 모아 보기는 체크한 날 메모만.
 * "못 했어요"로 체크한 날도 메모(왜 못 했는지)를 남기고 모아 본다.
 */

/** 한 메모의 최대 글자 수 (DB habit_checks_note_valid 와 같게) */
export const NOTE_MAX = 300;
/** 글자 수를 보여 주기 시작하는 때 */
export const NOTE_COUNT_FROM = 240;

/** 메모 돌아보기 범위: 전체 또는 활동 하나 */
export type NoteScope = "all" | (string & {});

/** 이보다 메모가 적으면 돌아보기를 쓰지 않는다 */
export function noteInsightMin(scope: NoteScope) {
  return scope === "all" ? 5 : 3;
}
/** 돌아보기에 읽는 최근 메모 수 */
export const NOTE_INSIGHT_LIMIT = 120;

/** 모아 볼 메모인지 (했어요 · 못 했어요로 체크한 날 + 메모 있음) */
export function isVisibleNote<T extends Pick<HabitCheckRow, "done" | "missed" | "note">>(c: T): c is T & { note: string } {
  return (c.done || !!c.missed) && !!c.note;
}

/** 돌아보기를 쓴 뒤로 메모가 바뀌었는지 보는 지문 (개수 · 마지막으로 고친 때) */
export function noteSig(notes: Pick<HabitCheckRow, "noted_at">[]) {
  const last = notes.reduce((m, n) => (n.noted_at && n.noted_at > m ? n.noted_at : m), "");
  return `${notes.length}|${last}`;
}

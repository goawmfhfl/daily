/*
 * 오늘 할 일 (docs/todo.md).
 * 할 일 하나는 한 행이고, 날짜를 옮길 때마다 moves 에 이력을 남긴다.
 * 화면(먼저 바꾸기)과 서버(저장)가 같은 applyTodoAction 을 쓴다.
 */

export const TODO_TITLE_MAX = 200;
/** 한 번에 추가하거나 바꿀 수 있는 수 */
export const TODO_BATCH_MAX = 50;

export const TODO_CATEGORIES = ["일", "공부", "건강", "집안일", "관계", "돈·행정", "취미", "기타"] as const;
export type TodoCategory = (typeof TODO_CATEGORIES)[number];

/** 미룬 이유 (골라도 되고 안 골라도 된다) */
export const TODO_REASONS = ["시간 부족", "에너지 부족", "급한 일 생김", "막막함", "기다리는 중", "일정 조정"] as const;
export type TodoReason = (typeof TODO_REASONS)[number];

export interface TodoMove {
  /** 하려던 날 → 옮긴 날 */
  from: string;
  to: string;
  /** 옮긴 날짜 (기기 기준 오늘) */
  on: string;
  reason: TodoReason | null;
}

export interface TodoRow {
  id: string;
  user_id: string;
  title: string;
  status: "open" | "done" | "dropped";
  origin_date: string;
  due_date: string;
  done_date: string | null;
  done_at: string | null;
  category: TodoCategory | null;
  important: boolean;
  sort_order: number;
  moves: TodoMove[];
  created_at: string;
  updated_at: string;
}

export interface NewTodo {
  /** 화면에서 만든 id: 저장이 끝나기 전에 체크하거나 미뤄도 같은 할 일을 가리킨다 */
  id: string;
  title: string;
  due_date: string;
  sort_order: number;
}

export type TodoAction =
  | { type: "done"; on: string }
  | { type: "reopen" }
  /** 안 하기로 함 */
  | { type: "drop" }
  | { type: "move"; to: string; on: string }
  /** 방금 옮긴 것 되돌리기 */
  | { type: "unmove" }
  /** 마지막으로 미룬 이유 */
  | { type: "reason"; reason: TodoReason | null }
  | {
      type: "edit";
      title?: string;
      important?: boolean;
      category?: TodoCategory | null;
      sort_order?: number;
    };

/** 바뀌는 칸만 돌려준다 */
export function applyTodoAction(t: TodoRow, a: TodoAction, now = new Date().toISOString()): Partial<TodoRow> {
  switch (a.type) {
    case "done":
      return { status: "done", done_date: a.on, done_at: now };
    case "reopen":
      return { status: "open", done_date: null, done_at: null };
    case "drop":
      return { status: "dropped", done_date: null, done_at: null };
    case "move": {
      if (a.to === t.due_date) return {};
      const last = t.moves[t.moves.length - 1];
      // 같은 날 다시 고른 날짜는 한 번 옮긴 것으로 친다 (내일로 → 모레로, 내일로 → 다시 오늘로)
      if (last && last.on === a.on && last.to > a.on) {
        const rest = t.moves.slice(0, -1);
        return { due_date: a.to, moves: a.to === last.from ? rest : [...rest, { ...last, to: a.to }] };
      }
      return { due_date: a.to, moves: [...t.moves, { from: t.due_date, to: a.to, on: a.on, reason: null }] };
    }
    case "unmove": {
      const last = t.moves[t.moves.length - 1];
      return last ? { due_date: last.from, moves: t.moves.slice(0, -1) } : {};
    }
    case "reason": {
      const last = t.moves[t.moves.length - 1];
      return last ? { moves: [...t.moves.slice(0, -1), { ...last, reason: a.reason }] } : {};
    }
    case "edit": {
      const { title, important, category, sort_order } = a;
      return {
        ...(title !== undefined ? { title } : {}),
        ...(important !== undefined ? { important } : {}),
        ...(category !== undefined ? { category } : {}),
        ...(sort_order !== undefined ? { sort_order } : {}),
      };
    }
  }
}

/** 미룬 것: 하려던 날이 되었거나 지났는데 뒤로 옮긴 것. 그날이 오기 전에 일정을 바꾼 것은 세지 않는다 */
export function isPostpone(m: TodoMove) {
  return m.on >= m.from && m.to > m.from;
}

export function postponeCount(t: Pick<TodoRow, "moves">) {
  return t.moves.filter(isPostpone).length;
}

export function sortTodos(list: TodoRow[]) {
  return [...list].sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
}

/** 여러 줄을 붙여 넣으면 한 줄이 할 일 하나 (앞의 "- ", "1. ", "[ ]" 는 뗀다) */
export function splitTodoLines(text: string) {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•]\s+|\d+[.)]\s+)?(?:\[[ xX]?\]\s*)?/, "").trim().slice(0, TODO_TITLE_MAX))
    .filter(Boolean)
    .slice(0, TODO_BATCH_MAX);
}

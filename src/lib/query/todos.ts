"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { applyTodoAction, type NewTodo, type TodoAction, type TodoCategory, type TodoRow } from "@/lib/todo";
import type { TodoInsightResponse } from "@/lib/types";
import { qk } from "./keys";

/**
 * 오늘 할 일 쿼리·변경 (docs/todo.md). 목록 하나(qk.todos)를 쓰기 화면과 지속 활동이 나눠 쓴다.
 * 누르는 즉시 캐시를 바꾸고, 서버에는 누른 순서대로 하나씩 보낸다 (추가 → 체크가 뒤바뀌지 않게).
 */

const SERIAL = { id: "todos" };

export const fetchTodos = () => api<{ todos: TodoRow[] }>("/api/todos").then((r) => r.todos);

export function useTodos() {
  return useQuery({ queryKey: qk.todos, queryFn: fetchTodos });
}

/** 먼저 바꾸고, 되돌릴 목록을 돌려준다 */
async function optimistic(qc: QueryClient, change: (list: TodoRow[]) => TodoRow[]) {
  await qc.cancelQueries({ queryKey: qk.todos });
  const prev = qc.getQueryData<TodoRow[]>(qk.todos);
  if (prev) qc.setQueryData<TodoRow[]>(qk.todos, change(prev));
  return { prev };
}

/** 실패하면 되돌리고 서버 것으로 다시 받는다 */
function rollback(qc: QueryClient, ctx: { prev?: TodoRow[] } | undefined) {
  if (ctx?.prev) qc.setQueryData(qk.todos, ctx.prev);
  void qc.invalidateQueries({ queryKey: qk.todos });
}

/** 돌아보기의 "그 뒤로 바뀌었어요"를 다음에 다시 확인하게 */
function touchInsight(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: qk.todoInsight, refetchType: "none" });
}

export function useAddTodos() {
  const qc = useQueryClient();
  return useMutation({
    scope: SERIAL,
    mutationFn: (items: NewTodo[]) => api("/api/todos", { method: "POST", body: { items } }),
    onMutate: (items) => {
      const now = new Date().toISOString();
      return optimistic(qc, (list) => [
        ...list,
        ...items.map((t): TodoRow => ({
          ...t,
          user_id: "",
          status: "open",
          origin_date: t.due_date,
          done_date: null,
          done_at: null,
          category: null,
          important: false,
          moves: [],
          created_at: now,
          updated_at: now,
        })),
      ]);
    },
    onError: (_e, _items, ctx) => rollback(qc, ctx),
    onSuccess: (_res, items) => {
      // 분야는 뒤에서 조용히 붙인다. 실패해도 할 일은 그대로 쓸 수 있다
      void api<{ categories: Record<string, TodoCategory> }>("/api/todos/classify", {
        method: "POST",
        body: { ids: items.map((t) => t.id) },
      })
        .then(({ categories }) =>
          qc.setQueryData<TodoRow[]>(qk.todos, (list) =>
            list?.map((t) => (!t.category && categories[t.id] ? { ...t, category: categories[t.id] } : t)),
          ),
        )
        .catch(() => {});
    },
  });
}

export function useTodoAction() {
  const qc = useQueryClient();
  return useMutation({
    scope: SERIAL,
    mutationFn: (body: { ids: string[]; action: TodoAction }) => api("/api/todos", { method: "PATCH", body }),
    onMutate: ({ ids, action }) => {
      const hit = new Set(ids);
      return optimistic(qc, (list) => list.map((t) => (hit.has(t.id) ? { ...t, ...applyTodoAction(t, action) } : t)));
    },
    onError: (_e, _body, ctx) => rollback(qc, ctx),
    onSuccess: () => touchInsight(qc),
  });
}

export function useReorderTodos() {
  const qc = useQueryClient();
  return useMutation({
    scope: SERIAL,
    mutationFn: (order: { id: string; sort_order: number }[]) => api("/api/todos", { method: "PUT", body: { order } }),
    onMutate: (order) => {
      const next = new Map(order.map((o) => [o.id, o.sort_order]));
      return optimistic(qc, (list) => list.map((t) => (next.has(t.id) ? { ...t, sort_order: next.get(t.id)! } : t)));
    },
    onError: (_e, _order, ctx) => rollback(qc, ctx),
  });
}

export function useDeleteTodo() {
  const qc = useQueryClient();
  return useMutation({
    scope: SERIAL,
    mutationFn: (id: string) => api("/api/todos", { method: "DELETE", body: { ids: [id] } }),
    onMutate: (id) => optimistic(qc, (list) => list.filter((t) => t.id !== id)),
    onError: (_e, _id, ctx) => rollback(qc, ctx),
    onSuccess: () => touchInsight(qc),
  });
}

/** 할 일 돌아보기: 저장된 것만 조회 */
export function useTodoInsight(today: string) {
  return useQuery({
    queryKey: qk.todoInsight,
    queryFn: () => api<TodoInsightResponse>(`/api/todos/insight?today=${today}`),
    refetchOnWindowFocus: false,
  });
}

export function useGenerateTodoInsight() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (today: string) => api<TodoInsightResponse>("/api/todos/insight", { method: "POST", body: { today } }),
    onSuccess: (res) => qc.setQueryData(qk.todoInsight, res),
  });
}

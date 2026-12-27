"use client";

import * as React from "react";
import { parseISO, subDays } from "date-fns";
import {
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { api, apiForm, ApiError } from "@/lib/api";
import type { ReportJob } from "@/lib/report-store";
import type { GuidelinesData } from "@/lib/guidelines";
import { entryTime, todayKey } from "@/lib/utils";
import type { PeriodKey, UserSettings } from "@/lib/constants";
import type {
  EntryRow,
  EntryTagRow,
  EntryWithTags,
  HabitCheckRow,
  HabitRow,
  HabitPeriod,
  ReportRow,
  TagSuggestion,
  BriefResponse,
  TodayResponse,
  KoPolish,
  DialoguePolish,
  ZhPhraseWithTranslations,
  ZhPair,
  HskAttemptRow,
  HskGraded,
  HskSection,
  HskSetRow,
  HskStudyRow,
  EntryFolderRow,
  HskSummary,
  HskEssayRow,
  HskWritingSummary,
  ZhTranslationRow,
  ZhVocabRow,
  ZhWritingRow,
  BookNoteRow,
  BookRow,
  BookStatus,
  EntryFactorsResponse,
  FactorEntityRow,
  BackfillResponse,
  EntrySummary,
  SummaryBackfillResponse,
  PeriodInsightResponse,
  PeriodKind,
  DreamData,
  HabitNoteInsightResponse,
  TalkExpression,
  TalkLevel,
  TalkSessionRow,
  TalkSessionSummary,
  ZhLookup,
} from "@/lib/types";
import { ZH_EXAMPLES_BATCH, type ZhLevel } from "@/lib/constants";
import { needsMoreClozes } from "@/lib/zh-answer";
import { applyReview, startFields, type ReviewAction } from "@/lib/zh-review";
import type { WeatherNow } from "@/lib/weather";
import type { ConfirmedTag } from "@/components/write/tag-confirm";
import { qk } from "./keys";
import { fetchTodos } from "./todos";
import { useToast } from "@/components/ui/toast";

/* ───────────────────────── 오늘 날짜 ───────────────────────── */

const noopSubscribe = () => () => {};

/** 기기 기준 오늘(yyyy-MM-dd). 정적 HTML 단계에서는 null */
export function useToday(): string | null {
  return React.useSyncExternalStore(noopSubscribe, () => todayKey(), () => null);
}

/** 체크 기록은 최근 30일을 한 번에 받아 대시보드·기록 화면이 함께 쓴다 */
export function checksWindow(today: string) {
  return { from: todayKey(subDays(parseISO(today), 29)), to: today };
}

/** 꿈 탭은 지속활동 체크를 1년치 받는다 (달성률 흐름·지난 달 돌아보기) */
export function yearWindow(today: string) {
  return { from: todayKey(subDays(parseISO(today), 364)), to: today };
}

/* ───────────────────────── 조회 함수 ───────────────────────── */

export interface Me {
  id: string;
  email: string | null;
  aiAvailable: boolean;
  models: { fast: string; report: string; embedding: string };
}

export const fetchers = {
  me: () => api<Me>("/api/me"),
  settings: () => api<{ settings: UserSettings }>("/api/settings").then((r) => r.settings),
  entries: () => api<{ entries: EntryWithTags[] }>("/api/entries").then((r) => r.entries),
  entry: (id: string) => api<{ entry: EntryWithTags }>(`/api/entries/${id}`).then((r) => r.entry),
  entryFolders: () => api<{ folders: EntryFolderRow[] }>("/api/entry-folders").then((r) => r.folders),
  habits: () => api<{ habits: HabitRow[] }>("/api/habits").then((r) => r.habits),
  habitChecks: (from: string, to: string) =>
    api<{ checks: HabitCheckRow[] }>(
      `/api/habit-checks?from=${from}&to=${to}`,
    ).then((r) => r.checks),
  habitNotes: () => api<{ notes: HabitCheckRow[] }>("/api/habit-notes").then((r) => r.notes),
  reports: () => api<{ reports: ReportRow[] }>("/api/reports").then((r) => r.reports),
  report: (id: string) => api<{ report: ReportRow }>(`/api/reports/${id}`).then((r) => r.report),
  guidelines: () => api<GuidelinesData>("/api/guidelines"),
  zhPhrases: () => api<{ phrases: ZhPhraseWithTranslations[] }>("/api/chinese").then((r) => r.phrases),
  zhWritings: () => api<{ writings: ZhWritingRow[] }>("/api/zh-writings").then((r) => r.writings),
  zhVocab: () => api<{ items: ZhVocabRow[] }>("/api/zh-vocab").then((r) => r.items),
  hsk: (level: number, section: HskSection = "reading") =>
    api<HskSummary>(`/api/hsk?level=${level}${section === "reading" ? "" : `&section=${section}`}`),
  hskWriting: (level: number) => api<HskWritingSummary>(`/api/hsk/writing?level=${level}`),
  hskSpeaking: (level: number) => api<HskWritingSummary>(`/api/hsk/speaking?level=${level}`),
  talk: () => api<{ sessions: TalkSessionSummary[] }>("/api/talk").then((r) => r.sessions),
  talkSession: (id: string) => api<{ session: TalkSessionRow }>(`/api/talk/${id}`).then((r) => r.session),
  books: () => api<{ books: BookRow[] }>("/api/books").then((r) => r.books),
  bookNotes: () => api<{ notes: BookNoteRow[] }>("/api/book-notes").then((r) => r.notes),
  weather: () => api<{ weather: WeatherNow }>("/api/weather").then((r) => r.weather),
  entryFactors: () => api<EntryFactorsResponse>("/api/entry-factors"),
  dream: () => api<DreamData>("/api/dream"),
  semantic: (q: string) =>
    api<{ results: { entry_id: string; similarity: number }[] }>("/api/search", {
      method: "POST",
      body: { q },
    }).then((r) => r.results),
};

/* ───────────────────────── 쿼리 훅 ───────────────────────── */

export function useMe() {
  return useQuery({ queryKey: qk.me, queryFn: fetchers.me, staleTime: Infinity });
}

export function useSettings() {
  return useQuery({ queryKey: qk.settings, queryFn: fetchers.settings });
}

export function useEntries() {
  return useQuery({ queryKey: qk.entries, queryFn: fetchers.entries });
}

/** 상세: 목록 캐시에 있으면 추가 요청 없이 바로 그린다 */
export function useEntry(id: string) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: qk.entry(id),
    queryFn: () => fetchers.entry(id),
    initialData: () => qc.getQueryData<EntryWithTags[]>(qk.entries)?.find((e) => e.id === id),
    initialDataUpdatedAt: () => qc.getQueryState(qk.entries)?.dataUpdatedAt,
  });
}

export function useHabits() {
  return useQuery({ queryKey: qk.habits, queryFn: fetchers.habits });
}

/** 드래그로 바꾼 순서: 화면 먼저, 실패하면 되돌림 */
export function useReorderHabits() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => api("/api/habits/order", { method: "PUT", body: { ids } }),
    onMutate: (ids) => {
      const prev = qc.getQueryData<HabitRow[]>(qk.habits);
      const rank = new Map(ids.map((id, i) => [id, i]));
      qc.setQueryData<HabitRow[]>(qk.habits, (list) =>
        list
          ?.map((h) => (rank.has(h.id) ? { ...h, sort_order: rank.get(h.id)! } : h))
          .sort((a, b) => a.sort_order - b.sort_order),
      );
      return { prev };
    },
    onError: (_e, _ids, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.habits, ctx.prev);
    },
  });
}

export function useHabitChecks(today: string | null) {
  const w = today ? checksWindow(today) : null;
  return useQuery({
    queryKey: qk.habitChecks(w?.from ?? "", w?.to ?? ""),
    queryFn: () => fetchers.habitChecks(w!.from, w!.to),
    enabled: !!w,
  });
}

/** 정한 구간의 체크 (횟수 활동의 이번 주·달·해). null 이면 받지 않는다 */
export function useHabitChecksRange(range: { from: string; to: string } | null) {
  return useQuery({
    queryKey: qk.habitChecks(range?.from ?? "", range?.to ?? ""),
    queryFn: () => fetchers.habitChecks(range!.from, range!.to),
    enabled: !!range,
  });
}

/** 활동 메모 전체 (체크한 날 메모만, 최근부터) */
export function useHabitNotes() {
  return useQuery({ queryKey: qk.habitNotes, queryFn: fetchers.habitNotes });
}

/** 메모 돌아보기: 저장된 것만 조회 (쓰는 건 useGenerateHabitNoteInsight) */
export function useHabitNoteInsight(scope: string, enabled = true) {
  return useQuery({
    queryKey: qk.habitNoteInsight(scope),
    queryFn: () => api<HabitNoteInsightResponse>(`/api/habit-notes/insight?scope=${scope}`),
    enabled,
    refetchOnWindowFocus: false,
  });
}

export function useGenerateHabitNoteInsight() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (scope: string) =>
      api<HabitNoteInsightResponse>("/api/habit-notes/insight", { method: "POST", body: { scope } }),
    onSuccess: (res, scope) => qc.setQueryData(qk.habitNoteInsight(scope), res),
  });
}

export function useReports() {
  return useQuery({ queryKey: qk.reports, queryFn: fetchers.reports });
}

export function useReport(id: string) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: qk.report(id),
    queryFn: () => fetchers.report(id),
    initialData: () => qc.getQueryData<ReportRow[]>(qk.reports)?.find((r) => r.id === id),
    initialDataUpdatedAt: () => qc.getQueryState(qk.reports)?.dataUpdatedAt,
  });
}

/** 쌓이는 행동 지침 (docs/behavior-guidelines.md) */
export function useGuidelines() {
  return useQuery({ queryKey: qk.guidelines, queryFn: fetchers.guidelines });
}

/** 지난 리포트 전부로 지침 다시 만들기 */
export function useRebuildGuidelines() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<GuidelinesData>("/api/guidelines/rebuild", { method: "POST" }),
    onSuccess: (data) => qc.setQueryData(qk.guidelines, data),
  });
}

/** 의미 검색: 같은 문장은 다시 임베딩하지 않도록 길게 캐시 */
export function useSemanticSearch(q: string, enabled: boolean) {
  return useQuery({
    queryKey: qk.semantic(q),
    queryFn: () => fetchers.semantic(q),
    enabled: enabled && q.length > 0,
    staleTime: 30 * 60 * 1000,
    retry: false,
  });
}

/**
 * 어제의 나: 필요할 때(자동 표시 대상이거나 버튼을 눌렀을 때)만 받는다.
 * 서버가 하루 한 번 만들어 저장해 두므로, 다시 받아도 AI 를 또 부르지 않는다
 */
export function useDailyBrief(today: string | null, enabled: boolean) {
  return useQuery({
    queryKey: qk.brief(today ?? ""),
    queryFn: () => api<BriefResponse>(`/api/briefs?today=${today}`),
    enabled: enabled && !!today,
    staleTime: 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

/**
 * 오늘의 나: 필요할 때(자동 표시 대상이거나 버튼을 눌렀을 때)만 받는다.
 * 서버가 하루 한 번 만들어 저장해 두므로, 다시 받아도 AI 를 또 부르지 않는다
 */
export function useTodayMessage(today: string | null, enabled: boolean) {
  return useQuery({
    queryKey: qk.today(today ?? ""),
    queryFn: () => api<TodayResponse>(`/api/today?today=${today}`),
    enabled: enabled && !!today,
    staleTime: 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

/** 오늘의 나 다시 분석 (지금까지 기록으로) */
export function useRegenerateToday() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (today: string) => api<TodayResponse>("/api/today", { method: "POST", body: { today } }),
    onSuccess: (res, today) => qc.setQueryData(qk.today(today), res),
  });
}

/** 지난 기록이 바뀌면 브리핑도 다시 확인하게 */
function staleBrief(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: ["brief"], refetchType: "none" });
  staleFactors(qc);
}

/** 기록이 바뀌면 감정 요인(서버가 after 로 다시 뽑음)과 주·월 이야기의 "바뀜" 여부를 다시 확인 */
function staleFactors(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: qk.entryFactors, refetchType: "none" });
  void qc.invalidateQueries({ queryKey: ["period-insight"], refetchType: "none" });
}

/* ───────────────────────── 감정 요인 (타임라인) ───────────────────────── */

/** 감정 요인 전체 + 요인 사전 + 밀린 기록 수 */
export function useEntryFactors() {
  return useQuery({ queryKey: qk.entryFactors, queryFn: fetchers.entryFactors });
}

export const FACTOR_BACKFILL_KEY = ["entry-factors", "backfill"] as const;

/**
 * 밀린 기록의 요인을 다 뽑을 때까지 몇 개씩 반복한다.
 * 한 번 돌 때마다 요인 목록을 다시 받아 화면이 조금씩 채워진다. 화면을 떠나도 끝까지 돈다.
 */
export function useBackfillFactors() {
  const qc = useQueryClient();
  // variables 의 total 은 진행 막대의 분모로만 쓴다 (useBackfillState)
  return useMutation<BackfillResponse, Error, { total: number }>({
    mutationKey: FACTOR_BACKFILL_KEY,
    mutationFn: async () => {
      let stuck = 0;
      for (;;) {
        const res = await api<BackfillResponse>("/api/entry-factors/backfill", { method: "POST" });
        await qc.invalidateQueries({ queryKey: qk.entryFactors });
        if (res.pending === 0) return res;
        // 하나도 못 읽은 회차가 이어지면 멈춘다 (실패한 기록은 다음에 다시)
        stuck = res.processed === 0 ? stuck + 1 : 0;
        if (stuck >= 2) return res;
      }
    },
  });
}

/** 지금 돌고 있는 소급 (다른 화면에서 시작했어도 보인다) */
export function useBackfillState() {
  const list = useMutationState({
    filters: { mutationKey: FACTOR_BACKFILL_KEY },
    select: (m) => ({
      status: m.state.status,
      total: (m.state.variables as { total: number } | undefined)?.total ?? 0,
      error: m.state.error ? (m.state.error as Error).message : null,
    }),
  });
  return list[list.length - 1] ?? null;
}

/** 요인 이름 바꾸기 · 숨기기 */
export function useUpdateFactorEntity() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; name?: string; hidden?: boolean }) =>
      api<{ entity: FactorEntityRow }>(`/api/factor-entities/${id}`, { method: "PATCH", body }),
    onSuccess: ({ entity }) => {
      qc.setQueryData<EntryFactorsResponse>(qk.entryFactors, (d) =>
        d ? { ...d, entities: d.entities.map((e) => (e.id === entity.id ? entity : e)) } : d,
      );
      void qc.invalidateQueries({ queryKey: ["period-insight"], refetchType: "none" });
    },
  });
}

/** 요인 합치기: 기록별 요인이 합친 곳으로 옮겨지므로 목록을 다시 받는다 */
export function useMergeFactorEntity() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, into }: { id: string; into: string }) =>
      api<{ ok: true; into: string }>(`/api/factor-entities/${id}/merge`, { method: "POST", body: { into } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.entryFactors });
      void qc.invalidateQueries({ queryKey: ["period-insight"], refetchType: "none" });
    },
  });
}

/** 주·월 이야기: 저장된 것만 조회 (쓰는 건 useGeneratePeriodInsight) */
export function usePeriodInsight(period: PeriodKind, start: string, enabled: boolean) {
  return useQuery({
    queryKey: qk.periodInsight(period, start),
    queryFn: () => api<PeriodInsightResponse>(`/api/period-insights?period=${period}&start=${start}`),
    enabled,
    refetchOnWindowFocus: false,
  });
}

export function useGeneratePeriodInsight() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { period: PeriodKind; start: string }) =>
      api<PeriodInsightResponse>("/api/period-insights", { method: "POST", body: v }),
    onSuccess: (res, v) => qc.setQueryData(qk.periodInsight(v.period, v.start), res),
  });
}

/* ───────────────────────── 탭 이동 전 미리 받기 ───────────────────────── */

/** HSK 독해 첫 화면에서 미리 받을 급수 (마지막으로 고른 급수는 화면이 다시 받는다) */
export const HSK_LEVEL = 6;
/** HSK 듣기는 5급만 연다 */
export const HSK_LISTEN_LEVEL = 5;
/** 쓰기 · 말하기는 5급(HSK 3.0)부터 연다 */
export const HSK_WRITE_LEVEL = 5;
export const HSK_SPEAK_LEVEL = 5;

/**
 * 메뉴·탭에 마우스를 올리거나 터치하는 순간 그 화면에 필요한 데이터만 미리 받는다.
 * 상세 화면 주소(/entries/…, /library/…)는 그 공간의 목록 데이터로 그리므로 목록을 받는다.
 */
export function prefetchRoute(qc: QueryClient, href: string) {
  const today = todayKey();
  const w = checksWindow(today);
  const p = <T,>(queryKey: readonly unknown[], queryFn: () => Promise<T>) =>
    void qc.prefetchQuery({ queryKey, queryFn });
  const path = href.split("?")[0];
  const under = (base: string) => path === base || path.startsWith(base + "/");

  if (path === "/") {
    p(qk.dream, fetchers.dream);
    p(qk.weather, fetchers.weather);
    p(qk.settings, fetchers.settings);
    p(qk.habits, fetchers.habits);
    p(qk.habitChecks(w.from, w.to), () => fetchers.habitChecks(w.from, w.to));
    p(qk.todos, fetchTodos);
    p(qk.entries, fetchers.entries);
    p(qk.me, fetchers.me);
  } else if (under("/dashboard")) {
    p(qk.entries, fetchers.entries);
    p(qk.reports, fetchers.reports);
    p(qk.guidelines, fetchers.guidelines);
    p(qk.entryFactors, fetchers.entryFactors);
  } else if (under("/habits")) {
    p(qk.habitNotes, fetchers.habitNotes);
    p(qk.todos, fetchTodos);
    p(qk.habits, fetchers.habits);
    p(qk.entries, fetchers.entries);
  } else if (under("/reports")) {
    p(qk.entries, fetchers.entries);
    p(qk.reports, fetchers.reports);
    p(qk.me, fetchers.me);
  } else if (under("/entries")) {
    p(qk.entries, fetchers.entries);
    p(qk.me, fetchers.me);
  } else if (under("/chinese/translate")) {
    p(qk.chinese, fetchers.zhPhrases);
    p(qk.zhWritings, fetchers.zhWritings);
    p(qk.zhVocab, fetchers.zhVocab);
    p(qk.me, fetchers.me);
  } else if (under("/chinese/talk")) {
    p(qk.talk, fetchers.talk);
    p(qk.zhVocab, fetchers.zhVocab);
    p(qk.me, fetchers.me);
    const id = path.match(/^\/chinese\/talk\/([0-9a-f-]{36})$/)?.[1];
    if (id) p(qk.talkSession(id), () => fetchers.talkSession(id));
  } else if (under("/chinese/hsk")) {
    // HSK 독해 · 듣기 (영역별 요약)
    if (under("/chinese/hsk/listening")) p(qk.hsk(HSK_LISTEN_LEVEL, "listening"), () => fetchers.hsk(HSK_LISTEN_LEVEL, "listening"));
    else if (under("/chinese/hsk/writing")) p(qk.hsk(HSK_WRITE_LEVEL, "writing"), () => fetchers.hskWriting(HSK_WRITE_LEVEL));
    else if (under("/chinese/hsk/speaking")) p(qk.hsk(HSK_SPEAK_LEVEL, "speaking"), () => fetchers.hskSpeaking(HSK_SPEAK_LEVEL));
    else p(qk.hsk(HSK_LEVEL), () => fetchers.hsk(HSK_LEVEL));
    p(qk.zhVocab, fetchers.zhVocab);
    p(qk.me, fetchers.me);
  } else if (under("/chinese")) {
    // /chinese/vocab (/chinese 는 단어장으로 넘어간다)
    p(qk.zhVocab, fetchers.zhVocab);
    p(qk.me, fetchers.me);
  } else if (under("/library")) {
    p(qk.books, fetchers.books);
    p(qk.bookNotes, fetchers.bookNotes);
    p(qk.me, fetchers.me);
  } else if (under("/dream")) {
    const y = yearWindow(today);
    p(qk.dream, fetchers.dream);
    p(qk.habits, fetchers.habits);
    p(qk.habitChecks(y.from, y.to), () => fetchers.habitChecks(y.from, y.to));
  } else if (under("/settings")) {
    p(qk.settings, fetchers.settings);
    p(qk.habits, fetchers.habits);
    p(qk.me, fetchers.me);
  }
}

/* ───────────────────────── 캐시 갱신 도우미 ───────────────────────── */

function sortEntries(list: EntryWithTags[]) {
  return [...list].sort((a, b) =>
    a.entry_date !== b.entry_date
      ? a.entry_date < b.entry_date ? 1 : -1
      : entryTime(a) < entryTime(b) ? 1 : -1,
  );
}

/** 목록 캐시와 상세 캐시를 함께 갱신 */
function upsertEntry(qc: QueryClient, entry: EntryWithTags) {
  qc.setQueryData<EntryWithTags[]>(qk.entries, (list) =>
    list ? sortEntries([entry, ...list.filter((e) => e.id !== entry.id)]) : list,
  );
  qc.setQueryData(qk.entry(entry.id), entry);
}

function patchEntry(qc: QueryClient, id: string, patch: (e: EntryWithTags) => EntryWithTags) {
  const list = qc.getQueryData<EntryWithTags[]>(qk.entries);
  const current = qc.getQueryData<EntryWithTags>(qk.entry(id)) ?? list?.find((e) => e.id === id);
  if (current) upsertEntry(qc, patch(current));
}

/* ───────────────────────── 기록 ───────────────────────── */

export interface SaveEntryResponse {
  entry: EntryWithTags;
  suggestion: TagSuggestion | null;
  ai_error?: string | null;
}

export function useCreateEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      content: string;
      mode: "free" | "dialogue";
      entry_date: string;
    }) => api<SaveEntryResponse>("/api/entries", { method: "POST", body }),
    onSuccess: (res) => {
      upsertEntry(qc, res.entry);
      staleFactors(qc);
    },
  });
}

/** 쓰는 중인 기록을 문맥과 말투는 그대로 두고 더 좋은 글로 (저장하지 않는다) */
export function usePolishEntry() {
  return useMutation({
    mutationFn: (text: string) => api<KoPolish>("/api/entries/polish", { method: "POST", body: { text } }),
  });
}

/** 쓰는 중인 셀프 대화를 화자와 순서는 그대로 두고 각 마디만 더 좋은 말로 (저장하지 않는다) */
export function usePolishDialogue() {
  return useMutation({
    mutationFn: (lines: { speaker: string; text: string }[]) =>
      api<DialoguePolish>("/api/entries/polish", { method: "POST", body: { lines } }),
  });
}

export function useUpdateEntry(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { content: string; entry_date: string; occurred_at?: string | null }) =>
      api<{ entry: EntryRow }>(`/api/entries/${id}`, { method: "PATCH", body }),
    onSuccess: ({ entry }) => patchEntry(qc, id, (e) => ({ ...e, ...entry })),
    // 내용이 바뀌면 의미 검색 결과(임베딩)도 달라지므로 다음 검색 때 다시 받는다
    onSettled: () => {
      staleBrief(qc);
      return qc.invalidateQueries({ queryKey: ["entries", "semantic"], refetchType: "none" });
    },
  });
}

export function useDeleteEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/entries/${id}`, { method: "DELETE" }),
    onSuccess: (_res, id) => {
      qc.setQueryData<EntryWithTags[]>(qk.entries, (list) => list?.filter((e) => e.id !== id));
      // 보고 있던 상세 화면이 깜빡이지 않도록 지우지 않고 "오래됨"으로만 표시 (다시 열면 새로 확인)
      void qc.invalidateQueries({ queryKey: qk.entry(id), refetchType: "none" });
      staleBrief(qc);
    },
  });
}

/* ───────────────────────── 기록 핵심 요약 ───────────────────────── */

/** 이 기록의 핵심 요약을 (다시) 만든다 */
export function useSummarizeEntry(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<{ summary: EntrySummary }>(`/api/entries/${id}/summary`, { method: "POST" }),
    onSuccess: ({ summary }) => patchEntry(qc, id, (e) => ({ ...e, summary })),
  });
}

export const SUMMARY_BACKFILL_KEY = ["entries", "summary-backfill"] as const;

/** 요약이 없는 지난 기록을 다 요약할 때까지 몇 개씩 반복한다. 화면을 떠나도 끝까지 돈다 */
export function useBackfillSummaries() {
  const qc = useQueryClient();
  // variables 의 total 은 진행 막대의 분모로만 쓴다 (useSummaryBackfillState)
  return useMutation<SummaryBackfillResponse, Error, { total: number }>({
    mutationKey: SUMMARY_BACKFILL_KEY,
    mutationFn: async () => {
      let stuck = 0;
      for (;;) {
        const res = await api<SummaryBackfillResponse>("/api/entries/summaries", { method: "POST" });
        // 전체 목록을 다시 받지 않고 요약만 끼워 넣는다
        const byId = new Map(res.done.map((d) => [d.id, d.summary]));
        if (byId.size) {
          qc.setQueryData<EntryWithTags[]>(qk.entries, (list) =>
            list?.map((e) => (byId.has(e.id) ? { ...e, summary: byId.get(e.id)! } : e)),
          );
          for (const [id, summary] of byId) {
            qc.setQueryData<EntryWithTags>(qk.entry(id), (e) => (e ? { ...e, summary } : e));
          }
        }
        if (res.pending === 0) return res;
        // 하나도 못 만든 회차가 이어지면 멈춘다 (실패한 기록은 다음에 다시)
        stuck = res.done.length === 0 ? stuck + 1 : 0;
        if (stuck >= 2) return res;
      }
    },
  });
}

/** 지금 돌고 있는 요약 소급 (다른 화면에서 시작했어도 보인다) */
export function useSummaryBackfillState() {
  const list = useMutationState({
    filters: { mutationKey: SUMMARY_BACKFILL_KEY },
    select: (m) => ({
      status: m.state.status,
      total: (m.state.variables as { total: number } | undefined)?.total ?? 0,
      error: m.state.error ? (m.state.error as Error).message : null,
      pending: (m.state.data as SummaryBackfillResponse | undefined)?.pending ?? null,
    }),
  });
  return list[list.length - 1] ?? null;
}

/* ───────────────────────── 기록 폴더 ───────────────────────── */

export function useEntryFolders() {
  return useQuery({ queryKey: qk.entryFolders, queryFn: fetchers.entryFolders });
}

export function useCreateEntryFolder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      api<{ folder: EntryFolderRow }>("/api/entry-folders", { method: "POST", body: { name } }).then((r) => r.folder),
    onSuccess: (folder) =>
      qc.setQueryData<EntryFolderRow[]>(qk.entryFolders, (list) => [...(list ?? []), folder]),
  });
}

export function useRenameEntryFolder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      api<{ folder: EntryFolderRow }>(`/api/entry-folders/${id}`, { method: "PATCH", body: { name } }).then(
        (r) => r.folder,
      ),
    onSuccess: (folder) =>
      qc.setQueryData<EntryFolderRow[]>(qk.entryFolders, (list) => list?.map((f) => (f.id === folder.id ? folder : f))),
  });
}

/** 폴더만 지운다. 담겨 있던 기록은 "폴더 없음"으로 */
export function useDeleteEntryFolder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/entry-folders/${id}`, { method: "DELETE" }),
    onSuccess: (_r, id) => {
      qc.setQueryData<EntryFolderRow[]>(qk.entryFolders, (list) => list?.filter((f) => f.id !== id));
      qc.setQueryData<EntryWithTags[]>(qk.entries, (list) =>
        list?.map((e) => (e.folder_id === id ? { ...e, folder_id: null } : e)),
      );
    },
  });
}

/** 기록을 폴더에 담거나(folder_id) 뺀다(null). 목록에는 바로 반영하고, 실패하면 되돌린다 */
export function useMoveEntries() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { entry_ids: string[]; folder_id: string | null }) =>
      api<{ moved: string[] }>("/api/entry-folders/move", { method: "POST", body }),
    onMutate: async ({ entry_ids, folder_id }) => {
      await qc.cancelQueries({ queryKey: qk.entries, exact: true });
      const prev = qc.getQueryData<EntryWithTags[]>(qk.entries);
      const ids = new Set(entry_ids);
      qc.setQueryData<EntryWithTags[]>(qk.entries, (list) =>
        list?.map((e) => (ids.has(e.id) ? { ...e, folder_id } : e)),
      );
      for (const id of entry_ids) {
        qc.setQueryData<EntryWithTags>(qk.entry(id), (e) => (e ? { ...e, folder_id } : e));
      }
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.entries, ctx.prev);
    },
  });
}

/** 떠오른 시각만 바꾼다 (저장 직후 태그 확인 패널에서) */
export function useSetEntryTime() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, occurred_at }: { id: string; occurred_at: string | null }) =>
      api<{ entry: EntryRow }>(`/api/entries/${id}`, { method: "PATCH", body: { occurred_at } }),
    onSuccess: ({ entry }, { id }) => patchEntry(qc, id, (e) => ({ ...e, ...entry })),
  });
}

export function useSaveTags() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, tags }: { id: string; tags: ConfirmedTag[] }) =>
      api<{ tags: EntryTagRow[] }>(`/api/entries/${id}/tags`, { method: "PUT", body: { tags } }),
    onSuccess: ({ tags }, { id }) => patchEntry(qc, id, (e) => ({ ...e, entry_tags: tags })),
    onSettled: () => staleBrief(qc),
  });
}

/* ───────────────────────── 지속 활동 ───────────────────────── */

/**
 * 체크 켜고 끄기. 날짜 범위가 다른 체크 캐시(기록 화면 30일, 꿈 탭 1년)가 함께 있으므로
 * 그 날짜를 담은 캐시를 모두 바꾼다. 누르는 즉시 반영하고, 실패하면 되돌린다.
 */
export function useToggleHabitCheck() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { habit_id: string; entry_date: string; done: boolean; missed?: boolean }) =>
      api("/api/habit-checks", { method: "PUT", body }),
    onMutate: async (input) => {
      // 했어요와 못 했어요는 함께 켜지지 않는다
      const body = { ...input, missed: !input.done && !!input.missed };
      const visible = body.done || body.missed;
      await qc.cancelQueries({ queryKey: ["habit-checks"] });
      const touched = qc.getQueriesData<HabitCheckRow[]>({ queryKey: ["habit-checks"] }).filter(([key]) => {
        const [, from, to] = key as readonly string[];
        return from <= body.entry_date && body.entry_date <= to;
      });
      for (const [key] of touched) {
        qc.setQueryData<HabitCheckRow[]>(key, (list = []) => {
          const existing = list.find((c) => c.habit_id === body.habit_id && c.entry_date === body.entry_date);
          const rest = list.filter((c) => !(c.habit_id === body.habit_id && c.entry_date === body.entry_date));
          // 메모는 그대로 둔다 (체크를 풀면 숨었다가 다시 체크하면 돌아온다)
          return [...rest, { ...blankCheck(body), ...existing, ...body }];
        });
      }
      // 모아 보기: 메모가 있던 체크는 함께 숨기거나 되살린다 (했어요 ↔ 못 했어요는 표시만 바꾼다)
      const notes = qc.getQueryData<HabitCheckRow[]>(qk.habitNotes);
      if (notes) {
        const hidden = hiddenNotes.get(noteKey(body));
        const row = notes.find((c) => c.habit_id === body.habit_id && c.entry_date === body.entry_date);
        if (!visible) {
          if (row) {
            hiddenNotes.set(noteKey(body), row);
            qc.setQueryData<HabitCheckRow[]>(qk.habitNotes, sortNotes(notes.filter((c) => c !== row)));
          }
        } else if (row) {
          qc.setQueryData<HabitCheckRow[]>(
            qk.habitNotes,
            notes.map((c) => (c === row ? { ...c, done: body.done, missed: body.missed } : c)),
          );
        } else if (hidden) {
          hiddenNotes.delete(noteKey(body));
          qc.setQueryData<HabitCheckRow[]>(
            qk.habitNotes,
            sortNotes([...notes, { ...hidden, done: body.done, missed: body.missed }]),
          );
        }
      }
      return { prev: touched, notes };
    },
    onError: (_e, _body, ctx) => {
      for (const [key, data] of ctx?.prev ?? []) qc.setQueryData(key, data);
      if (ctx?.notes) qc.setQueryData(qk.habitNotes, ctx.notes);
    },
    onSuccess: (_res, body) => {
      // 모아 보기 캐시에 없던 메모가 다시 체크로 돌아올 수 있어 다음에 다시 받는다
      if (body.done || body.missed) void qc.invalidateQueries({ queryKey: qk.habitNotes, refetchType: "none" });
      void qc.invalidateQueries({ queryKey: ["habit-note-insight"], refetchType: "none" });
    },
  });
}

/** 체크를 풀어 모아 보기에서 잠시 숨긴 메모 (다시 체크하면 바로 되돌린다) */
const hiddenNotes = new Map<string, HabitCheckRow>();
const noteKey = (c: { habit_id: string; entry_date: string }) => `${c.habit_id}|${c.entry_date}`;

function blankCheck(c: { habit_id: string; entry_date: string }): HabitCheckRow {
  return {
    id: `optimistic-${c.habit_id}-${c.entry_date}`,
    user_id: "",
    habit_id: c.habit_id,
    entry_date: c.entry_date,
    done: true,
    missed: false,
    note: null,
    noted_at: null,
  };
}

/** 최근 날짜부터, 같은 날이면 최근에 고친 것부터 */
function sortNotes(list: HabitCheckRow[]) {
  return [...list].sort((a, b) =>
    a.entry_date !== b.entry_date ? (a.entry_date < b.entry_date ? 1 : -1) : (b.noted_at ?? "").localeCompare(a.noted_at ?? ""),
  );
}

/**
 * 체크하고 남기는 한 줄 메모. 메모를 남기면 그날은 체크한 것으로 둔다 (missed 면 못 했어요로).
 * 빈 글이면 메모를 지운다. 체크 캐시(30일·1년)와 모아 보기 캐시를 함께 바꾸고, 실패하면 되돌린다.
 */
export function useSaveHabitNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ missed, ...body }: { habit_id: string; entry_date: string; note: string; missed?: boolean }) =>
      api("/api/habit-checks", { method: "PUT", body: { ...body, done: !missed, missed: !!missed } }),
    onMutate: async (body) => {
      await qc.cancelQueries({ queryKey: ["habit-checks"] });
      await qc.cancelQueries({ queryKey: qk.habitNotes });
      const text = body.note.trim();
      const patch = {
        done: !body.missed,
        missed: !!body.missed,
        note: text || null,
        noted_at: text ? new Date().toISOString() : null,
      };
      const same = (c: HabitCheckRow) => c.habit_id === body.habit_id && c.entry_date === body.entry_date;

      const touched = qc.getQueriesData<HabitCheckRow[]>({ queryKey: ["habit-checks"] }).filter(([key]) => {
        const [, from, to] = key as readonly string[];
        return from <= body.entry_date && body.entry_date <= to;
      });
      let base: HabitCheckRow | undefined;
      for (const [key] of touched) {
        qc.setQueryData<HabitCheckRow[]>(key, (list = []) => {
          const existing = list.find(same);
          base ??= existing;
          return [...list.filter((c) => !same(c)), { ...blankCheck(body), ...existing, ...patch }];
        });
      }
      const notes = qc.getQueryData<HabitCheckRow[]>(qk.habitNotes);
      if (notes) {
        const existing = notes.find(same);
        const rest = notes.filter((c) => !same(c));
        qc.setQueryData<HabitCheckRow[]>(
          qk.habitNotes,
          text ? sortNotes([...rest, { ...blankCheck(body), ...(existing ?? base), ...patch }]) : rest,
        );
      }
      hiddenNotes.delete(noteKey(body));
      return { prev: touched, notes };
    },
    onError: (_e, _body, ctx) => {
      for (const [key, data] of ctx?.prev ?? []) qc.setQueryData(key, data);
      if (ctx?.notes) qc.setQueryData(qk.habitNotes, ctx.notes);
    },
    onSuccess: () => {
      // 돌아보기의 "새 메모 n개"를 다시 센다 (화면에 있으면 바로, 아니면 다음에)
      void qc.invalidateQueries({ queryKey: ["habit-note-insight"] });
    },
  });
}

export function useCreateHabit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      name: string;
      weekdays?: number[];
      emoji?: string | null;
      period?: HabitPeriod | null;
      target?: number | null;
    }) =>
      api<{ habit: HabitRow }>("/api/habits", { method: "POST", body }),
    onSuccess: ({ habit }) =>
      qc.setQueryData<HabitRow[]>(qk.habits, (list) => (list ? [...list, habit] : list)),
  });
}

export function useUpdateHabit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      ...body
    }: {
      id: string;
      active?: boolean;
      name?: string;
      started_at?: string;
      weekdays?: number[];
      emoji?: string | null;
      /** null 이면 요일 활동으로 */
      period?: HabitPeriod | null;
      target?: number | null;
    }) =>
      api<{ habit: HabitRow }>(`/api/habits/${id}`, { method: "PATCH", body }),
    onSuccess: ({ habit }) => {
      qc.setQueryData<HabitRow[]>(qk.habits, (list) =>
        list?.map((h) => (h.id === habit.id ? habit : h)),
      );
    },
  });
}

export function useDeleteHabit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/habits/${id}`, { method: "DELETE" }),
    onSuccess: (_res, id) => {
      qc.setQueryData<HabitRow[]>(qk.habits, (list) => list?.filter((h) => h.id !== id));
      // 체크 기록도 함께 삭제(cascade)되므로 캐시에서도 제거
      qc.setQueriesData<HabitCheckRow[]>({ queryKey: ["habit-checks"] }, (list) =>
        list?.filter((c) => c.habit_id !== id),
      );
      // 메모도 체크와 함께 지워진다 (그 활동 돌아보기도 cascade)
      qc.setQueryData<HabitCheckRow[]>(qk.habitNotes, (list) => list?.filter((c) => c.habit_id !== id));
      qc.removeQueries({ queryKey: qk.habitNoteInsight(id) });
      void qc.invalidateQueries({ queryKey: qk.habitNoteInsight("all"), refetchType: "none" });
      // 이어진 만다라트 칸은 남고 활동 연결만 풀린다 (habit_id → null)
      qc.setQueryData<DreamData>(qk.dream, (d) =>
        d ? { ...d, cells: d.cells.map((c) => (c.habit_id === id ? { ...c, habit_id: null } : c)) } : d,
      );
    },
  });
}

/* ───────────────────────── 설정 ───────────────────────── */

export function useSaveSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<UserSettings>) =>
      api<{ settings: UserSettings }>("/api/settings", { method: "PATCH", body: patch }),
    onSuccess: ({ settings }) => qc.setQueryData(qk.settings, settings),
  });
}

export function useWipeAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api("/api/account", { method: "DELETE" }),
    onSuccess: () => {
      qc.setQueryData(qk.entries, []);
      qc.setQueryData(qk.reports, []);
      qc.setQueryData(qk.habits, []);
      qc.setQueriesData({ queryKey: ["habit-checks"] }, []);
      qc.setQueryData(qk.habitNotes, []);
      qc.removeQueries({ queryKey: ["habit-note-insight"] });
      qc.removeQueries({ queryKey: ["entries", "detail"] });
      qc.removeQueries({ queryKey: ["entries", "semantic"] });
      qc.removeQueries({ queryKey: ["reports", "detail"] });
      qc.removeQueries({ queryKey: qk.guidelines });
      qc.removeQueries({ queryKey: ["brief"] });
      qc.removeQueries({ queryKey: ["today"] });
      qc.removeQueries({ queryKey: qk.entryFactors });
      qc.removeQueries({ queryKey: ["period-insight"] });
      qc.removeQueries({ queryKey: qk.dream });
      qc.removeQueries({ queryKey: ["dream-board"] });
      qc.removeQueries({ queryKey: ["dream-story"] });
      qc.removeQueries({ queryKey: qk.talk });
    },
  });
}

/* ───────────────────────── 리포트 ───────────────────────── */

export type GenerateReportResponse =
  | { insufficient: true; message: string; count: number; required: number }
  | { insufficient: false; report: ReportRow };

type StartReportResponse =
  | { insufficient: true; message: string; count: number; required: number }
  | { insufficient: false; pending: true; job: ReportJob };

type PollReportResponse = { status: "pending" } | { status: "done"; report: ReportRow };

/* 생성 중인 리포트 작업은 화면을 떠났다 돌아와도 이어서 기다릴 수 있게 브라우저에 남겨 둔다 */
const PENDING_REPORT_KEY = "daily:pending-report";
const POLL_INTERVAL_MS = 5000;
const POLL_TIMEOUT_MS = 20 * 60 * 1000;

export function readPendingReportJob(): ReportJob | null {
  try {
    const raw = localStorage.getItem(PENDING_REPORT_KEY);
    return raw ? (JSON.parse(raw) as ReportJob) : null;
  } catch {
    return null;
  }
}

function writePendingReportJob(job: ReportJob | null) {
  try {
    if (job) localStorage.setItem(PENDING_REPORT_KEY, JSON.stringify(job));
    else localStorage.removeItem(PENDING_REPORT_KEY);
  } catch {
    /* 저장 불가 환경에서는 이어 받기만 포기한다 */
  }
}

// 같은 작업을 여러 화면이 동시에 기다려도 저장은 한 번만 일어나도록 진행 중인 대기를 공유한다
const inflight = new Map<string, Promise<ReportRow>>();

function waitForReport(job: ReportJob): Promise<ReportRow> {
  const existing = inflight.get(job.response_id);
  if (existing) return existing;
  const p = (async () => {
    const started = Date.now();
    let networkFailures = 0;
    while (Date.now() - started < POLL_TIMEOUT_MS) {
      await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
      try {
        const res = await api<PollReportResponse>("/api/reports/poll", { method: "POST", body: { job } });
        networkFailures = 0;
        if (res.status === "done") {
          writePendingReportJob(null);
          return res.report;
        }
      } catch (e) {
        // 생성 실패(502)나 잘못된 요청은 바로 끝내고, 일시적인 네트워크·서버 오류는 몇 번 더 시도한다
        const terminal = e instanceof ApiError && (e.status < 500 || e.status === 502);
        if (terminal || ++networkFailures >= 3) {
          writePendingReportJob(null);
          throw e;
        }
      }
    }
    writePendingReportJob(null);
    throw new Error("리포트 생성이 너무 오래 걸립니다. 잠시 뒤 다시 시도해 주세요.");
  })().finally(() => inflight.delete(job.response_id));
  inflight.set(job.response_id, p);
  return p;
}

export function useGenerateReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (
      arg: { period_key: PeriodKey; today: string } | { resume: ReportJob },
    ): Promise<GenerateReportResponse> => {
      let job: ReportJob;
      if ("resume" in arg) {
        job = arg.resume;
      } else {
        const res = await api<StartReportResponse>("/api/reports", { method: "POST", body: arg });
        if (res.insufficient) return res;
        job = res.job;
        writePendingReportJob(job);
      }
      return { insufficient: false, report: await waitForReport(job) };
    },
    onSuccess: (res) => {
      if (res.insufficient) return;
      qc.setQueryData<ReportRow[]>(qk.reports, (list) =>
        list ? [res.report, ...list.filter((r) => r.id !== res.report.id)] : list,
      );
      qc.setQueryData(qk.report(res.report.id), res.report);
      // 리포트를 저장하면서 행동 지침도 고쳐 썼다
      void qc.invalidateQueries({ queryKey: qk.guidelines });
    },
  });
}

export function useDeleteReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/reports/${id}`, { method: "DELETE" }),
    onSuccess: (_res, id) => {
      qc.setQueryData<ReportRow[]>(qk.reports, (list) => list?.filter((r) => r.id !== id));
      void qc.invalidateQueries({ queryKey: qk.report(id), refetchType: "none" });
      // 그 리포트의 지침 판단도 함께 지워졌다
      void qc.invalidateQueries({ queryKey: qk.guidelines });
    },
  });
}

/* ───────────────────────── 중국어 학습 ───────────────────────── */

const fetchPhrases = () =>
  api<{ phrases: ZhPhraseWithTranslations[] }>("/api/chinese").then((r) => r.phrases);

export function useZhPhrases() {
  return useQuery({ queryKey: qk.chinese, queryFn: fetchPhrases });
}

function patchPhrase(
  qc: QueryClient,
  id: string,
  patch: (p: ZhPhraseWithTranslations) => ZhPhraseWithTranslations,
) {
  qc.setQueryData<ZhPhraseWithTranslations[]>(qk.chinese, (list) =>
    list?.map((p) => (p.id === id ? patch(p) : p)),
  );
}

export function useTranslateZh() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { source_ko: string; level: ZhLevel }) =>
      api<{ phrase: ZhPhraseWithTranslations }>("/api/chinese", { method: "POST", body }).then(
        (r) => r.phrase,
      ),
    onSuccess: (phrase) =>
      qc.setQueryData<ZhPhraseWithTranslations[]>(qk.chinese, (list) =>
        list ? [phrase, ...list.filter((p) => p.id !== phrase.id)] : [phrase],
      ),
  });
}

/** 내가 쓴 한국어를 뜻과 말투는 그대로 두고 더 좋은 글로 (번역할 때 저장된다) */
export function usePolishKo() {
  return useMutation({
    mutationFn: (text: string) => api<KoPolish>("/api/chinese/polish", { method: "POST", body: { text } }),
  });
}

/** 같은 문장을 다른 난이도로 번역(이미 있으면 다시 번역) */
export function useAddZhLevel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ phraseId, level }: { phraseId: string; level: ZhLevel }) =>
      api<{ translation: ZhTranslationRow }>(`/api/chinese/${phraseId}/translations`, {
        method: "POST",
        body: { level },
      }).then((r) => r.translation),
    onSuccess: (t) =>
      patchPhrase(qc, t.phrase_id, (p) => ({
        ...p,
        zh_translations: [...p.zh_translations.filter((x) => x.level !== t.level), t],
      })),
  });
}

/**
 * 번역을 문장별 짝으로. 저장본이 있으면 요청하지 않고,
 * 처음 계산한 결과는 문장 목록 캐시에도 넣어 다시 받지 않게 한다.
 */
export function useZhPairs(t: ZhTranslationRow | undefined, enabled: boolean) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: qk.zhPairs(t?.id ?? "none", t?.created_at ?? ""),
    enabled: enabled && !!t && !t.pairs,
    staleTime: Infinity,
    queryFn: async () => {
      const { pairs } = await api<{ pairs: ZhPair[] }>(`/api/zh-pairs/${t!.id}`, { method: "POST" });
      patchPhrase(qc, t!.phrase_id, (p) => ({
        ...p,
        zh_translations: p.zh_translations.map((x) => (x.id === t!.id ? { ...x, pairs } : x)),
      }));
      return pairs;
    },
    initialData: t?.pairs ?? undefined,
  });
}

export function useToggleZhFavorite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, favorite }: { id: string; favorite: boolean }) =>
      api(`/api/chinese/${id}`, { method: "PATCH", body: { favorite } }),
    onMutate: ({ id, favorite }) => patchPhrase(qc, id, (p) => ({ ...p, favorite })),
    onError: (_e, { id, favorite }) => patchPhrase(qc, id, (p) => ({ ...p, favorite: !favorite })),
  });
}

export function useDeleteZhPhrase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/chinese/${id}`, { method: "DELETE" }),
    onSuccess: (_r, id) =>
      qc.setQueryData<ZhPhraseWithTranslations[]>(qk.chinese, (list) => list?.filter((p) => p.id !== id)),
  });
}

/* ───────────────────────── 내 중국어 첨삭 ───────────────────────── */

export function useZhWritings() {
  return useQuery({ queryKey: qk.zhWritings, queryFn: fetchers.zhWritings });
}

/** 내가 쓴 중국어를 첨삭받고 저장 */
export function useCorrectZh() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { body: string; intent_ko: string | null }) =>
      api<{ writing: ZhWritingRow }>("/api/zh-writings", { method: "POST", body }).then((r) => r.writing),
    onSuccess: (w) =>
      qc.setQueryData<ZhWritingRow[]>(qk.zhWritings, (list) =>
        list ? [w, ...list.filter((x) => x.id !== w.id)] : [w],
      ),
  });
}

export function useDeleteZhWriting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/zh-writings/${id}`, { method: "DELETE" }),
    onSuccess: (_r, id) =>
      qc.setQueryData<ZhWritingRow[]>(qk.zhWritings, (list) => list?.filter((w) => w.id !== id)),
  });
}

/* ───────────────────────── 중국어 단어장 ───────────────────────── */

export function useZhVocab() {
  return useQuery({
    queryKey: qk.zhVocab,
    queryFn: fetchers.zhVocab,
  });
}

function prependVocab(qc: QueryClient, item: ZhVocabRow) {
  qc.setQueryData<ZhVocabRow[]>(qk.zhVocab, (list) =>
    list ? [item, ...list.filter((v) => v.id !== item.id)] : [item],
  );
}

/** 단어장 추가 요청을 앱 전체에서 한 묶음으로 보기 위한 키 */
export const ZH_VOCAB_ADD_KEY = ["zh-vocab", "add"] as const;

type AddVocabVars = { text: string; context?: string | null };
type AddVocabRes = { item: ZhVocabRow; duplicate: boolean };

/**
 * 단어·숙어·문장 입력 → AI 카드 생성 후 저장. 이미 있으면 duplicate.
 * 요청마다 독립된 mutation 이라 여러 개를 동시에 보낼 수 있다.
 * 캐시 갱신과 알림은 여기(훅 옵션)에서 처리하므로, 보낸 화면을 떠나도 끝까지 반영된다.
 */
/** 드래그한 중국어의 병음 · 품사 · 문맥 속 뜻. 같은 글 · 문맥은 다시 묻지 않는다 */
export function useZhLookup(text: string | null, context: string | null, enabled = true) {
  return useQuery({
    queryKey: qk.zhLookup(text ?? "", context),
    queryFn: () =>
      api<{ result: ZhLookup }>("/api/zh-vocab/lookup", { method: "POST", body: { text, context } }).then(
        (r) => r.result,
      ),
    enabled: enabled && !!text,
    staleTime: Infinity,
    retry: false,
  });
}

export function useAddZhVocab() {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationKey: ZH_VOCAB_ADD_KEY,
    mutationFn: (body: AddVocabVars) =>
      api<AddVocabRes>("/api/zh-vocab", { method: "POST", body }),
    onSuccess: (res) => {
      if (res.duplicate) {
        toast.push({ tone: "info", title: "이미 단어장에 있는 항목이에요", description: res.item.hanzi });
        return;
      }
      prependVocab(qc, res.item);
      toast.push({
        tone: "success",
        title: "단어장에 추가했습니다",
        description: `${res.item.hanzi} · ${res.item.meaning.split("\n")[0]}`,
      });
    },
    onError: (e, vars) =>
      toast.push({ tone: "error", title: `“${vars.text}” 카드를 만들지 못했습니다`, description: e.message }),
  });
}

export interface ZhVocabJob {
  mutationId: number;
  text: string;
  context: string | null;
  status: "idle" | "pending" | "success" | "error";
  error: string | null;
  submittedAt: number;
  itemId: string | null;
  duplicate: boolean;
}

/** 진행 중·실패·완료된 단어장 추가 요청 목록 (화면을 오가도 유지) */
export function useZhVocabJobs(): ZhVocabJob[] {
  return useMutationState({
    filters: { mutationKey: ZH_VOCAB_ADD_KEY },
    select: (m) => {
      const vars = m.state.variables as AddVocabVars | undefined;
      const data = m.state.data as AddVocabRes | undefined;
      return {
        mutationId: m.mutationId,
        text: vars?.text ?? "",
        context: vars?.context ?? null,
        status: m.state.status,
        error: m.state.error ? (m.state.error as Error).message : null,
        submittedAt: m.state.submittedAt,
        itemId: data?.item.id ?? null,
        duplicate: data?.duplicate ?? false,
      };
    },
  });
}

/** 끝난 요청(주로 실패)을 목록에서 치운다 */
export function useDismissZhVocabJob() {
  const qc = useQueryClient();
  return React.useCallback(
    (mutationId: number) => {
      const cache = qc.getMutationCache();
      const m = cache.getAll().find((x) => x.mutationId === mutationId);
      if (m) cache.remove(m);
    },
    [qc],
  );
}

/** 번역 카드의 문장을 단어장에 저장 */
export function useSaveZhSentence() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (translationId: string) =>
      api<{ item: ZhVocabRow }>("/api/zh-vocab/sentence", {
        method: "POST",
        body: { translation_id: translationId },
      }).then((r) => r.item),
    onSuccess: (item) => prependVocab(qc, item),
  });
}

/** 카드 다시 만들기 요청을 앱 전체에서 보기 위한 키 (진행 중 표시) */
export const ZH_VOCAB_REGEN_KEY = ["zh-vocab", "regenerate"] as const;

/** 카드 내용을 AI로 다시 만든다 (표현·암기 상태는 그대로) */
export function useRegenerateZhVocab() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ZH_VOCAB_REGEN_KEY,
    mutationFn: (id: string) =>
      api<{ item: ZhVocabRow }>(`/api/zh-vocab/${id}/regenerate`, { method: "POST" }).then((r) => r.item),
    onSuccess: (item) =>
      qc.setQueryData<ZhVocabRow[]>(qk.zhVocab, (list) => list?.map((v) => (v.id === item.id ? item : v))),
  });
}

/** 지금 다시 만드는 중인 카드 id 들 */
export function useRegeneratingIds(): Set<string> {
  const ids = useMutationState({
    filters: { mutationKey: ZH_VOCAB_REGEN_KEY, status: "pending" },
    select: (m) => m.state.variables as string,
  });
  return React.useMemo(() => new Set(ids), [ids]);
}

export function useDeleteZhVocab() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/zh-vocab/${id}`, { method: "DELETE" }),
    onSuccess: (_r, id) =>
      qc.setQueryData<ZhVocabRow[]>(qk.zhVocab, (list) => list?.filter((v) => v.id !== id)),
  });
}

/**
 * 암기 체크. 같은 규칙으로 화면을 먼저 바꾸고, 실패하면 되돌린다.
 * 복습 세션에서 연달아 눌러도 기다리지 않는다.
 */
export function useReviewZhVocab() {
  const qc = useQueryClient();
  const patch = (id: string, fn: (v: ZhVocabRow) => ZhVocabRow) =>
    qc.setQueryData<ZhVocabRow[]>(qk.zhVocab, (list) => list?.map((v) => (v.id === id ? fn(v) : v)));
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: ReviewAction }) =>
      api<{ item: ZhVocabRow }>(`/api/zh-vocab/${id}`, {
        method: "PATCH",
        body: { action, today: todayKey() },
      }).then((r) => r.item),
    onMutate: ({ id, action }) => {
      const before = qc.getQueryData<ZhVocabRow[]>(qk.zhVocab)?.find((v) => v.id === id);
      patch(id, (v) => ({ ...v, ...applyReview(v, action, todayKey()) }));
      return { before };
    },
    onSuccess: (item) => patch(item.id, () => item),
    onError: (_e, { id }, ctx) => {
      if (ctx?.before) patch(id, () => ctx.before!);
    },
  });
}

/** 예문을 만드는 중인 단어 (시험을 연달아 시작해도 같은 단어를 두 번 부탁하지 않게) */
const makingExamples = new Set<string>();
/** 시험 한 번에 예문을 더 만들 최대 단어 수. 나머지는 다음 시험 때 */
const MORE_EXAMPLES_PER_TEST = 60;

/**
 * 시험에 나올 단어 중 빈칸 예문이 모자란 것만 골라, 나올 차례대로 예문을 더 만들어 둔다.
 * 뒤에서 조용히 돌고, 실패해도 있던 예문으로 시험을 볼 수 있으니 알리지 않는다 (다음 시험 때 다시 만든다).
 */
export function useMoreZhExamples() {
  const qc = useQueryClient();
  return React.useCallback(
    async (queue: string[]) => {
      const byId = new Map(qc.getQueryData<ZhVocabRow[]>(qk.zhVocab)?.map((v) => [v.id, v]));
      const ids = queue
        .filter((id) => {
          const v = byId.get(id);
          return !!v && !makingExamples.has(id) && needsMoreClozes(v);
        })
        .slice(0, MORE_EXAMPLES_PER_TEST);
      ids.forEach((id) => makingExamples.add(id));
      const worker = async () => {
        for (let part = ids.splice(0, ZH_EXAMPLES_BATCH); part.length; part = ids.splice(0, ZH_EXAMPLES_BATCH)) {
          try {
            const { items } = await api<{ items: Pick<ZhVocabRow, "id" | "examples">[] }>("/api/zh-vocab/examples", {
              method: "POST",
              body: { ids: part },
            });
            // 그사이 시험 결과로 바뀐 상태를 덮지 않게 예문만 갈아 끼운다
            const got = new Map(items.map((v) => [v.id, v.examples]));
            qc.setQueryData<ZhVocabRow[]>(qk.zhVocab, (list) =>
              list?.map((v) => (got.has(v.id) ? { ...v, examples: got.get(v.id)! } : v)),
            );
          } catch (e) {
            console.warn("[zh-vocab] 예문 더 만들기 실패", e);
          } finally {
            part.forEach((id) => makingExamples.delete(id));
          }
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
    },
    [qc],
  );
}

/** 외우지 않음 단어 여러 개를 한 번에 외우는 중으로 (외우기 시작) */
export function useStartZhVocab() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) =>
      api<{ items: ZhVocabRow[] }>("/api/zh-vocab/start", { method: "POST", body: { ids, today: todayKey() } }).then(
        (r) => r.items,
      ),
    onMutate: (ids) => {
      const before = qc.getQueryData<ZhVocabRow[]>(qk.zhVocab);
      const set = new Set(ids);
      const fields = startFields(todayKey());
      qc.setQueryData<ZhVocabRow[]>(qk.zhVocab, (list) =>
        list?.map((v) => (set.has(v.id) && v.stage === 0 && v.review_count === 0 ? { ...v, ...fields } : v)),
      );
      return { before };
    },
    onSuccess: (items) => {
      const byId = new Map(items.map((v) => [v.id, v]));
      qc.setQueryData<ZhVocabRow[]>(qk.zhVocab, (list) => list?.map((v) => byId.get(v.id) ?? v));
    },
    onError: (_e, _ids, ctx) => {
      if (ctx?.before) qc.setQueryData(qk.zhVocab, ctx.before);
    },
  });
}

/* ───────────────────────── HSK 독해 ───────────────────────── */

export function useHskSummary(level: number, section: HskSection = "reading") {
  return useQuery({
    queryKey: qk.hsk(level, section),
    queryFn: () => fetchers.hsk(level, section),
  });
}

/**
 * 지문 공부하기 (문장별 병음 · 단어 뜻 · 해석). 처음엔 서버가 만들어 저장하므로 15~40초,
 * 그 뒤로는 바로. 채점 화면을 열 때 미리 받아 둔다.
 */
export function useHskStudy(setId: string, enabled = true) {
  return useQuery({
    queryKey: qk.hskStudy(setId),
    queryFn: () =>
      api<{ study: HskStudyRow }>(`/api/hsk/sets/${setId}/study`, { method: "POST" }).then((r) => r.study),
    enabled,
    staleTime: Infinity,
    retry: false,
  });
}

/** 풀에서 하나 꺼내기. 없으면 null */
export function useTakeHskSet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { level: number; part: number; topic: string | null; section?: HskSection }) =>
      api<{ set: HskSetRow | null }>("/api/hsk/next", { method: "POST", body }).then((r) => r.set),
    onSuccess: (_s, { level, section }) => void qc.invalidateQueries({ queryKey: qk.hsk(level, section) }),
  });
}

/** 세트 생성 요청을 앱 전체에서 한 묶음으로 보기 위한 키 (풀 채우기가 겹치지 않게) */
export const HSK_GEN_KEY = ["hsk", "generate"] as const;

type HskGenVars = {
  section?: HskSection;
  level: number;
  part: number;
  topic?: string | null;
  serve: boolean;
};

/** 세트 생성 (1~3분). 화면을 떠나도 끝까지 진행되고, 끝나면 요약을 새로 받는다 */
export function useGenerateHsk() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: HSK_GEN_KEY,
    mutationFn: (body: HskGenVars) =>
      api<{ set: HskSetRow }>("/api/hsk/generate", { method: "POST", body }).then((r) => r.set),
    onSettled: (_s, _e, { level, section, serve }) => {
      const refetch = qc.invalidateQueries({ queryKey: qk.hsk(level, section) });
      // 풀 채우기는 새 풀 개수를 받을 때까지 '채우는 중'으로 둔다.
      // 먼저 끝나 버리면 화면이 옛 풀 개수(하나 모자람)를 보고 한 세트를 더 만든다
      return serve === false ? refetch : undefined;
    },
  });
}

/** 지금 풀을 채우는 중인 요청 수 (바로 풀 세트 제외), 영역 · 급수 · 부분별 */
export function useHskRefilling(level: number, part: number, section: HskSection = "reading") {
  return useMutationState({
    filters: { mutationKey: HSK_GEN_KEY, status: "pending" },
    select: (m) => {
      const v = m.state.variables as HskGenVars | undefined;
      return v?.serve === false && v.level === level && v.part === part && (v.section ?? "reading") === section;
    },
  }).filter(Boolean).length;
}

export function useSubmitHsk() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      set_id: string;
      mode: "first" | "retry";
      selected: Record<string, number>;
      duration_sec?: number;
      level: number;
      section?: HskSection;
    }) =>
      api<{ attempt: HskAttemptRow; graded: HskGraded[] }>("/api/hsk/attempts", {
        method: "POST",
        body: { set_id: body.set_id, mode: body.mode, selected: body.selected, duration_sec: body.duration_sec },
      }),
    onSuccess: (_r, { level, section }) => void qc.invalidateQueries({ queryKey: qk.hsk(level, section) }),
  });
}

/* ───────── HSK 쓰기 · 말하기 ───────── */

/**
 * 쓰기 · 말하기 탭 첫 화면 (풀 · 점수 · 최근 답). 풀 채우기 · 꺼내기 훅은 독해와 같은 것을 section 으로 가른다
 */
export function useHskComposeSummary(section: "writing" | "speaking", level: number) {
  return useQuery({
    queryKey: qk.hsk(level, section),
    queryFn: () => (section === "speaking" ? fetchers.hskSpeaking(level) : fetchers.hskWriting(level)),
  });
}
export const useHskWritingSummary = (level: number) => useHskComposeSummary("writing", level);

/** 글 · 타이핑한 말하기 답 제출 → AI 채점 (15~30초) → 저장 */
export function useSubmitEssay() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: {
      set_id: string;
      mode: "first" | "retry";
      body: string;
      duration_sec?: number;
      used_hint: boolean;
      level: number;
      section?: "writing" | "speaking";
      memo?: string;
      prep_sec?: number;
      replays?: number;
    }) =>
      api<{ essay: HskEssayRow }>("/api/hsk/essays", {
        method: "POST",
        body: {
          set_id: v.set_id,
          mode: v.mode,
          body: v.body,
          duration_sec: v.duration_sec,
          used_hint: v.used_hint,
          memo: v.memo,
          prep_sec: v.prep_sec,
          replays: v.replays,
        },
      }).then((r) => r.essay),
    onSuccess: (_r, { level, section }) => void qc.invalidateQueries({ queryKey: qk.hsk(level, section ?? "writing") }),
  });
}

/** 기다리다 돌아간 세트를 풀로 돌려놓기 */
export async function returnHskToPool(id: string) {
  await api(`/api/hsk/sets/${id}`, { method: "PATCH", body: { return_to_pool: true } });
}

export function useReportHsk() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: { id: string; level: number; section?: HskSection }) =>
      api(`/api/hsk/sets/${id}`, { method: "PATCH", body: { status: "reported" } }),
    onSuccess: (_r, { level, section }) => void qc.invalidateQueries({ queryKey: qk.hsk(level, section) }),
  });
}

/* ───────────────────────── 중국어 회화 (롤플레잉) ───────────────────────── */

export function useTalkSessions() {
  return useQuery({ queryKey: qk.talk, queryFn: fetchers.talk });
}

/** 연습 하나: 목록에 없던 것이면 받아 온다 (대화는 목록에 없으므로 늘 상세를 쓴다) */
export function useTalkSession(id: string) {
  return useQuery({ queryKey: qk.talkSession(id), queryFn: () => fetchers.talkSession(id) });
}

function talkSummary(s: TalkSessionRow): TalkSessionSummary {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { messages, expressions, ...rest } = s;
  return rest;
}

/** 상세와 목록을 함께 갱신 */
function putTalk(qc: QueryClient, s: TalkSessionRow) {
  qc.setQueryData(qk.talkSession(s.id), s);
  qc.setQueryData<TalkSessionSummary[]>(qk.talk, (list) =>
    list
      ? [talkSummary(s), ...list.filter((x) => x.id !== s.id)].sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
      : list,
  );
}

export type CreateTalkVars =
  | { level: TalkLevel; preset_id: string }
  | { level: TalkLevel; theme: string | null; vocab: boolean }
  | { level: TalkLevel; from: string };

export function useCreateTalk() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateTalkVars) =>
      api<{ session: TalkSessionRow }>("/api/talk", { method: "POST", body }).then((r) => r.session),
    onSuccess: (s) => putTalk(qc, s),
  });
}

export type TalkTurnVars = { text: string };

/** 내 말 보내기: 내 말은 바로 보이고, 상대 답이 오면 저장된 대화로 바꾼다. 실패하면 내 말을 되돌린다 */
export function useTalkTurn(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: TalkTurnVars) =>
      api<{ session: TalkSessionRow; ended: boolean }>(`/api/talk/${id}/turn`, { method: "POST", body }),
    onMutate: async (body) => {
      await qc.cancelQueries({ queryKey: qk.talkSession(id) });
      const prev = qc.getQueryData<TalkSessionRow>(qk.talkSession(id));
      if (prev) {
        qc.setQueryData<TalkSessionRow>(qk.talkSession(id), {
          ...prev,
          messages: [...prev.messages, { role: "user", ...body, fix: null, at: new Date().toISOString() }],
        });
      }
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.talkSession(id), ctx.prev);
      // 다른 화면에서 이어졌으면 저장된 대화를 새로 받는다
      if (e instanceof ApiError && e.status === 409) void qc.invalidateQueries({ queryKey: qk.talkSession(id) });
    },
    onSuccess: (r) => putTalk(qc, r.session),
  });
}

export function useTalkHint(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api<{ hints: TalkExpression[]; hints_used: number }>(`/api/talk/${id}/hint`, { method: "POST" }),
    onSuccess: ({ hints_used }) => {
      const s = qc.getQueryData<TalkSessionRow>(qk.talkSession(id));
      if (s) putTalk(qc, { ...s, hints_used });
    },
  });
}

/** 마치고 피드백 (30초~1분). 화면을 떠나도 끝까지 반영된다 */
export function useEndTalk(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["talk", "end", id],
    mutationFn: () => api<{ session: TalkSessionRow }>(`/api/talk/${id}/end`, { method: "POST" }).then((r) => r.session),
    onSuccess: (s) => putTalk(qc, s),
    // 피드백만 실패했어도 대화는 마친 것으로 저장됐을 수 있다
    onError: () => {
      void qc.invalidateQueries({ queryKey: qk.talkSession(id) });
      void qc.invalidateQueries({ queryKey: qk.talk, exact: true });
    },
  });
}

/** 다른 화면에서 시작한 피드백 만들기가 아직 진행 중인지 */
export function useEndingTalk(id: string) {
  return useMutationState({ filters: { mutationKey: ["talk", "end", id], status: "pending" } }).length > 0;
}

export function useDeleteTalk() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/talk/${id}`, { method: "DELETE" }),
    onSuccess: (_r, id) => {
      qc.setQueryData<TalkSessionSummary[]>(qk.talk, (list) => list?.filter((s) => s.id !== id));
      qc.removeQueries({ queryKey: qk.talkSession(id) });
    },
  });
}

/* ───────────────────────── 날씨 ───────────────────────── */

/** 기록 화면 날씨: 10분 동안은 다시 묻지 않고, 화면을 켜 두면 15분마다 갱신 */
export function useWeather() {
  return useQuery({
    queryKey: qk.weather,
    queryFn: fetchers.weather,
    staleTime: 10 * 60 * 1000,
    refetchInterval: 15 * 60 * 1000,
    retry: 1,
  });
}

/* ───────────────────────── 도서관 ───────────────────────── */

export function useBooks() {
  return useQuery({ queryKey: qk.books, queryFn: fetchers.books });
}

export function useBookNotes() {
  return useQuery({ queryKey: qk.bookNotes, queryFn: fetchers.bookNotes });
}

const byUpdatedDesc = (a: BookRow, b: BookRow) => b.updated_at.localeCompare(a.updated_at);

/** 책 하나를 목록 캐시에 넣거나 바꾼다 (최근에 손댄 책이 위로) */
function upsertBook(qc: QueryClient, book: BookRow) {
  qc.setQueryData<BookRow[]>(qk.books, (list) =>
    list ? [book, ...list.filter((b) => b.id !== book.id)].sort(byUpdatedDesc) : [book],
  );
}

export interface BookInput {
  title: string;
  author: string;
  status: BookStatus;
  started_on?: string | null;
  finished_on?: string | null;
}

export function useCreateBook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: BookInput) => api<{ book: BookRow }>("/api/books", { method: "POST", body }).then((r) => r.book),
    onSuccess: (book) => upsertBook(qc, book),
  });
}

export type BookPatch = Partial<BookInput> & { review?: string };

/** 책 고치기: 화면 먼저 바꾸고, 실패하면 되돌린다 (독후감 자동 저장도 이걸 쓴다) */
export function useUpdateBook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: BookPatch & { id: string }) =>
      api<{ book: BookRow }>(`/api/books/${id}`, { method: "PATCH", body }).then((r) => r.book),
    onMutate: async ({ id, ...patch }) => {
      await qc.cancelQueries({ queryKey: qk.books });
      const prev = qc.getQueryData<BookRow[]>(qk.books);
      qc.setQueryData<BookRow[]>(qk.books, (list) => list?.map((b) => (b.id === id ? { ...b, ...patch } : b)));
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(qk.books, ctx.prev),
    onSuccess: (book) => upsertBook(qc, book),
  });
}

export function useDeleteBook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/books/${id}`, { method: "DELETE" }),
    onSuccess: (_r, id) => {
      qc.setQueryData<BookRow[]>(qk.books, (list) => list?.filter((b) => b.id !== id));
      // 구절은 서버에서 cascade 로 함께 지워진다
      qc.setQueryData<BookNoteRow[]>(qk.bookNotes, (list) => list?.filter((n) => n.book_id !== id));
    },
  });
}

/** 표지 올리기·빼기. blob 이 null 이면 빼기 */
export function useSetBookCover() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, blob }: { id: string; blob: Blob | null }) => {
      if (!blob) return api<{ book: BookRow }>(`/api/books/${id}/cover`, { method: "DELETE" }).then((r) => r.book);
      const form = new FormData();
      form.append("file", blob, `cover.${blob.type.split("/")[1] ?? "jpg"}`);
      return apiForm<{ book: BookRow }>(`/api/books/${id}/cover`, form).then((r) => r.book);
    },
    onSuccess: (book) => upsertBook(qc, book),
  });
}

export function useCreateBookNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { book_id: string; quote: string; thought: string; page: string }) =>
      api<{ note: BookNoteRow; book: BookRow | null }>("/api/book-notes", { method: "POST", body }),
    onSuccess: ({ note, book }) => {
      qc.setQueryData<BookNoteRow[]>(qk.bookNotes, (list) => (list ? [note, ...list] : [note]));
      if (book) upsertBook(qc, book);
    },
  });
}

export function useUpdateBookNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; quote?: string; thought?: string; page?: string }) =>
      api<{ note: BookNoteRow }>(`/api/book-notes/${id}`, { method: "PATCH", body }).then((r) => r.note),
    onMutate: async ({ id, ...patch }) => {
      await qc.cancelQueries({ queryKey: qk.bookNotes });
      const prev = qc.getQueryData<BookNoteRow[]>(qk.bookNotes);
      qc.setQueryData<BookNoteRow[]>(qk.bookNotes, (list) => list?.map((n) => (n.id === id ? { ...n, ...patch } : n)));
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(qk.bookNotes, ctx.prev),
    onSuccess: (note) =>
      qc.setQueryData<BookNoteRow[]>(qk.bookNotes, (list) => list?.map((n) => (n.id === note.id ? note : n))),
  });
}

export function useDeleteBookNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/book-notes/${id}`, { method: "DELETE" }),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: qk.bookNotes });
      const prev = qc.getQueryData<BookNoteRow[]>(qk.bookNotes);
      qc.setQueryData<BookNoteRow[]>(qk.bookNotes, (list) => list?.filter((n) => n.id !== id));
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(qk.bookNotes, ctx.prev),
  });
}

/** AI 인사이트 정리 요청을 앱 전체에서 보기 위한 키 (정리 중에 화면을 떠났다 와도 진행 상태가 보이게) */
export const BOOK_INSIGHT_KEY = ["books", "insight"] as const;

/** AI 인사이트 정리 (20~60초). 화면을 떠나도 끝나면 캐시에 저장된다 */
export function useGenerateBookInsight() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: BOOK_INSIGHT_KEY,
    mutationFn: (id: string) =>
      api<{ book: BookRow }>(`/api/books/${id}/insight`, { method: "POST" }).then((r) => r.book),
    onSuccess: (book) => upsertBook(qc, book),
  });
}

/** 지금 정리 중인 책 id 들 */
export function useBookInsightPending(): Set<string> {
  const ids = useMutationState({
    filters: { mutationKey: BOOK_INSIGHT_KEY, status: "pending" },
    select: (m) => m.state.variables as string,
  });
  return React.useMemo(() => new Set(ids), [ids]);
}

import type { ReportMetrics } from "@/lib/report-metrics";
import type { GuidelineReviewItem } from "@/lib/guidelines";
import type { TagKind, PeriodKey, AiMode } from "./constants";

export type EntryMode = "free" | "dialogue";

export interface EntryRow {
  id: string;
  user_id: string;
  entry_date: string; // yyyy-MM-dd
  mode: EntryMode;
  content: string;
  ai_reply: string | null;
  ai_mode: AiMode | null;
  /** 생각이 떠오른 시각. null 이면 작성 시각(created_at)으로 본다 */
  occurred_at: string | null;
  /** 담긴 폴더 (기록 목록). null 이면 어디에도 없음 */
  folder_id: string | null;
  /** AI 핵심 요약. 아직 없으면(지난 기록) null */
  summary: EntrySummary | null;
  created_at: string;
  updated_at: string;
}

/** 기록 핵심 요약: 다시 볼 때 무슨 내용이었는지 떠오르게 하는 제목 한 줄과 요점 1~3개 */
export interface EntrySummary {
  title: string;
  points: string[];
}

/** POST /api/entries/summaries — 요약이 없는 지난 기록을 몇 개씩 요약한 결과 */
export interface SummaryBackfillResponse {
  /** 이번에 요약한 기록 (클라이언트 캐시에 바로 넣는다) */
  done: { id: string; summary: EntrySummary }[];
  /** 아직 요약이 없는 기록 수 */
  pending: number;
}

/** 기록 목록 폴더 */
export interface EntryFolderRow {
  id: string;
  user_id: string;
  name: string;
  created_at: string;
}

export interface EntryTagRow {
  id: string;
  entry_id: string;
  user_id: string;
  kind: TagKind;
  value: string;
  source: "user" | "ai";
  created_at: string;
}

export interface EntryWithTags extends EntryRow {
  entry_tags: EntryTagRow[];
}

export type HabitPeriod = "week" | "month" | "year";

export interface HabitRow {
  id: string;
  user_id: string;
  name: string;
  started_at: string;
  active: boolean;
  /** 해야 하는 요일 (0=일 … 6=토). 횟수 활동이면 쓰지 않는다 */
  weekdays: number[];
  /** 횟수 활동: 기간마다 target 번 (주 2회 · 월 1회). 둘 다 null 이면 요일 활동 */
  period: HabitPeriod | null;
  target: number | null;
  /** 보여 주는 순서 (작을수록 위) */
  sort_order: number;
  emoji: string | null;
  created_at: string;
}

export interface HabitCheckRow {
  id: string;
  habit_id: string;
  user_id: string;
  entry_date: string;
  done: boolean;
  /** 못 했어요로 체크한 날 (done 과 함께 true 일 수 없다). 지속률 셈은 done 만 본다 */
  missed: boolean;
  /** 체크하고 남긴 한 줄 메모 (체크를 풀어도 남아 있다가 다시 체크하면 돌아온다) */
  note: string | null;
  /** 메모를 마지막으로 고친 때 */
  noted_at: string | null;
}

export interface ReportRow {
  id: string;
  user_id: string;
  period_key: PeriodKey;
  period_start: string;
  period_end: string;
  mode: string;
  content_json: ReportContent;
  model: string;
  entry_count: number;
  created_at: string;
}

export interface ReportEvidenceRow {
  id: string;
  report_id: string;
  entry_id: string;
  section: string;
  quote: string;
}

/* ───────── 리포트 구조 (OpenAI 구조화 출력과 1:1) ───────── */

export interface Evidence {
  /** 서버에서 ref → entry_id 로 치환 */
  entry_id: string;
  date: string;
  quote: string;
}

export interface ReportSection {
  summary: string;
  bullets: string[];
  evidence: Evidence[];
}

/** 권하는/피해야 할 행동 한 줄. guideline_id: 쌓인 지침을 다듬은 것이면 그 지침 (새 행동이면 null, 예전 리포트에는 없음) */
export interface ReportAction {
  action: string;
  why: string;
  guideline_id?: string | null;
}

export interface ReportContent {
  headline: string;
  emotion_trend: ReportSection;
  stress_map: ReportSection & {
    top_stressors: { name: string; count: number; when: string }[];
  };
  coping: ReportSection;
  self_view: ReportSection & {
    positive_quotes: Evidence[];
    negative_quotes: Evidence[];
  };
  happiness_conditions: ReportSection & {
    happy: Evidence[];
    unhappy: Evidence[];
    happy_common: string;
    unhappy_common: string;
  };
  persistence: ReportSection & {
    sustained: { name: string; note: string }[];
    dropped: { name: string; note: string }[];
    counterexamples: string[];
  };
  next_step: {
    experiment: string;
    why: string;
    how_to_measure: string;
    /** 권하는 행동 / 피해야 할 행동 (이전 리포트에는 없음) */
    recommended?: ReportAction[];
    avoid?: ReportAction[];
  };
  /** 쌓인 행동 지침 점검 (지침을 넣어 만든 리포트에만, docs/behavior-guidelines.md) */
  guideline_review?: GuidelineReviewItem[];
  /** 요일·시간대 패턴 (이전 리포트에는 없음) */
  time_patterns?: ReportSection & {
    items: { when: string; pattern: string; tone: "good" | "bad" | "neutral" }[];
  };
  /** 할 일 돌아보기 (그 기간에 할 일을 쓴 리포트에만, docs/todo.md) */
  todo_review?: ReportTodoReview | null;
  change_points: { date: string; description: string }[];
  comparison_with_previous: string | null;
  /** 생성 시점에 태그로 계산한 흐름·요일·시간대 지표 (이전 리포트에는 없음) */
  metrics?: ReportMetrics;
}

export interface ReportTodoReview {
  summary: string;
  bullets: string[];
  went_well: { name: string; note: string }[];
  stuck: { name: string; note: string }[];
}

/* ───────── 할 일 돌아보기 (AI) ───────── */

export interface TodoInsightContent {
  headline: string;
  /** todos: 근거가 된 할 일 제목 */
  patterns: { text: string; todos: string[] }[];
  try_next: string;
}

export interface TodoInsightRow {
  user_id: string;
  content_json: TodoInsightContent;
  model: string;
  todo_count: number;
  source_sig: string;
  created_at: string;
}

export type TodoInsightResponse =
  | { status: "ok"; insight: TodoInsightRow; stale: boolean }
  | { status: "few"; min: number; count: number }
  | { status: "none"; count: number }
  | { status: "no_ai" };

/* ───────── 태깅 결과 ───────── */

export interface TagSuggestion {
  emotions: string[];
  intensity: number;
  events: string[];
  stressor: string | null;
  energy: number;
  stress_level: number;
  self_view_positive: string[];
  self_view_negative: string[];
  reply: string;
}

/* ───────── 어제의 나 (아침 브리핑) ───────── */

export interface BriefItem {
  /** 짧은 한 줄 */
  title: string;
  /** 기록 본문에서 그대로 인용한 구절 (원문에 없으면 null) */
  quote: string | null;
  entry_id: string | null;
}

export interface BriefContent {
  summary: string;
  joys: BriefItem[];
  stresses: BriefItem[];
  healings: BriefItem[];
  tip: string;
  /** 아래는 AI 가 아니라 태그·체크에서 계산 */
  emotions: string[];
  stress_level: number | null;
  energy: number | null;
  habits_done: string[];
  habits_total: number;
}

export interface DailyBriefRow {
  id: string;
  user_id: string;
  target_date: string;
  content_json: BriefContent;
  model: string;
  entry_count: number;
  source_updated_at: string;
  created_at: string;
}

/** GET /api/briefs 응답 */
export type BriefResponse =
  | { status: "ok"; target_date: string; entry_ids: string[]; brief: DailyBriefRow }
  /** OPENAI 키가 없어 만들 수 없음 */
  | { status: "no_ai"; target_date: string; entry_ids: string[] }
  /** 오늘 이전 기록이 없음 */
  | { status: "none" };

/* ───────── 오늘의 나 (docs/today-message.md) ───────── */

export interface TodayItem {
  /** 언제 (예: "수요일 저녁", "점심 뒤") */
  when: string;
  action: string;
  /** 왜 오늘 이것인지: 기록에서 확인된 사실과 숫자 한 문장 */
  why: string;
  /** 원문에 글자 그대로 있는 인용만 */
  evidence: Evidence[];
  /** 쌓인 행동 지침과 같은 행동이면 그 지침 */
  guideline_id: string | null;
}

export interface TodayContent {
  headline: string;
  /** 오늘(요일·시간대)에 반복된 패턴 */
  pattern: string;
  cautions: TodayItem[];
  recommendations: TodayItem[];
  /** 최근 "오늘의 나" 제안을 실천했거나 놓친 흔적 (없으면 null) */
  follow_up: string | null;
  /** 아래는 코드가 계산: 무엇을 근거로 읽었는지 */
  weekday: number;
  basis: { from: string; to: string; entries: number; same_weekday: number };
}

export interface TodayMessageRow {
  id: string;
  user_id: string;
  target_date: string;
  content_json: TodayContent;
  model: string;
  entry_count: number;
  created_at: string;
}

/** GET·POST /api/today 응답 */
export type TodayResponse =
  | { status: "ok"; message: TodayMessageRow }
  /** 기록이 적어 패턴을 말하기 어렵다 */
  | { status: "few"; count: number; min: number }
  | { status: "no_ai" };

/* ───────── 중국어 학습 ───────── */

export interface ZhSegment {
  hanzi: string;
  pinyin: string;
  /** 이 단어의 한국어 뜻. 문장부호는 빈 문자열 */
  ko: string;
}

export interface ZhTranslationRow {
  id: string;
  phrase_id: string;
  user_id: string;
  level: import("./constants").ZhLevel;
  hanzi: string;
  pinyin: string;
  segments: ZhSegment[];
  note: string | null;
  /** 문장별 외우기용 짝. null 이면 아직 나누지 않음 */
  pairs: ZhPair[] | null;
  model: string;
  created_at: string;
}

/** 한국어 한 문장 ↔ 중국어 한 문장. from/to 는 segments 인덱스 (to 미포함) */
export interface ZhPair {
  ko: string;
  from: number;
  to: number;
}

/** 다듬기: 업그레이드한 한국어 글 */
export interface KoPolish {
  polished: string;
  changed: boolean;
  /** 무엇이 좋아졌는지 짧게 (최대 3) */
  notes: string[];
}

/** 셀프 대화 다듬기: 보낸 마디와 같은 순서 · 같은 개수 */
export interface DialoguePolish {
  lines: string[];
  changed: boolean;
  notes: string[];
}

/** 내가 쓴 중국어 첨삭 결과 */
export interface ZhFeedback {
  /** 선생님이 이해한 뜻 */
  meaning_ko: string;
  /** 내 글에 그대로 있는 구절만 (화면에서 그 자리를 칠한다) */
  corrections: HskEssayCorrection[];
  /** 중국 사람이라면 이렇게 썼을 글 (2026-12-27 전 첨삭은 최소한으로 고친 글) */
  corrected: string;
  pinyin: string;
  segments: ZhSegment[];
  /** 2026-12-27 전 첨삭에만 있다. 이제는 corrected 가 그 역할을 하므로 늘 null */
  natural: { hanzi: string; pinyin: string; note_ko: string } | null;
  good: Array<{ quote: string; note_ko: string }>;
  comment_ko: string;
  /** 지난 글까지 합쳐 두 번 이상 되풀이된 실수 (2026-12-26 전 첨삭에는 없다) */
  patterns?: ZhMistakePattern[];
  /** 외워 두면 이 실수를 줄여 줄 문장 구조 · 숙어 · 단어 (2026-12-26 전 첨삭에는 없다) */
  study?: ZhStudyPick[];
}

export interface ZhMistakePattern {
  title_ko: string;
  /** 다음에 스스로 피하는 법 */
  tip_ko: string;
  /** 이번 글에서 고친 곳 */
  now: Array<{ original: string; corrected: string }>;
  /** 지난 글들에서 고친 곳 (최근 것부터) */
  past: Array<{ original: string; corrected: string }>;
}

export type ZhStudyKind = "structure" | "idiom" | "word";

export interface ZhStudyPick {
  kind: ZhStudyKind;
  /** 단어장에 넣을 중국어. 문장 구조면 그 구조로 만든 짧은 문장 */
  hanzi: string;
  pinyin: string;
  meaning_ko: string;
  /** 문장 구조의 틀 (예: 把 + 목적어 + 동사 + 결과). 숙어 · 단어면 "" */
  pattern: string;
  /** 왜 나에게 도움이 되는지 */
  why_ko: string;
  /** 숙어 · 단어를 쓴 짧은 문장. 문장 구조면 null */
  example: { hanzi: string; ko: string } | null;
}

export interface ZhWritingRow {
  id: string;
  user_id: string;
  body: string;
  /** 하고 싶었던 말 (한국어, 선택) */
  intent_ko: string | null;
  feedback: ZhFeedback;
  model: string;
  created_at: string;
}

export interface ZhPhraseRow {
  id: string;
  user_id: string;
  source_ko: string;
  favorite: boolean;
  created_at: string;
}

export interface ZhPhraseWithTranslations extends ZhPhraseRow {
  zh_translations: ZhTranslationRow[];
}

export interface ZhExample {
  hanzi: string;
  pinyin: string;
  ko: string;
}

/** 드래그한 중국어 바로 풀기 (저장하지 않는다) */
export interface ZhLookup {
  text: string;
  /** 문맥 속 읽기 */
  pinyin: string;
  /** 단어 · 성어면 품사, 구 · 문장이면 "" */
  part_of_speech: string;
  /** 문맥 속 뜻 (구 · 문장이면 해석) */
  meaning: string;
  /** 그 말이 들어 있는 문장의 해석. 문맥이 없으면 "" */
  sentence_ko: string;
}

export interface ZhVocabRow {
  id: string;
  user_id: string;
  kind: import("./constants").ZhVocabKind;
  input: string;
  hanzi: string;
  pinyin: string;
  part_of_speech: string;
  meaning: string;
  explanation: string;
  examples: ZhExample[];
  segments: ZhSegment[];
  source_translation_id: string | null;
  model: string | null;
  /** 0 외우지 않음·외우는 중, 1~6 외움(복습 단계), 7 완전히 외움 */
  stage: number;
  /** 다음 복습 날짜 (yyyy-MM-dd) */
  due_on: string | null;
  review_count: number;
  last_reviewed_at: string | null;
  /** 단어 시험에서 틀린 횟수 ("모르겠어요" 포함). 맞혀도 줄지 않는다 */
  wrong_count: number;
  last_wrong_at: string | null;
  created_at: string;
}

/* ───────── 감정 요인 (대시보드 · 시간에 따른 나) ───────── */

/** 요인 사전: 사용자마다 "같은 것"을 한 이름으로 묶는다 */
export interface FactorEntityRow {
  id: string;
  user_id: string;
  kind: import("./constants").FactorKind;
  name: string;
  /** AI가 본 다른 표현들 */
  aliases: string[];
  hidden: boolean;
  merged_into: string | null;
  created_at: string;
}

/** 기록 하나 · 감정 하나 · 요인 하나 */
export interface EntryFactorRow {
  id: string;
  user_id: string;
  entry_id: string;
  entity_id: string;
  emotion: string;
  /** 이 기록에서의 구체적 표현 */
  label: string;
  /** 본문에서 글자 그대로 인용 (서버 검증을 통과한 것만) */
  quote: string;
  created_at: string;
}

/** GET /api/entry-factors 응답 */
export interface EntryFactorsResponse {
  factors: EntryFactorRow[];
  entities: FactorEntityRow[];
  /** 아직 요인을 뽑지 않았거나 뽑은 뒤 바뀐 기록 수 */
  pending: number;
  aiAvailable: boolean;
}

/** POST /api/entry-factors/backfill 응답 */
export interface BackfillResponse {
  processed: number;
  pending: number;
  failed: number;
}

export type PeriodKind = "week" | "month";

/** 주·월 이야기 (AI). 인용은 서버가 [Q번호] → 실제 요인 인용으로 바꾼다 */
export interface PeriodInsightContent {
  overview: string;
  emotions: { emotion: string; line: string }[];
  findings: { text: string; evidence: Evidence[] }[];
}

export interface PeriodInsightRow {
  id: string;
  user_id: string;
  period: PeriodKind;
  period_start: string;
  content_json: PeriodInsightContent;
  model: string;
  entry_count: number;
  source_sig: string;
  created_at: string;
}

/** GET·POST /api/period-insights 응답 */
export type PeriodInsightResponse =
  /** stale: 이야기를 쓴 뒤로 그 기간 요인이 바뀜 */
  | { status: "ok"; insight: PeriodInsightRow; stale: boolean }
  | { status: "none" }
  /** 기록이 적어 이야기를 쓰지 않음 */
  | { status: "few"; min: number; count: number }
  | { status: "no_ai" };

/* ───────── 활동 메모 ───────── */

/** 메모 돌아보기 근거: 입력의 [N번호]를 서버가 실제 메모로 바꾼다 (정리한 때의 글 그대로) */
export interface NoteEvidence {
  habit_id: string;
  date: string;
  note: string;
}

/** 메모 돌아보기 (AI) */
export interface HabitNoteInsightContent {
  /** 메모 전체가 말해 주는 것 한두 문장 */
  headline: string;
  /** 이 활동(들)에서 얻고 있는 것 */
  gains: string[];
  /** 자주 보이는 흐름: 잘 될 때 · 힘들 때 · 되풀이되는 말 */
  patterns: { text: string; evidence: NoteEvidence[] }[];
  /** 처음 메모와 요즘 메모가 달라진 점 (뚜렷할 때만) */
  shift: string | null;
}

export interface HabitNoteInsightRow {
  id: string;
  user_id: string;
  /** "all" 또는 활동 id */
  scope: string;
  habit_id: string | null;
  content_json: HabitNoteInsightContent;
  model: string;
  note_count: number;
  source_sig: string;
  created_at: string;
}

/** GET·POST /api/habit-notes/insight 응답 */
export type HabitNoteInsightResponse =
  /** stale: 정리한 뒤로 메모가 바뀜. fresh: 그 뒤로 남기거나 고친 메모 수 */
  | { status: "ok"; insight: HabitNoteInsightRow; stale: boolean; fresh: number }
  | { status: "none"; count: number }
  /** 메모가 적어 정리하지 않음 */
  | { status: "few"; min: number; count: number }
  | { status: "no_ai" };

/* ───────── HSK 독해 ───────── */

/**
 * 문항 유형
 * 독해
 * - 1부분 빈칸: 실사 호응 / 유의어 구별 / 성어 / 접속어·부사(논리) / 문장(5급 문장 채우기: 빈칸마다 보기 문장 4개)
 * - 2부분: 문장 (6급 문장 고르기) / 순서 (5급 단락 배열: 빈칸 = n번째 자리)
 * - 3부분 독해 이해: 5급 육하원칙 / 특정 세부 사항 / 일치·불일치 / 중심 내용 / 의미 파악,
 *   6급 세부 정보 / 태도·심경 추론 / 종합 추론 / 밑줄 친 말의 뜻
 * 듣기
 * - 1부분 대화: 장소·위치 / 직업·신분·관계 / 행동 / 특정 명사·명사구 / (긴 대화의 둘째 문항) 세부 상황
 * - 2부분 단문: 육하원칙 / 일치·불일치 / 중심 내용 / 의미 파악
 */
export type HskBlankKind =
  | "collocation"
  | "synonym"
  | "idiom"
  | "connective"
  | "sentence"
  | "order"
  | "wh"
  | "detail"
  | "match"
  | "main"
  | "attitude"
  | "inference"
  | "meaning"
  | "place"
  | "identity"
  | "action"
  | "noun";

export type HskSection = "reading" | "listening" | "writing" | "speaking";

/** 2부분 공용 보기 (6급 문장 A~F · 5급 단락 A~E) */
export interface HskChoice {
  text: string;
  /** 어느 빈칸의 어떤 단서와 이어지는지, 남는 보기면 왜 어디에도 안 맞는지 (한국어) */
  note: string;
  /** 5급 단락 배열: 앞뒤 단락과 이어 주는 말 (본문 그대로, 채점 화면에서 칠한다) */
  keywords?: string[];
}

export interface HskBlank {
  no: number;
  kind: HskBlankKind;
  /** 보기 4개 */
  options: string[];
  /** 정답 보기 번호 (0~3) */
  answer: number;
  /** 왜 정답인지 (한국어) */
  explanation: string;
  /** 보기별 뜻과 맞고 틀린 이유 (한국어, options 와 같은 순서) */
  option_notes: string[];
  /** 3부분 · 듣기: 문항 줄기 (질문 또는 "对于…，…：" 같은 완성형). 듣기는 음성으로만 듣고 채점 뒤에 보인다 */
  stem?: string;
  /** 3부분 · 듣기: 정답 근거가 되는 본문(대본) 문장 (그대로 인용) */
  evidence?: string;
}

/** 듣기 대본의 말하는 사람 */
export type HskSpeaker = "男" | "女";

export interface HskListenLine {
  speaker: HskSpeaker;
  text: string;
}

/** 듣기 한 묶음: 1부분 대화 하나(짧은 대화 1문항 · 긴 대화 2문항) 또는 2부분 단문 하나(3문항) */
export interface HskListenGroup {
  /** 이 묶음이 맡은 문항 번호 */
  nos: number[];
  /** 문항이 둘 이상일 때 처음에 읽는 안내 ("第5到6题，请听下面一段对话。"), 아니면 "" */
  intro: string;
  lines: HskListenLine[];
  /** 문장별 해석 (lines 와 같은 순서) */
  ko: string[];
  /** 2부분: 글의 종류 (이야기 · 실용문 · 설명문 · 논설문) */
  genre?: string;
}

export interface HskListenScript {
  groups: HskListenGroup[];
  /** 말하는 사람 → 합성 음성 (旁 = 안내 · 질문을 읽는 사람) */
  voices: Record<HskSpeaker | "旁", string>;
  tts_model: string;
}

/* ───────── HSK 쓰기 ───────── */

/** 쓰기 유형 (교재): 1부분 목표 · 선의 / 뜻밖의 문제, 2부분 경험 · 인물 / 견해 */
export type HskWritingType = "goal" | "trouble" | "experience" | "opinion";

/** 활용 표현 (교재 STEP 1) */
export interface HskWritingExpr {
  zh: string;
  pinyin: string;
  ko: string;
}

/** 어휘 */
export interface HskWritingWord {
  hanzi: string;
  pinyin: string;
  /** 품사 한 글자 (명 · 동 · 형 · 부 …) */
  pos: string;
  ko: string;
}

/** 아웃라인 한 칸 (교재 STEP 2): 그림 1~4 또는 도입 · 전개 · 마무리 */
export interface HskWritingStep {
  label: string;
  /** 이 칸에 쓸 내용 (한국어, 활용 표현을 괄호로) */
  ko: string;
  /** 모범답안의 이 부분 (이어 붙이면 모범답안 전체) */
  zh: string;
}

/** 빠짐없이 써야(말해야) 할 것: 그림 · 사진마다의 내용, 제시문 · 질문이 요구한 것, 들은 지문의 핵심. 채점의 내용 기준 */
export interface HskWritingPoint {
  label: string;
  ko: string;
  /** 말하기 1부분: 이 핵심이 나온 지문 부분 (중국어) */
  zh?: string;
}

/** 쓰기 · 말하기(타이핑)가 함께 쓰는 문제 모양: 채점 화면 · 지문 공부가 읽는 부분 */
export interface HskComposeTask {
  /** 중국어 제시문 · 지시문 · 질문 */
  prompt: string;
  prompt_ko: string;
  /** 쓰기: 不少于 N 字. 말하기: 답변 시간을 채울 권장 분량 */
  min_chars: number;
  points: HskWritingPoint[];
  /** 그림 한 장 (Storage hsk-images): 쓰기 1부분 네 칸(2×2) · 말하기 2부분 사진 세 장(위아래로 셋) */
  image: { path: string; model: string; checked: boolean } | null;
  expressions: HskWritingExpr[];
  outline: HskWritingStep[];
  model_answer: string;
  model_answer_ko: string;
  words: HskWritingWord[];
  /** 목록에서 알아볼 한 구절 (한국어) */
  gist_ko: string;
  /** 모범답안이 고른 소재 (교재 STEP 1 '소재 정하기') */
  subject_ko?: string;
}

export interface HskWritingTask extends HskComposeTask {
  kind: "picture" | "topic";
  type: HskWritingType;
}

/* ───────── HSK 말하기 (타이핑으로 답하기) ───────── */

/** 말하기 유형 (교재): 1부분 이야기 / 의견 주장 / 설명, 2부분 시간의 흐름 / 사건 중심, 3부분 의견·경험 / 찬반·선택 / 가정 */
export type HskSpeakingType = "story" | "argue" | "explain" | "sequence" | "event" | "view" | "choice" | "suppose";

export interface HskSpeakingTask extends HskComposeTask {
  kind: "retell" | "picture" | "question";
  type: HskSpeakingType;
  /** 준비 시간 · 답변 시간 (초, 교재 기준) */
  prep_sec: number;
  answer_sec: number;
  /** 1부분: 들려준 글의 제목 구절 (刚才我听到的是关于___的文章) */
  title_zh?: string;
  /** 2부분: 모범답변의 주인공 이름 */
  hero_zh?: string;
}

/** 고친 곳 하나: original 은 내 글에 그대로 있는 말 */
export interface HskEssayCorrection {
  original: string;
  corrected: string;
  kind: "grammar" | "word" | "expression" | "punctuation" | "typo";
  reason_ko: string;
}

export interface HskEssayGrading {
  /** 내용 40 · 구성 20 · 어휘 · 문법 30 · 분량 10 */
  scores: { content: number; structure: number; language: number; length: number };
  comments: { content: string; structure: string; language: string };
  summary_ko: string;
  /** points 와 같은 순서: 빠짐없이 썼는지 */
  points: Array<{ label: string; status: "full" | "partial" | "missing"; note_ko: string }>;
  corrections: HskEssayCorrection[];
  good: Array<{ quote: string; note_ko: string }>;
  /** 내 글을 최소한으로 고친 교정본 */
  revised: string;
}

export interface HskEssayRow {
  id: string;
  set_id: string;
  mode: "first" | "retry";
  body: string;
  chars: number;
  duration_sec: number | null;
  used_hint: boolean;
  /** 말하기: 준비 시간에 쓴 메모 · 준비에 쓴 시간(초) · 음성을 다시 들은 횟수 */
  memo?: string | null;
  prep_sec?: number | null;
  replays?: number;
  score: number;
  grading: HskEssayGrading;
  model: string | null;
  created_at: string;
}

export type HskEssayWithSet = HskEssayRow & { hsk_sets: HskSetRow };

export interface HskWritingSummary {
  pools: Record<string, number>;
  stats: { essays: number; average: number | null; best: number | null };
  recent: HskEssayWithSet[];
}

export interface HskSetRow {
  id: string;
  user_id: string;
  /** 독해 · 듣기 (기존 세트는 모두 독해) */
  section: HskSection;
  level: number;
  part: number;
  topic: string;
  title: string;
  /** {{1}} … {{n}} 으로 빈칸을 표시한 지문. 듣기는 대본 전체 ("男：…" 한 줄씩, 묶음 사이는 빈 줄) */
  passage: string;
  blanks: HskBlank[];
  /** 2부분: 빈칸들이 함께 쓰는 보기 6개. 1부분은 null */
  choices: HskChoice[] | null;
  /** 듣기: 대본과 음성 설정. 독해는 null */
  script: HskListenScript | null;
  /** 쓰기: 제시문 · 그림 · 모범답안. 그 밖은 null */
  writing?: HskWritingTask | null;
  /** 말하기: 지시문 · 질문 · 사진 · 모범답변 (1부분 지문은 passage, 음성은 script). 그 밖은 null */
  speaking?: HskSpeakingTask | null;
  translation_ko: string;
  status: "active" | "reported";
  origin: "pool" | "similar";
  focus_words: string[];
  model: string | null;
  served_at: string | null;
  created_at: string;
}

/** 지문 공부하기: 문장 하나 (from/to 는 정답을 채운 지문 안 위치, hskStudyText 기준) */
export interface HskStudySentence {
  from: number;
  to: number;
  /** 단어마다 병음 · 뜻 (문장부호도 한 조각) */
  segments: ZhSegment[];
  /** 문장 해석 (한국어) */
  ko: string;
}

export interface HskStudyRow {
  set_id: string;
  user_id: string;
  sentences: HskStudySentence[];
  model: string;
  created_at: string;
}

export interface HskAttemptRow {
  id: string;
  set_id: string;
  mode: "first" | "retry";
  /** 빈칸 번호(문자열) → 고른 보기 번호 */
  selected: Record<string, number>;
  correct: number;
  total: number;
  duration_sec: number | null;
  created_at: string;
}

/** 최근 푼 세트: 그 세트를 마지막으로 푼 기록 + 모두 몇 번 풀었는지 */
export type HskRecentSet = HskAttemptRow & { hsk_sets: HskSetRow; tries: number };

export interface HskSummary {
  /** 부분별로 아직 안 꺼낸 세트 수 */
  pools: Record<string, number>;
  stats: { sets: number; correct: number; total: number };
  recent: HskRecentSet[];
}

export interface HskGraded {
  no: number;
  selected: number;
  answer: number;
  correct: boolean;
}

/* ───────── 도서관 ───────── */

export type BookStatus = "want" | "reading" | "done";

/** AI 인사이트 정리의 한 항목. 구절은 내가 남긴 글을 그대로 붙인다 */
export interface BookInsightItem {
  note_id: string;
  quote: string;
  page: string;
  /** 핵심 한 줄 */
  title: string;
  /** 이 구절에서 얻은 생각 (내 생각·독후감 근거) */
  insight: string;
  /** 삶에 옮길 점. 없으면 빈 문자열 */
  apply: string;
}

export interface BookInsight {
  /** 이 책이 나에게 남긴 것 한 문장 */
  headline: string;
  insights: BookInsightItem[];
  themes: string[];
  /** 앞으로 붙들고 갈 질문 */
  question: string;
}

export interface BookRow {
  id: string;
  user_id: string;
  title: string;
  author: string;
  status: BookStatus;
  started_on: string | null;
  finished_on: string | null;
  cover_path: string | null;
  review: string;
  review_updated_at: string | null;
  insight: BookInsight | null;
  insight_at: string | null;
  insight_model: string | null;
  created_at: string;
  updated_at: string;
}

export interface BookNoteRow {
  id: string;
  user_id: string;
  book_id: string;
  quote: string;
  thought: string;
  page: string;
  created_at: string;
  updated_at: string;
}

/* ───────── 꿈 만다라트 ───────── */

/** 실천 칸 종류: 방향(세지 않음) · 반복(지속활동) · 한 번 · 숫자 */
export type DreamCellKind = "note" | "habit" | "task" | "number";
/** 숫자 칸 세는 법: 누적(더함) · 현재값(마지막 값) */
export type DreamMeasure = "sum" | "latest";

export interface DreamBoardRow {
  id: string;
  user_id: string;
  /** 가운데 한 문장 */
  dream: string;
  note: string | null;
  started_on: string;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DreamCategoryRow {
  id: string;
  board_id: string;
  user_id: string;
  /** 0~7, 왼쪽 위부터 시계 방향 */
  position: number;
  name: string;
  emoji: string | null;
  /** 팔레트 키 (lib/dream-colors) */
  color: string | null;
  /** 이 영역에서 되고 싶은 모습 */
  vision: string | null;
  archived_at: string | null;
  created_at: string;
}

export interface DreamCellRow {
  id: string;
  category_id: string;
  user_id: string;
  position: number;
  title: string;
  kind: DreamCellKind;
  /** 왜 하는지 */
  note: string | null;
  habit_id: string | null;
  due_on: string | null;
  done_on: string | null;
  unit: string | null;
  start_value: number | null;
  target_value: number | null;
  measure: DreamMeasure | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DreamLogRow {
  id: string;
  cell_id: string;
  user_id: string;
  log_date: string;
  value: number | null;
  note: string | null;
  created_at: string;
}

/** 이달 이야기 (AI). 인용은 감정 요인에서 이미 원문 검증한 것만 */
export interface DreamStory {
  overview: string;
  highlights: { text: string; evidence: Evidence[] }[];
}

export interface DreamReviewRow {
  id: string;
  user_id: string;
  board_id: string;
  period: PeriodKind;
  period_start: string;
  focus_cell_ids: string[];
  /** 월: 카테고리 id → 1~10 */
  scores: Record<string, number>;
  /** 월: 카테고리 id → 한 줄 */
  notes: Record<string, string>;
  note: string | null;
  story: DreamStory | null;
  story_model: string | null;
  story_sig: string | null;
  created_at: string;
  updated_at: string;
}

export interface DreamCellFactorRow {
  cell_id: string;
  entity_id: string;
  user_id: string;
  created_at: string;
}

/** GET /api/dream: 쓰는 판 하나와 그 판의 모든 것 (보관한 칸 포함) */
export interface DreamData {
  board: DreamBoardRow | null;
  /** 보관한 옛 판들 (최근 순) */
  archivedBoards: DreamBoardRow[];
  categories: DreamCategoryRow[];
  cells: DreamCellRow[];
  logs: DreamLogRow[];
  reviews: DreamReviewRow[];
  cellFactors: DreamCellFactorRow[];
}

/** GET/POST /api/dream/story */
export type DreamStoryResponse =
  | { status: "ok"; review: DreamReviewRow; stale: boolean }
  /** 아직 쓰지 않음 */
  | { status: "none" }
  /** 움직임이 너무 적어 쓰지 않음 */
  | { status: "few"; min: number; count: number }
  | { status: "no_ai" };

/* ───────── 중국어 회화 (롤플레잉) ───────── */

export type TalkLevel = "beginner" | "intermediate" | "advanced";
export type TalkSource = "preset" | "custom" | "vocab";
export type TalkGender = "female" | "male";

/** 단어장 모드에서 써 볼 단어 (단어장 카드 그대로) */
export interface TalkWord {
  hanzi: string;
  pinyin: string;
  meaning: string;
}

export interface TalkScenario {
  title: string;
  /** 장면 설명 (한국어, 2~3문장) */
  setting: string;
  /** 상대 역할 (한국어, 예: 카페 바리스타) */
  ai_role: string;
  /** 내 역할 */
  user_role: string;
  /** 상대 목소리 */
  ai_gender: TalkGender;
  /** 미션 (한국어, 3개) */
  goals: string[];
  target_words: TalkWord[];
}

/** 미리 보는 표현 · 힌트 */
export interface TalkExpression {
  hanzi: string;
  pinyin: string;
  ko: string;
}

/** 대화 중 내 말을 더 자연스럽게 (접힌 채로 보인다) */
export interface TalkFix {
  hanzi: string;
  pinyin: string;
  /** 한국어 한 줄 이유 */
  note: string;
}

export interface TalkAiMessage {
  role: "ai";
  hanzi: string;
  pinyin: string;
  segments: ZhSegment[];
  /** 한국어 해석 */
  ko: string;
  at: string;
}

export interface TalkUserMessage {
  role: "user";
  text: string;
  fix: TalkFix | null;
  at: string;
}

export type TalkMessage = TalkAiMessage | TalkUserMessage;

export type TalkCorrectionKind = "grammar" | "word" | "natural" | "char";

export interface TalkCorrection {
  /** 내 말 번호 (0부터, 내 말만 센다) */
  turn: number;
  /** 내가 한 말 (저장된 글자) */
  original: string;
  hanzi: string;
  pinyin: string;
  why: string;
  kind: TalkCorrectionKind;
}

export interface TalkFeedback {
  summary: string;
  /** 1~5 */
  scores: { task: number; accuracy: number; fluency: number };
  /** 미션 순서대로 */
  goals: { done: boolean; note: string }[];
  strengths: string[];
  corrections: TalkCorrection[];
  expressions: (TalkExpression & { when: string })[];
  /** 지난 연습의 "다음에 집중할 것"을 이번에 어떻게 했는지. 없으면 "" */
  since_last: string;
  next_focus: string;
  model: string;
  created_at: string;
}

export interface TalkSessionRow {
  id: string;
  user_id: string;
  level: TalkLevel;
  source: TalkSource;
  preset_id: string | null;
  scenario: TalkScenario;
  expressions: TalkExpression[];
  messages: TalkMessage[];
  goals_done: number[];
  user_turns: number;
  hints_used: number;
  status: "active" | "ended";
  feedback: TalkFeedback | null;
  model: string | null;
  created_at: string;
  updated_at: string;
  ended_at: string | null;
}

/** 목록용 (대화·표현 제외) */
export type TalkSessionSummary = Omit<TalkSessionRow, "messages" | "expressions">;

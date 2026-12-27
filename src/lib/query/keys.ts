/**
 * React Query 키.
 *
 * 화면마다 따로 요청하지 않고, 리소스별로 "한 번 받아 모든 화면이 나눠 쓰는" 구조입니다.
 * - entries: 전체 기록(태그 포함). 대시보드·목록·리포트 기간별 개수가 모두 여기서 파생
 * - reports: 리포트 목록(본문 포함). 상세·대시보드 최신 리포트·변화 구간이 여기서 파생
 * - habitChecks: 최근 30일 체크. 기록 화면의 "오늘" 체크도 여기서 파생
 * - books / bookNotes: 도서관 전체. 서재·구절 모음·독후감·책 상세가 모두 여기서 파생
 * - dream: 꿈 만다라트 판 전체. 만다라트·진척·돌아보기·카테고리 상세가 모두 여기서 파생 (체크는 habitChecks 1년치)
 */
export const qk = {
  me: ["me"] as const,
  settings: ["settings"] as const,
  entries: ["entries"] as const,
  entry: (id: string) => ["entries", "detail", id] as const,
  semantic: (q: string) => ["entries", "semantic", q] as const,
  /** 기록 목록 폴더 */
  entryFolders: ["entry-folders"] as const,
  habits: ["habits"] as const,
  habitChecks: (from: string, to: string) => ["habit-checks", from, to] as const,
  /** 활동 메모: 체크하고 남긴 메모 전체 (모아 보기) */
  habitNotes: ["habit-notes"] as const,
  /** 메모 돌아보기 (AI): "all" 또는 활동 id 별 */
  habitNoteInsight: (scope: string) => ["habit-note-insight", scope] as const,
  /** 오늘 할 일: 안 끝낸 것 + 최근 8주 (쓰기 화면 · 지속 활동의 "할 일") */
  todos: ["todos"] as const,
  /** 할 일 돌아보기 (AI) */
  todoInsight: ["todo-insight"] as const,
  reports: ["reports"] as const,
  report: (id: string) => ["reports", "detail", id] as const,
  /** 쌓이는 행동 지침: 지침 · 리포트별 판단 · 반영한 리포트 (리포트를 만들거나 지우면 다시 받는다) */
  guidelines: ["guidelines"] as const,
  /** 어제의 나: 기기 기준 오늘 날짜별 */
  brief: (today: string) => ["brief", today] as const,
  /** 오늘의 나: 기기 기준 오늘 날짜별 */
  today: (today: string) => ["today", today] as const,
  /** 주간 감정 요인 분석: 주의 월요일별 */
  /** 중국어 학습: 번역한 문장 전체(난이도별 번역 포함) */
  chinese: ["chinese"] as const,
  /** 번역 하나의 문장별 짝 (다시 번역하면 같은 id 라 만든 시각까지 키에 넣는다) */
  zhPairs: (translationId: string, version: string) => ["chinese", "pairs", translationId, version] as const,
  /** 내가 쓴 중국어 첨삭 */
  zhWritings: ["zh-writings"] as const,
  /** 중국어 단어장 */
  zhVocab: ["zh-vocab"] as const,
  /** 드래그한 중국어 바로 풀기 (글 + 문맥마다) */
  zhLookup: (text: string, context: string | null) => ["zh-lookup", text, context ?? ""] as const,
  /** 중국어 회화: 연습 목록 (대화 제외) */
  talk: ["talk"] as const,
  /** 연습 하나 (대화 포함) */
  talkSession: (id: string) => ["talk", "session", id] as const,
  /** HSK 독해: 급수별 첫 화면 요약 (풀·정답률·최근 세트) */
  /** 독해는 예전 키 그대로, 듣기는 영역을 붙인다 */
  hsk: (level: number, section: "reading" | "listening" | "writing" | "speaking" = "reading") =>
    section === "reading" ? (["hsk", level] as const) : (["hsk", section, level] as const),
  /** HSK 지문 공부하기: 문장별 병음 · 해석 (세트마다) */
  hskStudy: (setId: string) => ["hsk", "study", setId] as const,
  /** 최근 30일 스트레스·평온 요인 분석: 기기 기준 오늘별 */
  /** 감정 요인 전체 + 요인 사전 (대시보드 주·월 인사이트가 모두 여기서 파생) */
  entryFactors: ["entry-factors"] as const,
  /** 주·월 이야기 (AI): 기간 종류·시작일별 */
  periodInsight: (period: string, start: string) => ["period-insight", period, start] as const,
  /** 도서관: 내 책 전체 (독후감·AI 정리 포함) */
  books: ["books"] as const,
  /** 도서관: 모든 책의 구절과 생각 */
  bookNotes: ["book-notes"] as const,
  /** 꿈 만다라트: 쓰는 판과 그 판의 카테고리·칸·기록·돌아보기 */
  dream: ["dream"] as const,
  /** 보관한 옛 판 하나 */
  dreamBoard: (id: string) => ["dream-board", id] as const,
  /** 이달 이야기 (AI): 월의 1일별 */
  dreamStory: (boardId: string, month: string) => ["dream-story", boardId, month] as const,
  /** 고양시 현재 날씨 */
  weather: ["weather"] as const,
};

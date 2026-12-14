/** 기획안 태그 체계. 처음부터 많이 만들지 않는다. */

export const EMOTIONS = [
  "기쁨",
  "평온",
  "불안",
  "무기력",
  "분노",
  "슬픔",
] as const;
export type Emotion = (typeof EMOTIONS)[number];

export const EMOTION_META: Record<
  Emotion,
  { color: string; token: string; polarity: "positive" | "negative" | "neutral" }
> = {
  기쁨: { color: "var(--joy)", token: "joy", polarity: "positive" },
  평온: { color: "var(--calm)", token: "calm", polarity: "positive" },
  불안: { color: "var(--anxiety)", token: "anxiety", polarity: "negative" },
  무기력: { color: "var(--lethargy)", token: "lethargy", polarity: "negative" },
  분노: { color: "var(--anger)", token: "anger", polarity: "negative" },
  슬픔: { color: "var(--sadness)", token: "sadness", polarity: "negative" },
};

/**
 * 감정 요인 종류: 기록마다 "무엇 때문에 그 감정을 느꼈는지"를 이 중 하나로 나눈다.
 * 화면에 보일 순서이기도 하다.
 */
export const FACTOR_KINDS = ["person", "situation", "activity", "place", "thought", "body"] as const;
export type FactorKind = (typeof FACTOR_KINDS)[number];
export const FACTOR_KIND_LABEL: Record<FactorKind, string> = {
  person: "사람",
  situation: "상황",
  activity: "활동",
  place: "장소",
  thought: "생각",
  body: "몸 상태",
};

/** 스택·범례용 감정 순서. 인접 색이 색각 이상에서도 구분되도록 검증된 순서. */
export const EMOTION_CHART_ORDER: Emotion[] = ["분노", "슬픔", "기쁨", "불안", "평온", "무기력"];

/**
 * 사건 유형: 기록에서 "무슨 일"이 있었는지 나눈다. 화면에 보일 순서이기도 하다.
 * AI 태그 제안도 이 목록 안에서, EVENT_HINT 의 뜻에 맞춰 고른다 (src/lib/ai/prompts.ts).
 * 예전 값(일 · 관계 · 건강 · 돈 · 가족 · 성취 · 실패)은 지난 기록에 남아 있으니 이름을 바꾸지 않는다.
 */
export const EVENT_TYPES = [
  "일",
  "진로",
  "공부",
  "돈",
  "관계",
  "가족",
  "건강",
  "운동",
  "수면",
  "식사",
  "생활",
  "휴식",
  "취미",
  "습관",
  "자기 성찰",
  "성취",
  "실패",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/** 사건 유형의 뜻 (칩에 마우스를 올리면 보이고, AI 가 고를 때 기준이 된다) */
export const EVENT_HINT: Record<EventType, string> = {
  일: "직장 업무 · 동료 · 상사 · 근무",
  진로: "이직 · 취업 · 직업 고민 · 앞으로의 커리어",
  공부: "시험 · 자격증 · 어학 · 강의처럼 배우는 일",
  돈: "지출 · 수입 · 저축 · 투자 · 경제적인 걱정",
  관계: "친구 · 연인 · 지인 · 동료와의 만남과 갈등 (가족 제외)",
  가족: "부모 · 형제 · 배우자 · 아이 등 가족과의 일",
  건강: "몸 상태 · 통증 · 병원 · 컨디션",
  운동: "운동한 일 · 운동을 미룬 일",
  수면: "잠 · 기상 · 수면의 질 · 피로",
  식사: "먹은 것 · 식습관 · 요리 · 과식이나 끼니 거르기",
  생활: "집안일 · 장보기 · 이사 · 행정처럼 생활을 꾸리는 일",
  휴식: "쉼 · 여가 · 나들이 · 여행",
  취미: "만들기 · 글쓰기 · 독서 · 게임처럼 좋아서 하는 일",
  습관: "루틴 · 절제 · 미루기 · 휴대폰이나 영상 보는 시간",
  "자기 성찰": "나를 돌아보는 생각 · 가치관 · 자존감 · 다짐",
  성취: "무언가를 해내거나 끝낸 뚜렷한 일",
  실패: "뜻대로 안 됐거나 해내지 못한 일",
};

/** 고르는 화면에서 묶어 보여 주는 단위 */
export const EVENT_GROUPS: { label: string; types: EventType[] }[] = [
  { label: "일·배움", types: ["일", "진로", "공부", "돈"] },
  { label: "사람", types: ["관계", "가족"] },
  { label: "몸", types: ["건강", "운동", "수면", "식사"] },
  { label: "생활", types: ["생활", "휴식", "취미", "습관"] },
  { label: "나", types: ["자기 성찰", "성취", "실패"] },
];

export const TAG_KINDS = [
  "emotion",
  "intensity",
  "event",
  "stressor",
  "energy",
  "stress_level",
  "self_view_positive",
  "self_view_negative",
] as const;
export type TagKind = (typeof TAG_KINDS)[number];

export const TAG_KIND_LABEL: Record<TagKind, string> = {
  emotion: "감정",
  intensity: "감정 강도",
  event: "사건 유형",
  stressor: "스트레스 원인",
  energy: "에너지",
  stress_level: "스트레스 정도",
  self_view_positive: "긍정적 자기 평가",
  self_view_negative: "부정적 자기 평가",
};

/** entries.ai_mode 컬럼 값. 새 기록은 항상 comfort(공감), 나머지는 예전 기록에만 남아 있다 */
export const AI_MODES = ["comfort", "organize", "analyze", "coach"] as const;
export type AiMode = (typeof AI_MODES)[number];
export const PERIODS = [
  { key: "7d", label: "최근 7일", days: 7 },
  { key: "30d", label: "최근 30일", days: 30 },
  { key: "all", label: "전체", days: null },
] as const;
export type PeriodKey = (typeof PERIODS)[number]["key"];

/** 리포트 생성 최소 기록 수. 이보다 적으면 "아직 말할 수 없다" */
export const MIN_ENTRIES_FOR_REPORT = 7;


/**
 * 위기 대응 연락처.
 * 출시 시점에 최신 정보로 다시 확인해야 합니다. (2026-11 기준)
 */
export const CRISIS_RESOURCES = [
  {
    name: "자살예방상담전화",
    number: "109",
    note: "24시간, 전국 공통",
  },
  {
    name: "정신건강위기상담전화",
    number: "1577-0199",
    note: "24시간",
  },
  {
    name: "응급 상황",
    number: "112 / 119",
    note: "지금 바로 위험하다면",
  },
] as const;

export type UserSettings = {
  /** 저장 직후 AI 공감 말투 1(부드럽게) ~ 3(솔직하게) */
  comfort_directness: 1 | 2 | 3;
  /** 분석 모드 냉정함 1(따뜻하게) ~ 3(냉정하게) */
  analysis_coldness: 1 | 2 | 3;
  default_mode: "free" | "dialogue";
  display_name: string | null;
  /** 하루 첫 방문 때 "어제의 나" 브리핑을 자동으로 띄울지 */
  morning_brief: boolean;
  /** 하루 첫 방문 때 "오늘의 나" (오늘 주의할 것 · 해 볼 것)를 자동으로 띄울지 */
  today_message: boolean;
};

export const DEFAULT_SETTINGS: UserSettings = {
  comfort_directness: 2,
  analysis_coldness: 2,
  default_mode: "free",
  display_name: null,
  morning_brief: true,
  today_message: true,
};

/* ───────── 중국어 학습 ───────── */

export const ZH_LEVELS = ["easy", "conversation", "native"] as const;
export type ZhLevel = (typeof ZH_LEVELS)[number];

export const ZH_LEVEL_META: Record<ZhLevel, { label: string; description: string }> = {
  easy: { label: "쉬운 버전", description: "HSK 1~3급 어휘, 짧고 기본 어순" },
  conversation: { label: "대화 버전", description: "실제 일상 회화체, 자연스러운 어기조사" },
  native: { label: "원어민 버전", description: "관용 표현과 요즘 말투까지" },
};

/** 한 번에 번역할 수 있는 한국어 최대 길이 */
export const ZH_MAX_INPUT = 500;

export const ZH_VOCAB_KINDS = ["word", "idiom", "sentence"] as const;
export type ZhVocabKind = (typeof ZH_VOCAB_KINDS)[number];
export const ZH_VOCAB_KIND_LABEL: Record<ZhVocabKind, string> = {
  word: "단어",
  idiom: "숙어",
  sentence: "문장",
};
/** 단어장에 직접 입력할 수 있는 최대 길이 */
export const ZH_VOCAB_MAX_INPUT = 120;

/* ───────── 활동 요일 ───────── */

/** 화면에 보일 순서 (월요일부터). 값은 Date.getDay 번호 0=일 … 6=토 */
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
export const WEEKDAY_LABEL = ["일", "월", "화", "수", "목", "금", "토"] as const;
export const ALL_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

/* ───────── 날씨 ───────── */

export const WEATHER_LOCATION = {
  name: "고양시",
  latitude: 37.6584,
  longitude: 126.832,
} as const;

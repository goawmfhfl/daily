import type { HskSpeakingType } from "@/lib/types";

/*
 * HSK 말하기 (HSK 3.0 5급 기준, 해커스 교재 유형) — 서버(출제 · 채점)와 화면이 함께 쓰는 정의.
 * 녹음 대신 타이핑으로 답한다: 시험의 흐름(듣기 · 준비 · 답변 시간)은 그대로 두고, 답은 중국어로 쳐서 낸다.
 *
 * 1부분 듣고 나의 말로 설명하기: 30~40초 음성을 한 번 듣고, 준비 시간 없이 1분 30초 동안 (시험에서 2문제)
 *   유형 01 이야기 지문 / 유형 02 의견 주장 지문 / 유형 03 설명 지문
 * 2부분 사진 보고 말하기: 사진 세 장을 보고 하나의 이야기로. 준비 3분(메모 가능), 답변 2분 (1문제)
 *   유형 01 시간의 흐름에 따라 전개되는 상황 / 유형 02 사건을 중심으로 전개되는 상황
 * 3부분 질문에 대답하기: 문제지의 질문을 읽고. 준비 3분 30초(메모 가능), 답변 2분 30초 (2문제)
 *   유형 01 의견 · 경험을 묻는 질문 / 유형 02 찬반 · 선택을 묻는 질문 / 유형 03 상황을 가정하여 묻는 질문
 *
 * 세트는 hsk_sets 풀(section = 'speaking', 한 세트 = 한 문제), topic 칸에 유형 이름.
 * 낸 답과 채점은 쓰기와 같은 hsk_essays (준비 메모 · 준비 시간 · 다시 들은 횟수까지).
 */

export const HSK_SPEAK_LEVELS: readonly number[] = [5];

export const HSK_SPEAK_PARTS = {
  1: {
    label: "듣고 나의 말로 설명하기",
    short: "1부분",
    /** 좁은 화면의 부분 탭 이름 (한 줄에 들어가게) */
    tab: "듣고 말하기",
    desc: "30~40초 음성을 한 번 듣고, 기억한 내용을 나의 말로",
    /** 준비 시간(초). 1부분은 음성이 끝나면 바로 답한다 */
    prepSec: 0,
    /** 답변 시간(초) */
    answerSec: 90,
    /** 권장 분량(자): 이만큼은 말해야 답변 시간을 얼추 채운다. 분량 점수 기준 */
    minChars: 100,
    /** 실제 시험 문제 수 */
    perExam: 2,
  },
  2: {
    label: "사진 보고 말하기",
    short: "2부분",
    tab: "사진 말하기",
    desc: "세 장의 사진을 보고 하나의 이야기로",
    prepSec: 180,
    answerSec: 120,
    minChars: 140,
    perExam: 1,
  },
  3: {
    label: "질문에 대답하기",
    short: "3부분",
    tab: "질문 답하기",
    desc: "질문을 읽고 나의 의견과 이유를",
    prepSec: 210,
    answerSec: 150,
    minChars: 180,
    perExam: 2,
  },
} as const;
export type HskSpeakPart = keyof typeof HSK_SPEAK_PARTS;
export const HSK_SPEAK_PART_LIST = [1, 2, 3] as const;

export const hskSpeakPartMeta = (part: number) => HSK_SPEAK_PARTS[part as HskSpeakPart] ?? HSK_SPEAK_PARTS[1];

export interface HskSpeakTypeMeta {
  part: HskSpeakPart;
  /** 고르는 칩 · hsk_sets.topic 에 두는 이름 */
  label: string;
  /** 교재 유형 번호와 이름 */
  book: string;
  /** 출제 지시 (한국어) */
  brief: string;
}

export const HSK_SPEAK_TYPES: Record<HskSpeakingType, HskSpeakTypeMeta> = {
  story: {
    part: 1,
    label: "이야기",
    book: "유형 01 이야기 지문",
    brief:
      "등장인물을 중심으로 전개되는 이야기. 주로 有一天 / 有人 / 有个… / 一个人… 으로 시작한다. 주인공의 일화가 긍정적으로 변하고 성장하는 이야기(고향으로 돌아가 새 일을 찾은 청년 등)이거나, 일상의 에피소드에서 편견 · 어리석음을 깨닫고 삶의 지혜를 일깨우는 교훈적인 이야기. 일화만 묘사하고 끝나도 되고, 교훈으로 마무리해도 된다.",
  },
  argue: {
    part: 1,
    label: "의견 주장",
    book: "유형 02 의견 주장 지문",
    brief:
      "어떤 현상이나 견해에 대해 화자가 자기 의견을 주장하는 글. 주로 삶 · 성공 또는 교육에 관한 것. 흔한 생각을 먼저 소개한 뒤(经常听到… / 很多人认为…) 화자의 주장과 그 이유를 말한다. 주장은 도입부나 마지막에 분명히 나온다.",
  },
  explain: {
    part: 1,
    label: "설명",
    book: "유형 03 설명 지문",
    brief:
      "어떤 현상이나 대상에 대해 객관적인 사실을 설명하는 글. 현대 사회에서 이슈가 되는 현상(고개 숙이고 휴대폰 보기 등)이나 일상생활에서 알아 두면 좋은 지식 · 정보. 설명 대상이 처음에 분명히 나오고, 관련 세부 사항이 이어진다.",
  },
  sequence: {
    part: 2,
    label: "시간의 흐름",
    book: "유형 01 시간의 흐름에 따라 전개되는 상황",
    brief:
      "여행 · 쇼핑 · 시험 · 집 구하기처럼 일상에서 흔히 겪는 일의 전반적인 과정이 시간 순서대로 이어지는 사진. 장소가 달라지거나 행동이 이어지며 자연스럽게 상황이 전개된다 (집을 보러 감 → 계약서에 서명 → 열쇠를 받음).",
  },
  event: {
    part: 2,
    label: "사건 중심",
    book: "유형 02 사건을 중심으로 전개되는 상황",
    brief:
      "예상하지 못한 문제나 어려움이 생기고, 주변 사람의 도움이나 스스로의 노력으로 해결해 좋은 결과로 이어지는 사진 (길을 잃은 외국인 → 길을 알려 줌 → 감사 인사). 문제 발생 → 해결 과정 → 결과의 기승전결이 분명하고, 주인공의 감정이 부정에서 긍정으로 바뀐다.",
  },
  view: {
    part: 3,
    label: "의견·경험",
    book: "유형 01 의견 · 경험을 묻는 질문",
    brief:
      "사회 이슈 · 가치관 · 직무 능력 같은 주제에 대한 자기 의견과 그 이유를 묻거나(你认为…应该具备哪些能力？为什么？), 특정 경험과 그때의 느낌을 묻는 질문(你经历过的最有挑战的一件事是什么？当时你有什么感受？). 정답이 정해져 있지 않다.",
  },
  choice: {
    part: 3,
    label: "찬반·선택",
    book: "유형 02 찬반 · 선택을 묻는 질문",
    brief:
      "특정 주제에 대해 찬성 · 반대 입장을 밝히거나(有人认为…，你是否同意这个观点？), 두 가지 선택지 중 하나를 골라(…还是…？) 그 이유를 설명하게 하는 질문. 사회 이슈나 격언(学无止境 · 只要努力就一定会成功)도 나온다.",
  },
  suppose: {
    part: 3,
    label: "가정",
    book: "유형 03 상황을 가정하여 묻는 질문",
    brief:
      "'만약 ~라면' 또는 '~을 할 때'처럼 특정 상황을 가정해 어떤 선택이나 계획을 할지 묻는 질문 (如果你可以拥有一种超能力，你希望是什么？ / 如果突然有了很多钱 / 如果可以回到过去 / 如果能见到一位名人).",
  },
};

export const speakTypesOf = (part: number) =>
  (Object.keys(HSK_SPEAK_TYPES) as HskSpeakingType[]).filter((t) => HSK_SPEAK_TYPES[t].part === part);

/** hsk_sets.topic(유형 이름) → 유형 (같은 부분 안에서) */
export const speakTypeByLabel = (label: string | null | undefined, part?: number): HskSpeakingType | null =>
  (Object.keys(HSK_SPEAK_TYPES) as HskSpeakingType[]).find(
    (t) => HSK_SPEAK_TYPES[t].label === label && (part === undefined || HSK_SPEAK_TYPES[t].part === part),
  ) ?? null;

/* ───────── 말로 하면 얼마나 ───────── */

/** 5급 수험생이 차분히 말하는 속도 (1초에 약 2자). 교재 모범답변도 답변 시간에 이 속도로 맞춰져 있다 */
export const SPEAK_CHARS_PER_SEC = 2;

/** 이 글자 수를 말로 하면 몇 초쯤 */
export const spokenSec = (chars: number) => Math.round(chars / SPEAK_CHARS_PER_SEC);

/* ───────── 답변 틀 (교재 STEP 2) ───────── */

export interface SpeakFrameLine {
  label: string;
  zh: string;
  ko: string;
}

/** 부분 · 유형마다 교재가 권하는 답변 틀. 내용을 알려 주지 않는 뼈대라 언제 봐도 기록에 남기지 않는다 */
export function speakFrame(part: number, type?: HskSpeakingType | null): { lines: SpeakFrameLine[]; tips: string[] } {
  if (part === 1) {
    return {
      lines: [
        { label: "도입부", zh: "刚才我听到的是关于______的文章。", ko: "제가 방금 들은 것은 ~과 관련된 글입니다." },
        { label: "중간 부분", zh: "下面我来复述具体内容。……", ko: "이어서 제가 구체적인 내용을 설명해 보겠습니다. (기억한 핵심을 차례로)" },
        { label: "마무리", zh: "以上是我所听到的关于______的文章。", ko: "이상 제가 들은 ~과 관련된 글입니다." },
      ],
      tips: [
        "모든 세부를 외우려 하지 말고 핵심 위주로 기억해요.",
        "이야기는 흐름과 인물 이름을 정확히, 의견 주장은 화자의 주장을, 설명은 설명 대상과 세부 사항을 기억해요.",
        "직접 화법은 간접 화법으로 바꿔 말해요.",
      ],
    };
  }
  if (part === 2) {
    return {
      lines: [
        { label: "사진 ①", zh: "上个周末，小王在……", ko: "시간과 장소를 말하며 시작해요." },
        { label: "사진 ②", zh: "……后，他们……，然后……", ko: "장소 · 행동이 바뀌는 것을 연결어로 이어요." },
        { label: "사진 ③", zh: "最后，……，小王感到非常高兴。", ko: "주인공의 감정을 말하며 마무리해요." },
      ],
      tips: [
        "사진 속 한 사람을 주인공으로 정하고, 小王 · 小李처럼 말하기 쉬운 이름을 붙여요.",
        type === "event"
          ? "문제 발생 → 해결 과정 → 결과를 인과관계에 맞게, 감정은 부정에서 긍정으로 바뀌게."
          : "시간 · 장소의 변화를 분명히 말하고, 사진마다 상황에 맞는 동사와 목적어를 써요.",
      ],
    };
  }
  const opinion =
    type === "choice"
      ? { zh: "我同意这个观点。我认为……", ko: "저는 이 관점에 동의합니다. 저는 ~라고 생각합니다." }
      : type === "suppose"
        ? { zh: "如果我可以……，我会选择……", ko: "만약 ~할 수 있다면, 저는 ~을 선택할 것입니다." }
        : { zh: "我认为……", ko: "저는 ~라고 생각합니다." };
  return {
    lines: [
      { label: "의견", ...opinion },
      { label: "이유 1 · 근거", zh: "第一，……。具体来说，……。这样才能……。", ko: "첫째, ~. 구체적으로 말하자면 ~. 이렇게 해야만 ~." },
      { label: "이유 2 · 근거", zh: "第二，……。如果……，就……。", ko: "둘째, ~. 만약 ~라면 ~." },
      { label: "이유 3 · 근거", zh: "第三，……。", ko: "셋째, ~." },
      { label: "마무리", zh: "综上所述，我认为……。", ko: "앞서 말한 것을 종합하면, 저는 ~라고 생각합니다." },
    ],
    tips:
      type === "choice"
        ? ["반대 입장의 단점보다 내가 고른 입장의 장점을 근거로.", "경제성 · 효율성 같은 실질적인 이점을 근거로 들면 타당해져요."]
        : type === "suppose"
          ? ["나 혼자보다 가족 · 친구 · 사회와 관련된 근거가 객관적이에요.", "단순한 상상보다 지금의 현실적인 문제 · 바람을 담아요."]
          : ["한 관점에서만 말하지 말고 여러 측면에서 근거를 들어요.", "경험은 구체적으로 묘사해 생생하게."],
  };
}

/* ───────── 채점 ───────── */

export const SPEAK_CRITERIA = [
  { key: "content", label: "내용", max: 40, hint: "들은 내용 · 사진 · 질문에 맞게 빠짐없이" },
  { key: "structure", label: "구성", max: 20, hint: "답변 틀 · 흐름 · 연결어" },
  { key: "language", label: "어휘·문법", max: 30, hint: "정확성 · 5급다운 표현" },
  { key: "length", label: "분량", max: 10, hint: "답변 시간을 채울 만큼" },
] as const;

/** 답하는 중인 것 (기기에 임시 저장, 제출하면 지운다) */
export const speakDraftKey = (setId: string) => `daily:hsk-speak:${setId}`;

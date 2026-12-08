import type { TalkGender, TalkLevel, TalkSessionRow, TalkUserMessage } from "@/lib/types";

/** 중국어 회화 롤플레잉: 서버·화면이 함께 쓰는 값 */

export const TALK_LEVELS = ["beginner", "intermediate", "advanced"] as const satisfies readonly TalkLevel[];

export const TALK_LEVEL_META: Record<TalkLevel, { label: string; hsk: string; description: string }> = {
  beginner: { label: "입문", hsk: "HSK 1–2", description: "짧고 쉬운 문장으로 천천히 주고받아요" },
  intermediate: { label: "중급", hsk: "HSK 3–4", description: "일상 회화에서 쓰는 말투와 표현으로" },
  advanced: { label: "고급", hsk: "HSK 5–6", description: "원어민이 실제로 말하듯 자연스럽게" },
};

/** 한 번의 연습에서 내가 말할 수 있는 횟수 */
export const TALK_MAX_TURNS = 30;
/** 피드백을 받으려면 적어도 이만큼 말해야 한다 */
export const TALK_MIN_TURNS_FOR_FEEDBACK = 2;
/** 내 말 한 번의 글자 수 */
export const TALK_TEXT_MAX = 300;
/** 녹음 한 번의 길이 (초) */
export const TALK_RECORD_MAX_SEC = 60;
/** 원하는 상황을 직접 쓸 때 */
export const TALK_THEME_MAX = 120;

/** 상대 성별 → 합성 음성 */
export function talkVoice(gender: TalkGender) {
  return gender === "male" ? "cedar" : "marin";
}

const HAN = /\p{Script=Han}/gu;
export const hanCount = (s: string) => s.match(HAN)?.length ?? 0;

export const userMessages = (s: Pick<TalkSessionRow, "messages">) =>
  s.messages.filter((m): m is TalkUserMessage => m.role === "user");

export interface TalkStats {
  turns: number;
  voice: number;
  /** 내 말 한 번의 평균 한자 수 */
  avgChars: number;
  hints: number;
  /** 첫 말부터 마지막 말까지 (분, 최소 1) */
  minutes: number;
  /** 단어장 모드: 실제로 말한 단어 */
  usedWords: string[];
}

export function talkStats(s: Pick<TalkSessionRow, "messages" | "hints_used" | "scenario">): TalkStats {
  const mine = userMessages(s);
  const chars = mine.reduce((n, m) => n + hanCount(m.text), 0);
  const first = mine[0]?.at;
  const last = s.messages.at(-1)?.at;
  const minutes = first && last ? Math.max(1, Math.round((Date.parse(last) - Date.parse(first)) / 60000)) : 0;
  const said = mine.map((m) => m.text).join(" ");
  return {
    turns: mine.length,
    voice: mine.filter((m) => m.via === "voice").length,
    avgChars: mine.length ? Math.round(chars / mine.length) : 0,
    hints: s.hints_used,
    minutes,
    usedWords: (s.scenario.target_words ?? []).filter((w) => said.includes(w.hanzi)).map((w) => w.hanzi),
  };
}

/** 세 점수의 평균 (목록 표시용, 소수 한 자리) */
export function talkScore(s: Pick<TalkSessionRow, "feedback">) {
  const sc = s.feedback?.scores;
  if (!sc) return null;
  return Math.round(((sc.task + sc.accuracy + sc.fluency) / 3) * 10) / 10;
}

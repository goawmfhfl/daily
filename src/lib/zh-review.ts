import { addDaysKey } from "@/lib/utils";

/**
 * 단어장 복습 규칙 (서버·클라이언트가 같은 함수로 계산해 낙관적 업데이트와 결과가 같다).
 * 단어 시험에서 맞히면(know) 다음 복습 날짜로, 틀리면(miss) '틀린 단어'로 가고 틀린 횟수가 하나 는다.
 * 틀린 단어는 외우는 중과 따로 모여 있다가, 시험에서 맞히면 다음 복습 단계(내일)로 넘어간다.
 * 카드에서 직접 "외웠어요 / 아직 · 다시 외우기(again)"를 눌러도 같은 규칙을 쓰지만, 스스로 고른 거라 틀린 횟수는 세지 않는다.
 */

/** 외움 단계별 다음 복습까지의 일수. stage 1 → 1일 … stage 6 → 90일 */
export const REVIEW_INTERVALS = [1, 3, 7, 14, 30, 90] as const;
export const MASTERED_STAGE = 7;

export type ReviewAction = "know" | "again" | "miss" | "reset" | "master";
export const REVIEW_ACTIONS = ["know", "again", "miss", "reset", "master"] as const;

export interface ReviewFields {
  stage: number;
  due_on: string | null;
  review_count: number;
  last_reviewed_at: string | null;
  /** 단어 시험에서 틀린 횟수 (맞혀도 줄지 않는다) */
  wrong_count: number;
  last_wrong_at: string | null;
}

export function applyReview(cur: ReviewFields, action: ReviewAction, today: string, now = new Date()): ReviewFields {
  const at = now.toISOString();
  // 기기에 저장된 옛 목록에는 틀린 횟수가 없을 수 있다
  const wrong = { wrong_count: cur.wrong_count ?? 0, last_wrong_at: cur.last_wrong_at ?? null };
  switch (action) {
    case "know": {
      const stage = Math.min(cur.stage + 1, MASTERED_STAGE);
      return {
        stage,
        due_on: stage >= MASTERED_STAGE ? null : addDaysKey(today, REVIEW_INTERVALS[stage - 1]),
        review_count: cur.review_count + 1,
        last_reviewed_at: at,
        ...wrong,
      };
    }
    case "again":
      // 처음 단계로. 외우는 중 묶음에 남아 다시 시험에 나온다
      return { stage: 0, due_on: today, review_count: cur.review_count + 1, last_reviewed_at: at, ...wrong };
    case "miss":
      // 시험에서 틀림: 처음 단계로 돌리고 틀린 횟수를 남긴다. 마지막 결과가 틀림이라 '틀린 단어'가 된다
      return {
        stage: 0,
        due_on: today,
        review_count: cur.review_count + 1,
        last_reviewed_at: at,
        wrong_count: wrong.wrong_count + 1,
        last_wrong_at: at,
      };
    case "master":
      return { stage: MASTERED_STAGE, due_on: null, review_count: cur.review_count, last_reviewed_at: at, ...wrong };
    case "reset":
      return { stage: 0, due_on: null, review_count: 0, last_reviewed_at: null, wrong_count: 0, last_wrong_at: null };
  }
}

/**
 * 외우기 시작: 외우지 않음 → 외우는 중. 카드 하나에서 누르는 again 과 같은 값
 * (처음 단계, 오늘 복습, 한 번 본 것으로). 여러 개를 한 번에 옮길 때 서버·기기가 같이 쓴다.
 */
export function startFields(today: string, now = new Date()) {
  return { stage: 0, due_on: today, review_count: 1, last_reviewed_at: now.toISOString() };
}

/** 틀린 횟수 (기기에 저장된 옛 목록엔 없을 수 있어 0으로) */
export function wrongCount(v: Pick<ReviewFields, "wrong_count">) {
  return v.wrong_count ?? 0;
}

/** 이번이 몇 번째로 틀린 건지 (1번째는 "처음") */
export function wrongOrdinal(n: number) {
  return n <= 1 ? "처음 틀림" : `${n}번째 틀림`;
}

export type VocabStatus = "new" | "learning" | "wrong" | "due" | "scheduled" | "mastered";

/**
 * 시험에서 틀린 뒤로 아직 다시 맞히지 않은 단어인지.
 * miss 는 틀린 시각과 복습 시각을 같이 남기므로, 그 뒤에 맞히거나(know) 직접 옮기면(again·master)
 * 복습 시각이 더 늦어져 빠진다. (DB와 기기의 시각 표기가 달라도 되게 숫자로 비교)
 */
function isOpenWrong(v: ReviewFields) {
  if (!v.last_wrong_at || !v.last_reviewed_at) return false;
  return Date.parse(v.last_wrong_at) >= Date.parse(v.last_reviewed_at);
}

export function vocabStatus(v: ReviewFields, today: string): VocabStatus {
  if (v.stage >= MASTERED_STAGE) return "mastered";
  if (v.stage === 0) {
    if (isOpenWrong(v)) return "wrong";
    return v.review_count === 0 ? "new" : "learning";
  }
  return v.due_on && v.due_on <= today ? "due" : "scheduled";
}

export const STATUS_META: Record<VocabStatus, { label: string; short: string; tone: string; bar: string }> = {
  new: { label: "외우지 않음", short: "새 단어", tone: "bg-surface-2 text-muted", bar: "var(--fg-subtle)" },
  learning: { label: "외우는 중", short: "외우는 중", tone: "bg-warning-soft text-warning", bar: "var(--warning)" },
  wrong: { label: "틀린 단어", short: "틀린 단어", tone: "bg-danger-soft text-danger", bar: "var(--danger)" },
  due: { label: "복습할 때", short: "오늘 복습", tone: "bg-accent-soft text-accent", bar: "var(--accent)" },
  scheduled: { label: "외움", short: "외움", tone: "bg-success-soft text-success", bar: "var(--success)" },
  mastered: { label: "완전히 외움", short: "완전히 외움", tone: "bg-primary text-primary-foreground", bar: "var(--primary)" },
};

/** 오늘 외울(시험에 나오는) 상태인지. 외우지 않음은 '외우기 시작'으로 외우는 중에 옮겨야 들어온다 */
export function isStudyToday(status: VocabStatus) {
  return status === "learning" || status === "wrong" || status === "due";
}

export function intervalLabel(days: number) {
  if (days === 1) return "내일";
  if (days < 7) return `${days}일 뒤`;
  if (days < 30) return days % 7 === 0 ? `${days / 7}주 뒤` : `${days}일 뒤`;
  return `${Math.round(days / 30)}달 뒤`;
}

/** "외웠어요"를 누르면 언제 다시 나오는지 */
export function nextKnowLabel(stage: number) {
  const next = Math.min(stage + 1, MASTERED_STAGE);
  return next >= MASTERED_STAGE ? "완전히 외움" : intervalLabel(REVIEW_INTERVALS[next - 1]);
}

/** 예정된 복습 날짜까지 남은 말 */
export function dueLabel(dueOn: string | null, today: string) {
  if (!dueOn) return "";
  const days = Math.round((Date.parse(dueOn) - Date.parse(today)) / 86_400_000);
  if (days <= 0) return "오늘 복습";
  return `${intervalLabel(days)} 복습`;
}

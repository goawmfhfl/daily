import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { openai, MODELS, reasoning } from "@/lib/openai";
import { LISTEN_VOICES } from "@/lib/hsk-listening";
import { countChars } from "@/lib/hsk-writing";
import {
  HSK_SPEAK_PARTS,
  HSK_SPEAK_TYPES,
  speakTypeByLabel,
  speakTypesOf,
  spokenSec,
  type HskSpeakPart,
} from "@/lib/hsk-speaking";
import type { HskEssayGrading, HskSpeakingTask, HskSpeakingType } from "@/lib/types";
import { checkPanels, drawPanels, failedPanels, imageModel, panelsPrompt, type PanelCheck } from "./hsk-image";
import { ttsModel } from "./hsk-audio";
import { Expr, GradeSchema, Word, finishGrading, listProblem, pick, tidyExprs, tidyWords } from "./hsk-writing";
import type { BuiltSet } from "./hsk";

/*
 * HSK 말하기 출제 · 채점 (HSK 3.0 5급, 교재 유형 — src/lib/hsk-speaking.ts). 답은 타이핑으로 받는다.
 *
 * 1부분: 들려줄 글(칸마다 기억할 핵심) · 제목 구절 · 모범답변(刚才我听到的… 틀) → 음성은 듣기와 같은 길(script → hsk-audio)
 * 2부분: 이야기 설계(사진 세 장면 · 아웃라인 · 모범답변) → 사진 세 장(위아래 한 장) → 다른 눈으로 확인 (안 보이면 한 번 더)
 * 3부분: 질문 · 요구 · 의견-이유1~3-마무리 모범답변
 * 채점: 내용 40 · 구성 20 · 어휘 · 문법 30 (AI) + 분량 10 (말로 하면 답변 시간을 채울 만큼인지, 서버가)
 */

const TIME_BUDGET_MS = 230_000;

/** 지시문 (1 · 2부분). 3부분은 질문이 곧 지시문 */
const P1_PROMPT = { zh: "请认真听下面一段话，听完后用自己的话复述这段话的主要内容。", ko: "다음 음성을 잘 듣고, 들은 내용을 자신의 말로 설명하세요." };
const P2_PROMPT = { zh: "请仔细看下面三张图片，用这三张图片讲一个完整的故事。", ko: "아래 세 장의 사진을 보고, 하나의 이야기를 만들어 말하세요." };

/* ───────── 출제 ───────── */

const P1Schema = z.object({
  sentences: z.array(
    z.object({
      zh: z.string(),
      ko: z.string().describe("이 칸의 자연스러운 한국어 번역"),
      key_ko: z.string().describe("이 칸에서 기억할 핵심, 한국어 '~함' 체 한 문장"),
    }),
  ),
  title_zh: z.string(),
  title_ko: z.string(),
  middle_zh: z.string(),
  model_answer_ko: z.string(),
  expressions: z.array(Expr),
  words: z.array(Word),
  gist_ko: z.string(),
});
type P1 = z.infer<typeof P1Schema>;

const P2Schema = z.object({
  hero_zh: z.string(),
  characters_en: z.string(),
  setting_en: z.string(),
  panels: z.array(
    z.object({
      scene_ko: z.string(),
      draw_en: z.string(),
      outline_ko: z.string(),
      zh: z.string(),
    }),
  ),
  model_answer_ko: z.string(),
  expressions: z.array(Expr),
  words: z.array(Word),
  gist_ko: z.string(),
});
type P2 = z.infer<typeof P2Schema>;

const P3Schema = z.object({
  question: z.string(),
  question_ko: z.string(),
  requirements: z.array(z.string()),
  subject_ko: z.string(),
  outline: z.array(z.object({ ko: z.string(), zh: z.string() })),
  model_answer_ko: z.string(),
  expressions: z.array(Expr),
  words: z.array(Word),
  gist_ko: z.string(),
});
type P3 = z.infer<typeof P3Schema>;

const COMMON = `
[활용 표현 expressions: 5~7개]
- 이 문제에 답할 때 떠올리면 좋은 2~8자 표현 · 문형 (모범답변에 실제로 쓰인 것만). zh, pinyin (성조 부호, 단어 사이 띄어쓰기), ko (뜻, 짧게).

[어휘 words: 8~12개]
- 들려준 글(1부분) · 모범답변에 나오는 4~5급 수준 단어 (的 · 了 · 很 · 我们 같은 기초어는 빼고). hanzi, pinyin, pos (명 · 동 · 형 · 부 · 양 · 개 · 접 · 조동 중 하나), ko.

[그 밖]
- gist_ko: 이 문제를 한국어 한 구절로 (12~20자). 목록에서 알아보는 용도.
- 한자 · 병음 외에는 모두 한국어로 쓴다.
- 교재 · 기출 문제를 베끼지 말고 새로 만든다.

[급수 기준: HSK 3.0 5급 말하기]
- 모범답변은 5급 수험생이 시험장에서 말로 할 수 있는 답: 입에 붙는 익숙하고 정확한 말, 짧고 분명한 문장. 어렵고 드문 성어 · 딱딱한 서면어는 피한다.
- 5급다운 문형을 자연스럽게 (不仅…还… / 虽然…但是… / 只好 / 竟然 / 反而 / 终于 / 于是 / 如果…就… / 这样才能…).
`.trim();

function p1System() {
  return `
당신은 HSK 5급(HSK 3.0) 말하기 출제위원입니다. 한국어 화자를 위한 연습 문제를 새로 만듭니다.
형식: 말하기 1부분 '듣고 나의 말로 설명하기'. 한 사람이 읽는 30~40초 길이의 짧은 글을 한 번 듣고, 준비 시간 없이 기억한 내용을 자신의 말로 1분 30초 동안 설명하는 문제입니다.

[들려줄 글 sentences: 4~6칸]
- 칸을 이어 붙이면 한 단락의 글, 110~170자 (문장부호 포함). 보통 속도로 읽으면 30~40초.
- 칸마다 1~2문장 (zh). 교재 STEP 1 표처럼 칸 하나가 기억할 핵심 하나.
- ko: 그 칸의 자연스러운 한국어 번역.
- key_ko: 그 칸에서 기억할 핵심을 짧게 ('~함' 체). 예: 왕웨이는 아버지가 다쳐서 고향으로 돌아옴 / 사실 아이를 가르치기 어려운 것이 아니라 학부모가 아이를 이해하지 못하는 것임.
- 듣고 기억하기 좋은 글: 흐름이 분명하고, 숫자 · 고유명사는 적게 (나오면 쉬운 것). 주인공이 있으면 王伟 · 小李처럼 쉬운 이름.
- 유형 지시를 따른다. 일상생활과 밀접하고 공감할 수 있는 주제.

[제목 구절 title_zh]
- 모범답변 첫 문장 '刚才我听到的是关于___的文章。'의 빈칸에 들어갈 구절 (2~12자). 예: 一个人错过火车 / 教育孩子 / 手机. '关于' · '的文章'은 빼고.
- title_ko: 그 구절의 한국어 (예: 한 사람이 기차를 놓친 것).

[모범답변 중간 부분 middle_zh]
- "下面我来复述具体内容。"으로 시작해서, 들은 글의 핵심을 빠짐없이 순서대로 자신의 말로 다시 말한다. 80~150자.
- 원문을 통째로 베끼지 말고 조금 짧고 쉬운 말로 (교재처럼: 因为路上堵车，赶到火车站时火车已经开走了 → 因堵车而错过了火车). 직접 화법은 간접 화법으로.
- 들은 글에 없는 내용을 보태지 않는다.
- model_answer_ko: 모범답변 전체(刚才我听到的是关于…的文章。+ 중간 부분 + 以上是我所听到的关于…的文章。)의 한국어 번역. "제가 방금 들은 것은 …과 관련된 글입니다. 이어서 제가 구체적인 내용을 설명해 보겠습니다. … 이상 제가 들은 …과 관련된 글입니다." 꼴.

${COMMON}
`.trim();
}

function p2System() {
  return `
당신은 HSK 5급(HSK 3.0) 말하기 출제위원입니다. 한국어 화자를 위한 연습 문제를 새로 만듭니다.
형식: 말하기 2부분 '사진 보고 말하기'. 사진 세 장을 보고 하나의 이야기를 만들어 2분 동안 말하는 문제 (준비 3분, 메모 가능).

[이야기]
- 세 장면이 시간 순서로 이어지는 일상의 일. 유형 지시를 따른다.
- 사진만 보고도 무슨 일인지 알 수 있어야 한다: 장면마다 장소 · 인물의 행동 · 표정(감정)이 눈에 보이게. 글자 · 숫자 · 대사 없이 사진만으로 전달되는 일.
- 등장인물 1~3명. 특별한 지식이 필요한 장면은 피한다.

[사진 panels: 정확히 3개, 순서대로]
- scene_ko: 그 사진에 무엇이 찍혀 있는지 한국어 1~2문장 (장소, 인물, 행동, 표정). 채점할 때 '이 사진의 내용을 말했는지'의 기준.
- draw_en: 사진 생성용 영어 묘사 (실제 사진처럼). 이 사진의 구도, 인물의 행동 · 표정 · 몸짓, 소품, 장소. 핵심 행동이 한눈에 보이게.
- outline_ko: 교재 STEP 1 '답변 아웃라인'처럼 이 사진에서 말할 내용을 한국어로 ('~했음' 체, 1~2문장). 예: 샤오왕과 아내는 한 아파트에 집을 보러 갔음. 이 집의 거실은 크고 햇빛도 매우 잘 들었음.
- zh: 모범답변에서 이 사진을 말한 부분, 2~3문장.
characters_en: 등장인물마다 외모를 영어로 고정 (나이, 성별, 머리 모양, 옷 색). 모든 사진에서 같은 모습.
setting_en: 주된 장소 · 시간대를 영어로 짧게.

[모범답변]
- hero_zh: 사진 속 한 사람을 주인공으로, 小王 · 小李 · 小张처럼 말하기 쉬운 이름.
- 사진 ①의 첫 문장은 때와 장소로 시작한다 (上个周末，… / 昨天下午，… / 在客厅里…).
- 사진 ③은 주인공이 느낀 감정으로 마무리한다 (感到非常高兴 / 很满意 / 又兴奋又幸福).
- panels[].zh 를 이으면 모범답변 전체, 160~230자 (문장부호 포함). 연결어(…后 / 然后 / 于是 / 最后)로 흐름을 잇는다.
- model_answer_ko: 모범답변 전체의 한국어 번역.

${COMMON}
`.trim();
}

function p3System() {
  return `
당신은 HSK 5급(HSK 3.0) 말하기 출제위원입니다. 한국어 화자를 위한 연습 문제를 새로 만듭니다.
형식: 말하기 3부분 '질문에 대답하기'. 문제지에 쓰인 질문(음성 없음)을 읽고, 3분 30초 동안 준비(메모 가능)한 뒤 2분 30초 동안 대답하는 문제.

[질문 question]
- 중국어 1~2문장, 12~45자, 5급 수준. 유형 지시를 따른다. 예시 질문을 그대로 쓰지 않는다.
- 학습자가 자기 생각 · 경험으로 답할 수 있는 보편적인 주제. 정치 · 종교처럼 민감한 주제는 피한다.
- question_ko: 질문의 자연스러운 한국어 번역.

[요구 사항 requirements: 2~3개]
- 질문이 답하라고 한 것을 한국어 한 구절씩 (예: "팀 리더가 갖춰야 할 능력", "그렇게 생각하는 이유"). 채점할 때 '빠짐없이 답했는지'의 기준.

[모범답변 outline: 정확히 5칸] 교재 답변 템플릿 순서: 의견 → 이유 1 → 이유 2 → 이유 3 → 마무리
- 의견: 我认为… (찬반은 我同意这个观点。/ 我不同意这个观点。 뒤에 我认为…, 선택은 我会选择…, 가정은 如果我可以…，我希望…).
- 이유 칸: "第一，[이유]。具体来说，[근거]。这样才能…。" 처럼 이유 한 문장 + 구체적 근거 한두 문장. 第一 / 第二 / 第三.
- 마무리: 综上所述，我认为… (의견을 다시 정리).
- ko: 교재 STEP 1 아웃라인처럼 그 칸의 내용을 한국어로 ('~한다' 체). 이유 칸은 이유와 근거를 함께.
- zh: 그 칸의 모범답변.
- 다섯 칸을 이으면 240~340자 (문장부호 포함).
- subject_ko: 모범답변이 고른 입장 · 소재를 한국어 한 문장으로.
- model_answer_ko: 모범답변 전체의 한국어 번역 (칸마다 줄바꿈).

${COMMON}
`.trim();
}

/** 2부분 사진 이야기의 실마리 (유형별, 세트마다 하나) */
const P2_SEEDS: Record<"sequence" | "event", readonly string[]> = {
  sequence: [
    "집을 보고 계약하기", "짐을 꾸려 공항에서 비행기 타기", "옷 가게에서 옷을 고르고 사기", "시험 준비부터 합격까지", "장을 봐서 요리하기",
    "이사하는 날", "병원에서 진료받기", "은행에서 통장 만들기", "생일 파티 준비", "면접 보러 가기", "헬스장 등록하고 운동하기", "도서관에서 책 빌리기",
  ],
  event: [
    "길을 잃은 외국인에게 길 알려 주기", "자전거 타다 넘어졌지만 다시 도전해 성공", "처음 만든 음식이 실패했지만 다시 만들어 성공",
    "지갑을 잃어버렸다가 되찾기", "갑자기 비가 와서 우산을 함께 쓰기", "컴퓨터가 고장 나 친구가 고쳐 주기", "늦잠을 자서 뛰어갔지만 제시간에 도착",
    "무거운 짐을 든 할머니 돕기", "케이크를 떨어뜨렸지만 다시 만들어 축하하기", "휴대폰 배터리가 떨어져 친절한 가게 주인에게 도움받기",
  ],
};

/** 3부분 질문의 실마리 (교재 출제 경향) */
const P3_SEEDS: Record<"view" | "choice" | "suppose", readonly string[]> = {
  view: [
    "팀 리더가 갖춰야 할 능력", "좋은 친구의 조건", "인터넷이 생활에 준 영향", "경쟁 사회에서 살아가기", "가장 도전적이었던 경험", "가장 후회하는 일",
    "직장을 고르는 기준", "건강한 생활 습관", "부모님께 배운 것", "외국어를 잘하는 방법", "스트레스를 푸는 방법", "행복의 조건",
  ],
  choice: [
    "아이가 어릴 때부터 전자 제품을 쓰는 것", "배움에는 끝이 없다(学无止境)", "노력하기만 하면 반드시 성공한다", "대도시와 작은 도시 중 살 곳",
    "혼자 공부하기와 함께 공부하기", "안정된 직장과 좋아하는 일", "온라인 쇼핑과 매장 쇼핑", "재택근무", "대학 진학이 꼭 필요한가", "돈과 시간 중 더 중요한 것",
    "실패는 성공의 어머니", "아이에게 용돈을 주는 것",
  ],
  suppose: [
    "초능력을 하나 가질 수 있다면", "과거로 돌아갈 수 있다면", "갑자기 많은 돈이 생긴다면", "유명인을 한 명 만날 수 있다면", "1년 동안 쉴 수 있다면",
    "다른 나라에서 1년 살 수 있다면", "하루 동안 다른 사람이 될 수 있다면", "직업을 다시 고를 수 있다면", "미래로 가 볼 수 있다면", "도시의 시장이 된다면",
  ],
};

async function design<T>(part: HskSpeakPart, user: string): Promise<{ g: T | null; model: string }> {
  const model = MODELS.report;
  const system = part === 1 ? p1System() : part === 2 ? p2System() : p3System();
  const schema = part === 1 ? P1Schema : part === 2 ? P2Schema : P3Schema;
  const res = await openai().responses.parse({
    model,
    ...reasoning(model, "low"),
    input: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    text: { format: zodTextFormat(schema, `hsk_speak_p${part}`) },
  });
  return { g: res.output_parsed as T | null, model };
}

const MIDDLE_HEAD = "下面我来复述具体内容。";

function checkP1(g: P1): string | null {
  if (g.sentences.length < 4 || g.sentences.length > 6) return `지문 ${g.sentences.length}칸`;
  if (g.sentences.some((s) => !s.zh.trim() || !s.key_ko.trim())) return "빈 칸";
  const n = countChars(g.sentences.map((s) => s.zh).join(""));
  if (n < 100 || n > 185) return `지문 ${n}자`;
  const title = cleanTitle(g.title_zh);
  if (title.length < 2 || title.length > 14) return `제목 구절 '${title}'`;
  const mid = g.middle_zh.trim();
  if (!mid.startsWith(MIDDLE_HEAD.slice(0, 6))) return "중간 부분 첫머리";
  const m = countChars(mid);
  if (m < 60 || m > 175) return `중간 부분 ${m}자`;
  return listProblem(g);
}

function checkP2(g: P2): string | null {
  if (g.panels.length !== 3) return `사진 ${g.panels.length}장`;
  if (g.panels.some((p) => !p.zh.trim() || !p.scene_ko.trim() || !p.draw_en.trim())) return "빈 사진";
  if (!g.hero_zh.trim()) return "주인공";
  const n = countChars(g.panels.map((p) => p.zh).join(""));
  if (n < 140 || n > 250) return `모범답변 ${n}자`;
  return listProblem(g);
}

function checkP3(g: P3): string | null {
  if (g.outline.length !== 5) return `답변 ${g.outline.length}칸`;
  const q = countChars(g.question);
  if (q < 8 || q > 60) return `질문 ${q}자`;
  if (g.requirements.length < 1 || g.requirements.length > 4) return `요구 사항 ${g.requirements.length}개`;
  if (g.outline.some((o) => !o.zh.trim())) return "빈 칸";
  const n = countChars(g.outline.map((o) => o.zh).join(""));
  if (n < 220 || n > 360) return `모범답변 ${n}자`;
  return listProblem(g);
}

/** 关于…的文章 안에 들어갈 구절만 */
const cleanTitle = (t: string) => t.trim().replace(/^关于/, "").replace(/的?文章[。.]?$/, "").replace(/[。，,.]/g, "");

export type BuiltSpeakingSet = BuiltSet & { speaking: HskSpeakingTask; image?: Buffer };

export async function buildSpeakingSet(opts: {
  level: number;
  part: number;
  /** 유형 이름 (hsk_sets.topic). 없으면 그 부분의 유형 중 하나 */
  topic?: string | null;
  /** 최근에 낸 문제 (gist_ko) — 같은 이야기 · 주제를 피한다 */
  avoidRecent?: string[];
}): Promise<BuiltSpeakingSet> {
  const part = ([1, 2, 3].includes(opts.part) ? opts.part : 1) as HskSpeakPart;
  const type: HskSpeakingType = speakTypeByLabel(opts.topic, part) ?? pick(speakTypesOf(part));
  const meta = HSK_SPEAK_TYPES[type];
  const pm = HSK_SPEAK_PARTS[part];
  const began = Date.now();
  const left = () => TIME_BUDGET_MS - (Date.now() - began);
  const problems: string[] = [];
  const base = { prep_sec: pm.prepSec, answer_sec: pm.answerSec, min_chars: pm.minChars };

  const seed =
    part === 2 ? `이번 이야기의 실마리: ${pick(P2_SEEDS[type as "sequence" | "event"])} (어울리지 않으면 비슷한 일로)`
    : part === 3 ? `이번 질문의 실마리: ${pick(P3_SEEDS[type as "view" | "choice" | "suppose"])}`
    : "";
  const user = [
    `유형: ${meta.book} — ${meta.brief}`,
    seed,
    opts.avoidRecent?.length ? `최근에 낸 문제 (같은 이야기 · 주제는 피한다): ${opts.avoidRecent.join(" / ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  for (let attempt = 1; attempt <= 2 && left() > 100_000; attempt++) {
    const t0 = Date.now();

    if (part === 1) {
      const { g, model } = await design<P1>(1, user);
      const shape = g ? checkP1(g) : "해석 실패";
      console.info(`[hskS1] 출제#${attempt} ${Date.now() - t0}ms${shape ? `, 형식 탈락: ${shape}` : ""}`);
      if (shape || !g) {
        problems.push(`형식: ${shape}`);
        continue;
      }
      const title = cleanTitle(g.title_zh);
      const sentences = g.sentences.map((s) => ({ zh: s.zh.trim(), ko: s.ko.trim(), key: s.key_ko.trim() }));
      const intro = `刚才我听到的是关于${title}的文章。`;
      const outro = `以上是我所听到的关于${title}的文章。`;
      const middle = g.middle_zh.trim();
      const speaking: HskSpeakingTask = {
        kind: "retell",
        type,
        prompt: P1_PROMPT.zh,
        prompt_ko: P1_PROMPT.ko,
        ...base,
        points: sentences.map((s, i) => ({ label: `핵심 ${i + 1}`, ko: s.key, zh: s.zh })),
        image: null,
        title_zh: title,
        expressions: tidyExprs(g.expressions),
        outline: [
          { label: "도입부", ko: `방금 들은 글이 무엇에 관한 것인지 (${g.title_ko.trim()})`, zh: intro },
          { label: "중간 부분", ko: sentences.map((s) => s.key).join(" → "), zh: middle },
          { label: "마무리", ko: "도입부의 구절을 다시 말하며 마무리", zh: outro },
        ],
        model_answer: [intro, middle, outro].join("\n"),
        model_answer_ko: g.model_answer_ko.trim(),
        words: tidyWords(g.words),
        gist_ko: g.gist_ko.trim(),
      };
      // 음성: 한 사람이 칸마다 읽는다 (듣기 2부분 단문과 같은 길 — 문장 사이는 짧게)
      const speaker = Math.random() < 0.5 ? "男" : "女";
      return {
        section: "speaking",
        level: opts.level,
        part: 1,
        topic: meta.label,
        passage: sentences.map((s) => s.zh).join(""),
        translation_ko: sentences.map((s) => s.ko).join(" "),
        blanks: [],
        choices: null,
        script: {
          groups: [{ nos: [], intro: "", lines: sentences.map((s) => ({ speaker, text: s.zh })), ko: sentences.map((s) => s.ko), genre: meta.label }],
          voices: LISTEN_VOICES,
          tts_model: ttsModel(),
        },
        speaking,
        verify: { attempts: attempt, result: [] },
        model,
      };
    }

    if (part === 3) {
      const { g, model } = await design<P3>(3, user);
      const shape = g ? checkP3(g) : "해석 실패";
      console.info(`[hskS3] 출제#${attempt} ${Date.now() - t0}ms${shape ? `, 형식 탈락: ${shape}` : ""}`);
      if (shape || !g) {
        problems.push(`형식: ${shape}`);
        continue;
      }
      const labels = ["의견", "이유 1 · 근거", "이유 2 · 근거", "이유 3 · 근거", "마무리"];
      const speaking: HskSpeakingTask = {
        kind: "question",
        type,
        prompt: g.question.trim(),
        prompt_ko: g.question_ko.trim(),
        ...base,
        points: g.requirements.map((r, i) => ({ label: `요구 ${i + 1}`, ko: r.trim() })),
        image: null,
        expressions: tidyExprs(g.expressions),
        outline: g.outline.map((o, i) => ({ label: labels[i], ko: o.ko.trim(), zh: o.zh.trim() })),
        model_answer: g.outline.map((o) => o.zh.trim()).join("\n"),
        model_answer_ko: g.model_answer_ko.trim(),
        words: tidyWords(g.words),
        gist_ko: g.gist_ko.trim(),
        subject_ko: g.subject_ko.trim(),
      };
      return {
        section: "speaking",
        level: opts.level,
        part: 3,
        topic: meta.label,
        passage: speaking.prompt,
        translation_ko: speaking.prompt_ko,
        blanks: [],
        choices: null,
        speaking,
        verify: { attempts: attempt, result: [] },
        model,
      };
    }

    const { g, model } = await design<P2>(2, user);
    const shape = g ? checkP2(g) : "해석 실패";
    console.info(`[hskS2] 출제#${attempt} ${Date.now() - t0}ms${shape ? `, 형식 탈락: ${shape}` : ""}`);
    if (shape || !g) {
      problems.push(`형식: ${shape}`);
      continue;
    }

    // 사진: 한 장에 위아래로 셋. 계획한 장면이 안 보이는 사진이 있으면 그 사진을 강조해 한 번 더
    const scenes = g.panels.map((p) => p.scene_ko.trim());
    let best: { image: Buffer; check: PanelCheck | null; bad: number[] } | null = null;
    for (let round = 1; round <= 2; round++) {
      if (round === 2 && left() < 45_000) break;
      const t1 = Date.now();
      const emphasis = best?.bad.length
        ? `Most important — these panels must clearly show: ${best.bad.map((i) => `panel ${i + 1}: ${g.panels[i].draw_en}`).join(" ")}`
        : best?.check?.has_text
          ? "Absolutely no readable text or numbers anywhere in the image."
          : undefined;
      let image: Buffer;
      try {
        image = await drawPanels(
          panelsPrompt({ characters_en: g.characters_en, setting_en: g.setting_en, panels: g.panels }, emphasis, "stack3"),
          "stack3",
        );
      } catch (e) {
        if (!best) throw e;
        console.warn(`[hskS2] 다시 찍기 실패: ${e instanceof Error ? e.message : e}`);
        break;
      }
      const check = await checkPanels(image, scenes, "stack3");
      const bad = failedPanels(check);
      console.info(`[hskS2] 사진#${round} ${Date.now() - t1}ms, 안 보이는 사진 [${bad.map((i) => i + 1).join(",")}]${check?.has_text ? ", 글자 있음" : ""}`);
      const worse = (x: typeof best) => (x ? x.bad.length + (x.check?.has_text ? 0.5 : 0) : Infinity);
      const cur = { image, check, bad };
      if (worse(cur) < worse(best)) best = cur;
      if (!bad.length && !check?.has_text) break;
    }
    if (!best) throw new Error("사진을 만들지 못했습니다.");
    const drawn = best;

    // 끝내 안 보이는 사진은 실제로 보이는 장면을 채점 기준으로 (수험생은 사진만 보고 말하므로)
    const speaking: HskSpeakingTask = {
      kind: "picture",
      type,
      prompt: P2_PROMPT.zh,
      prompt_ko: P2_PROMPT.ko,
      ...base,
      points: g.panels.map((p, i) => ({
        label: `사진 ${i + 1}`,
        ko: drawn.bad.includes(i) && drawn.check ? drawn.check.panels[i].seen_ko.trim() : p.scene_ko.trim(),
      })),
      image: { path: "", model: imageModel(), checked: !!drawn.check && !drawn.bad.length },
      hero_zh: g.hero_zh.trim(),
      expressions: tidyExprs(g.expressions),
      outline: g.panels.map((p, i) => ({ label: `사진 ${i + 1}`, ko: p.outline_ko.trim(), zh: p.zh.trim() })),
      model_answer: g.panels.map((p) => p.zh.trim()).join("\n"),
      model_answer_ko: g.model_answer_ko.trim(),
      words: tidyWords(g.words),
      gist_ko: g.gist_ko.trim(),
    };
    console.info(`[hskS2] 완성 ${Date.now() - began}ms`);
    return {
      section: "speaking",
      level: opts.level,
      part: 2,
      topic: meta.label,
      passage: speaking.prompt,
      translation_ko: speaking.prompt_ko,
      blanks: [],
      choices: null,
      speaking,
      image: drawn.image,
      verify: { attempts: attempt, result: [] },
      model,
    };
  }
  throw new Error(`좋은 문제를 만들지 못했습니다. 잠시 뒤 다시 시도하세요. (${problems.join(" / ") || "시간 초과"})`);
}

/* ───────── 채점 ───────── */

const GRADE_SYSTEM = `
당신은 HSK 5급(HSK 3.0) 말하기 채점위원이자 한국어 화자를 가르치는 중국어 선생님입니다.
학습자는 녹음 대신 말할 내용을 중국어로 타이핑해서 냈습니다. 시험장에서 말로 한 답이라고 보고 채점하고 고쳐 줍니다.
- 문장부호 · 띄어쓰기 · 줄바꿈은 채점하지 않고 고치지도 않는다 (말에는 없으므로).
- 말하기답게 짧고 분명한 문장, 그리고 然后 · 所以 같은 구어 연결은 자연스러우면 좋은 답이다.

[입력] 부분 · 유형, 지시문 또는 질문, 빠짐없이 말해야 할 것(points), 1부분은 들려준 글 전문, 참고용 모범답변, 답변 시간 · 권장 분량, 학습자의 답.

[점수] 정수로.
- content (0~40): 과제 수행.
  - 1부분(듣고 나의 말로 설명하기): 들은 글의 핵심을 정확하고 빠짐없이 순서대로 다시 말했는지. 원문과 말이 달라도 뜻이 같으면 된다. 들은 글에 없는 사실을 지어내거나 인물 · 원인 · 결과 · 주장을 틀리게 말하면 크게 깎는다.
  - 2부분(사진 보고 말하기): 사진 세 장의 내용이 모두 들어가 하나의 이야기로 이어지는지. 사진에 없는 세부를 조금 보태는 것은 괜찮다.
  - 3부분(질문에 대답하기): 질문에 맞게 의견을 분명히 밝히고, 이유와 구체적인 근거를 댔는지 (이유 2~3개 + 근거).
  - 다 했고 구체적 34~40 / 하나가 부족 24~33 / 둘 이상 빠짐 12~23 / 거의 관련 없음 0~11
- structure (0~20): 교재 답변 틀과 흐름.
  - 1부분: 도입(刚才我听到的是关于…的文章) → 중간(下面我来复述具体内容 …) → 마무리(以上是我所听到的…). 틀이 없어도 흐름이 분명하면 12~16.
  - 2부분: 주인공을 정해 때 · 장소로 시작 → 사진 순서대로 연결어로 이음 → 감정으로 마무리.
  - 3부분: 의견 → 第一 · 第二 · 第三 이유와 근거 → 综上所述 로 마무리.
  - 매끄러움 17~20 / 대체로 자연스러움 12~16 / 끊김이 잦음 6~11 / 흐름 없음 0~5
- language (0~30): 어휘 · 문법의 정확성과 5급다운 표현. 뜻이 통하지 않는 오류는 크게, 사소한 오류는 작게 깎는다. 틀린 한자(입력 실수)는 말로는 문제가 없으니 거의 깎지 않는다.
  - 오류가 거의 없고 표현이 풍부 26~30 / 사소한 오류 몇 개 20~25 / 뜻은 통하나 오류가 잦음 12~19 / 뜻이 자주 통하지 않음 0~11
- 분량 점수는 서버가 글자 수로 매기니 여기서는 매기지 않는다. 답이 짧으면 그만큼 내용이 부족한 것만 content 에 반영한다.
- 모범답변과 비슷한 수준이면 세 점수의 합이 80~88 안팎. 모범답변과 전개 · 입장이 달라도 과제에 맞으면 깎지 않는다.
- 중국어가 아니거나(한국어 · 병음만) 내용이 거의 없으면 낮게.

[comments] content · structure · language 마다 한국어 1~2문장. 답에서 근거를 짚어서.
[summary_ko] 총평 2~3문장: 잘한 점 하나와 가장 먼저 고칠 점 하나.
[points] 입력의 '빠짐없이 말해야 할 것'과 같은 순서 · 같은 개수.
- status 는 그 핵심(사진 · 요구)이 들어갔는지로 판단한다: full(정확히 말했다) / partial(흐릿하거나 반만, 또는 조금 틀리게) / missing(빠졌거나 완전히 틀렸다). 표정 · 배경 같은 세부까지 요구하지 않는다.
- note_ko: 무엇을 말했고, 빠지거나 틀렸다면 무엇인지 한 문장.
[corrections] 틀리거나 어색한 곳을 중요한 것부터 모두 (최대 15개). 문장부호는 고치지 않는다.
- original: 학습자 답에 있는 그대로의 연속된 글자 (한 글자도 바꾸지 말고 복사). 고칠 곳을 포함한 짧은 구절 2~15자. 같은 구절이 여러 번 나오면 앞뒤 글자를 더 넣어 한 곳만 가리키게.
- corrected: 그 구절을 고친 것.
- kind: grammar(어순 · 조사 · 보어 · 了 등 문법) / word(단어 선택 · 호응) / expression(뜻은 통하나 어색한 말) / typo(틀린 한자 · 입력 실수)
- reason_ko: 왜 고치는지 한국어 한 문장.
- 맞는 말을 취향으로 바꾸지 않는다.
[good] 잘 말한 표현 0~3개: quote (학습자 답 그대로 복사), note_ko (왜 좋은지 한 문장).
[revised] 학습자의 답을 corrections 대로 고친 교정본. 내용 · 흐름은 그대로 두고 틀린 곳만 고친다. 소리 내어 따라 말할 수 있게 자연스러운 문장부호를 붙인다.
한자 · 병음 외에는 모두 한국어로 쓴다.
`.trim();

export async function gradeSpeech(
  task: HskSpeakingTask,
  body: string,
  ctx: { passage?: string },
): Promise<{ score: number; grading: HskEssayGrading; model: string }> {
  const chars = countChars(body);
  const model = MODELS.report;
  const part = task.kind === "retell" ? 1 : task.kind === "picture" ? 2 : 3;
  const pm = HSK_SPEAK_PARTS[part];

  const user = [
    `[문제] HSK 5급 말하기 ${pm.short} ${pm.label} (${HSK_SPEAK_TYPES[task.type].book})`,
    `${part === 3 ? "질문" : "지시문"}: ${task.prompt}`,
    `해석: ${task.prompt_ko}`,
    part === 1 && ctx.passage ? `[들려준 글]\n${ctx.passage}` : "",
    `답변 시간: ${task.answer_sec}초 · 권장 분량: ${task.min_chars}자 이상 (말로 1초에 2자쯤)`,
    `빠짐없이 말해야 할 것:`,
    ...task.points.map((p) => `- ${p.label}: ${p.ko}`),
    `[참고용 모범답변]`,
    task.model_answer,
    `[학습자의 답] (${chars}자, 말로 하면 약 ${spokenSec(chars)}초${chars < task.min_chars ? `, 권장 분량에 ${task.min_chars - chars}자 모자람` : ""})`,
    body,
  ]
    .filter(Boolean)
    .join("\n");

  const res = await openai().responses.parse({
    model,
    ...reasoning(model, "low"),
    input: [
      { role: "system", content: GRADE_SYSTEM },
      { role: "user", content: user },
    ],
    text: { format: zodTextFormat(GradeSchema, "hsk_speech_grade") },
  });
  const g = res.output_parsed;
  if (!g) throw new Error("채점 결과를 해석하지 못했습니다.");
  return { ...finishGrading(task, body, g, { dropKinds: ["punctuation"] }), model };
}

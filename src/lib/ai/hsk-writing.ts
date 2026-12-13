import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { openai, MODELS, reasoning } from "@/lib/openai";
import {
  HSK_WRITE_PARTS,
  HSK_WRITE_TYPES,
  countChars,
  countHan,
  lengthScore,
  writeTypeByLabel,
  writeTypesOf,
  type HskWritePart,
} from "@/lib/hsk-writing";
import type { HskComposeTask, HskEssayGrading, HskWritingTask, HskWritingType } from "@/lib/types";
import { verifyPinyin } from "./zh-pinyin";
import { checkPanels, drawPanels, failedPanels, imageModel, panelsPrompt, type PanelCheck } from "./hsk-image";
import type { BuiltSet } from "./hsk";

/*
 * HSK 쓰기 출제 · 채점 (HSK 3.0 5급, 교재 유형 — src/lib/hsk-writing.ts).
 *
 * 1부분: 이야기 설계(네 장면 · 제시문 · 아웃라인 · 모범답안 · 활용 표현 · 어휘) → 네 칸 그림 →
 *        다른 눈으로 칸마다 장면이 보이는지 확인 (안 보이면 한 번 더 그린다)
 * 2부분: 제시문 · 요구 사항 · 소재 · 도입-전개-마무리 모범답안 · 활용 표현 · 어휘
 * 채점: 내용 40 · 구성 20 · 어휘 · 문법 30 (AI) + 분량 10 (글자 수로 서버가)
 */

const TIME_BUDGET_MS = 230_000;
export const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];

/* ───────── 출제 ───────── */

export const Expr = z.object({
  zh: z.string(),
  pinyin: z.string().describe("성조 부호, 단어 사이 띄어쓰기"),
  ko: z.string(),
});
export const Word = z.object({
  hanzi: z.string(),
  pinyin: z.string(),
  pos: z.string().describe("명 · 동 · 형 · 부 · 양 · 개 · 접 중 한 글자"),
  ko: z.string(),
});

const P1Schema = z.object({
  prompt: z.string(),
  prompt_ko: z.string(),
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
type P1 = z.infer<typeof P1Schema>;

const P2Schema = z.object({
  prompt: z.string(),
  prompt_ko: z.string(),
  requirements: z.array(z.string()),
  subject_ko: z.string(),
  outline: z.array(z.object({ ko: z.string(), zh: z.string() })),
  model_answer_ko: z.string(),
  expressions: z.array(Expr),
  words: z.array(Word),
  gist_ko: z.string(),
});
type P2 = z.infer<typeof P2Schema>;

const COMMON = `
[활용 표현 expressions: 6~7개]
- 이 글을 쓸 때 떠올리면 좋은 2~6자 표현 (교재 STEP 1 '활용 표현 떠올리기'처럼 阳光很好 / 找一个地方 / ……得很认真 / 很有成就感 같은 구. 예시는 그대로 쓰지 말고 이 글에 맞게). 모범답안에 실제로 쓰인 것만.
- zh, pinyin (성조 부호, 단어 사이 띄어쓰기), ko (뜻, 짧게).

[어휘 words: 8~12개]
- 모범답안에 나오는 4~5급 수준 단어 (的 · 了 · 很 · 我们 같은 기초어는 빼고). hanzi, pinyin, pos (명 · 동 · 형 · 부 · 양 · 개 · 접 중 한 글자), ko.

[그 밖]
- gist_ko: 이 문제를 한국어 한 구절로 (12~20자). 목록에서 알아보는 용도.
- 한자 · 병음 외에는 모두 한국어로 쓴다.
- 교재 · 기출 문제를 베끼지 말고 새로 만든다.

[급수 기준: HSK 3.0 5급]
- 모범답안은 5급 수험생이 시험장에서 쓸 수 있는 글: 어렵고 드문 성어 · 고급 서면어보다 익숙하고 정확한 말. 문장이 자연스럽게 이어지고 문법 오류가 없어야 한다.
- 5급다운 문형을 한두 개 자연스럽게 (不仅…而且… / 虽然…但是… / 一…就… / 只要…就… / 既然…就… / 终于 / 没想到 / 原来 / 于是).
`.trim();

function p1System() {
  return `
당신은 HSK 5급(HSK 3.0) 쓰기 출제위원입니다. 한국어 화자를 위한 연습 문제를 새로 만듭니다.
형식: 쓰기 1부분 '그림 보고 글쓰기'. 네 장의 그림(2×2 네 칸)을 보고, 그림 속 이야기를 100자 이상의 글로 쓰는 문제입니다.

[이야기]
- 이름이 있는 한 주인공(중국 이름: 李敏 · 小王 · 张明 · 王丽 …)이 하루 안팎에 겪은 일. 네 장면이 시간 순서로 이어진다.
- 그림만 보고도 무슨 일인지 알 수 있어야 한다: 장면마다 장소 · 때 · 인물의 행동 · 표정(감정)이 눈에 보이게. 글자 · 숫자 · 대사 없이 그림만으로 전달되는 일.
- 네 그림의 연결이 분명해야 한다 (준비 → 노력 → 결과 → 감정, 문제 발생 → 당황 → 대응 → 결과 …).
- 일상적이고 구체적인 상황. 특별한 지식이 필요한 장면은 피한다.

[제시문 prompt]
- "根据下面四张图片，写一篇不少于100字的作文，讲述{인물}{때}经历的事情。" 꼴. 예: 讲述李敏上周六经历的事情 / 讲述关于小李昨天一整天经历的事情.
- 무슨 일이 있었는지(줄거리)는 제시문에 쓰지 않는다. 인물 이름과 때만.
- prompt_ko: "아래 네 장의 그림을 바탕으로, …이 …에 겪었던 일을 100자 이상으로 쓰세요." 꼴의 번역.

[그림 panels: 정확히 4개, 순서대로]
- scene_ko: 그 그림에 무엇이 그려지는지 한국어 1~2문장 (장소, 인물, 행동, 표정). 채점할 때 '이 그림의 내용을 썼는지'의 기준이 된다.
- draw_en: 이미지 생성용 영어 묘사. 이 칸의 구도, 인물의 행동 · 표정 · 몸짓, 소품, 배경. 감정이 표정과 몸짓으로 분명히 드러나게. 생각 · 기억을 보여 줄 때는 글자 없는 생각 풍선 안에 작은 그림으로.
- outline_ko: 교재 STEP 2 '아웃라인' 칸처럼 이 그림에서 쓸 내용을 한국어로 ('~했음' 체). 활용 표현은 한국어 뒤 괄호에 중국어로. 예: 햇살이 좋은(阳光很好) 아침, 그림 그리는 것을 좋아하는 리민은 화판을 들고 공원에 왔음
- zh: 모범답안에서 이 그림을 쓴 부분, 1~3문장.
characters_en: 등장인물마다 외모를 영어로 고정 (나이, 성별, 머리 모양, 옷 색). 모든 칸에서 같은 모습으로 그린다.
setting_en: 이야기의 주된 장소 · 계절 · 시간대를 영어로 짧게.

[모범답안]
- panels[].zh 를 차례로 이으면 모범답안 전체가 된다. 이어 붙인 글은 한 단락, 120~160자 (문장부호 포함).
- 그림 1의 장면 설정(때 · 장소 · 인물) → 그림 2 · 3의 사건 → 그림 4의 결과와 인물의 감정까지 빠짐없이.
- 제시문의 인물 이름과 때를 그대로 쓴다. 연결어(…后 / 于是 / 没想到 / 终于 / 原来)로 흐름을 잇는다.
- model_answer_ko: 모범답안 전체의 자연스러운 한국어 번역.

${COMMON}
`.trim();
}

function p2System() {
  return `
당신은 HSK 5급(HSK 3.0) 쓰기 출제위원입니다. 한국어 화자를 위한 연습 문제를 새로 만듭니다.
형식: 쓰기 2부분 '주제 글쓰기'. 제시문을 읽고 200자 이상의 글을 쓰는 문제입니다.

[제시문 prompt]
- 2~3문장, 60~110자 (문장부호 포함), 간체자, 5급 수준.
- 경험 · 인물 유형: 어떤 가치나 생각을 한두 문장으로 말한 뒤 "请你写一篇不少于200字的作文，描述你曾经…的一次经历，并谈谈你的感受。" 또는 "…介绍一位…的人，并说说…" 꼴로 마무리한다.
- 견해 유형: "关于…，有人认为…，有人认为…，每个人的观点都不相同。请你写一篇不少于200字的作文，谈谈你的看法，并说明理由。" 꼴. 또는 한 주장에 대해 찬성하는지와 그 이유를 묻는다.
- 학습자가 자기 경험이나 생각으로 쓸 수 있는 보편적인 주제. 특정 지식이 필요하거나 정치 · 종교처럼 민감한 주제는 피한다.
- prompt_ko: 제시문의 자연스러운 한국어 번역 ("…200자 이상의 글을 작성하여, … 이야기해 보세요." 꼴).

[요구 사항 requirements: 2~3개]
- 제시문이 쓰라고 한 것을 한국어 한 구절씩 (예: "남을 도와준 경험을 구체적으로", "그때의 느낌"). 채점할 때 '빠짐없이 썼는지'의 기준.

[모범답안]
- subject_ko: 모범답안이 고른 소재, 한국어 한 문장 (교재 STEP 1 '소재 정하기'처럼. 예: 누가 떨어뜨린 지갑을 주워 파출소에 가져다준 경험 / 건강이 인생에서 가장 중요하다).
- outline: 정확히 3칸, 도입 → 전개 → 마무리 순서.
  - ko: 이 단락에 쓸 내용을 한국어로 ('~함' 체). 활용 표현은 한국어 뒤 괄호에 중국어로.
  - zh: 이 단락의 모범답안.
  - 도입: 제시문에 답하는 첫머리 (경험이면 언제 · 어떤 일이었는지, 견해면 내 생각을 분명히).
  - 전개: 구체적인 경험 · 사례 · 이유 두세 가지. 가장 길다.
  - 마무리: 느낌 · 깨달음을 말하거나 생각을 다시 정리한다.
- 세 단락을 이으면 220~300자 (문장부호 포함). 연결어(首先 / 其次 / 而且 / 因此 / 总之 / 从那以后)로 논리를 잇는다.
- model_answer_ko: 모범답안 전체의 한국어 번역 (단락은 줄바꿈으로).

${COMMON}
`.trim();
}

/** 1부분 이야기의 장소 후보 (세트마다 하나, 늘 공원이 되지 않게) */
const P1_PLACES = [
  "공원", "집 · 부엌", "학교 · 교실", "회사 · 사무실", "시장 · 마트", "기차역 · 지하철", "도서관", "병원",
  "식당 · 카페", "체육관 · 운동장", "산 · 등산로", "바닷가", "박물관 · 미술관", "길거리 · 버스 정류장", "캠핑장", "공항",
];

/** 2부분 제시문의 실마리 (유형별, 세트마다 하나) */
const P2_SEEDS: Record<"experience" | "opinion", readonly string[]> = {
  experience: [
    "남을 도운 일", "실패에서 배운 것", "처음 해 본 도전", "친구와의 우정", "고마운 사람", "꾸준히 지킨 습관",
    "여행에서 생긴 일", "선생님 · 선배의 가르침", "가족과의 추억", "약속과 책임", "포기하지 않은 일", "나를 바꾼 책 · 만남",
  ],
  opinion: [
    "돈과 행복", "혼자 하는 여행과 함께 하는 여행", "실패의 의미", "독서가 필요한 이유", "스마트폰 · 인터넷 사용",
    "도시 생활과 시골 생활", "일과 생활의 균형", "성공의 기준", "경험과 지식", "건강 관리", "선의의 거짓말", "취미의 가치",
  ],
};

async function design<T>(part: HskWritePart, user: string): Promise<{ g: T | null; model: string }> {
  const model = MODELS.report;
  const res = await openai().responses.parse({
    model,
    ...reasoning(model, "low"),
    input: [
      { role: "system", content: part === 1 ? p1System() : p2System() },
      { role: "user", content: user },
    ],
    text: { format: part === 1 ? zodTextFormat(P1Schema, "hsk_write_p1") : zodTextFormat(P2Schema, "hsk_write_p2") },
  });
  return { g: res.output_parsed as T | null, model };
}

export const listProblem = (g: { expressions: unknown[]; words: unknown[] }) =>
  g.expressions.length < 4 ? `활용 표현 ${g.expressions.length}개` : g.words.length < 5 ? `어휘 ${g.words.length}개` : null;

function checkP1(g: P1): string | null {
  if (g.panels.length !== 4) return `그림 ${g.panels.length}개`;
  if (!/100/.test(g.prompt)) return "제시문 글자 수";
  if (g.panels.some((p) => !p.zh.trim() || !p.scene_ko.trim() || !p.draw_en.trim())) return "빈 그림";
  const n = countChars(g.panels.map((p) => p.zh).join(""));
  if (n < 110 || n > 200) return `모범답안 ${n}자`;
  return listProblem(g);
}

function checkP2(g: P2): string | null {
  if (g.outline.length !== 3) return `단락 ${g.outline.length}개`;
  if (!/200/.test(g.prompt)) return "제시문 글자 수";
  if (g.requirements.length < 1 || g.requirements.length > 4) return `요구 사항 ${g.requirements.length}개`;
  if (g.outline.some((o) => !o.zh.trim())) return "빈 단락";
  const n = countChars(g.outline.map((o) => o.zh).join(""));
  if (n < 210 || n > 340) return `모범답안 ${n}자`;
  return listProblem(g);
}

/** 병음은 글자별로 검증 (AI 가 틀린 소리를 쓰면 문맥 계산값으로) */
export const tidyExprs = (xs: Array<z.infer<typeof Expr>>) =>
  xs.slice(0, 8).map((e) => ({ zh: e.zh.trim(), pinyin: verifyPinyin(e.zh.trim(), e.pinyin), ko: e.ko.trim() }));
export const tidyWords = (xs: Array<z.infer<typeof Word>>) =>
  xs.slice(0, 14).map((w) => ({ hanzi: w.hanzi.trim(), pinyin: verifyPinyin(w.hanzi.trim(), w.pinyin), pos: w.pos.trim().slice(0, 1), ko: w.ko.trim() }));

export type BuiltWritingSet = BuiltSet & { writing: HskWritingTask; image?: Buffer };

export async function buildWritingSet(opts: {
  level: number;
  part: number;
  /** 유형 이름 (hsk_sets.topic). 없으면 그 부분의 두 유형 중 하나 */
  topic?: string | null;
  /** 최근에 낸 문제 (gist_ko) — 같은 이야기 · 소재를 피한다 */
  avoidRecent?: string[];
}): Promise<BuiltWritingSet> {
  const part = (opts.part === 2 ? 2 : 1) as HskWritePart;
  const fromTopic = writeTypeByLabel(opts.topic);
  const type: HskWritingType = fromTopic && HSK_WRITE_TYPES[fromTopic].part === part ? fromTopic : pick(writeTypesOf(part));
  const meta = HSK_WRITE_TYPES[type];
  const began = Date.now();
  const left = () => TIME_BUDGET_MS - (Date.now() - began);
  const problems: string[] = [];

  const user = [
    `유형: ${meta.book} — ${meta.brief}`,
    part === 1 ? `이번 이야기의 주된 장소: ${pick(P1_PLACES)} (어울리지 않으면 비슷한 곳으로)` : `이번 제시문의 실마리: ${pick(P2_SEEDS[type as "experience" | "opinion"])}`,
    opts.avoidRecent?.length ? `최근에 낸 문제 (같은 이야기 · 소재는 피한다): ${opts.avoidRecent.join(" / ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  for (let attempt = 1; attempt <= 2 && left() > 100_000; attempt++) {
    const t0 = Date.now();
    if (part === 2) {
      const { g, model } = await design<P2>(2, user);
      const shape = g ? checkP2(g) : "해석 실패";
      console.info(`[hskW2] 출제#${attempt} ${Date.now() - t0}ms${shape ? `, 형식 탈락: ${shape}` : ""}`);
      if (shape || !g) {
        problems.push(`형식: ${shape}`);
        continue;
      }
      const labels = ["도입", "전개", "마무리"];
      const writing: HskWritingTask = {
        kind: "topic",
        type,
        prompt: g.prompt.trim(),
        prompt_ko: g.prompt_ko.trim(),
        min_chars: HSK_WRITE_PARTS[2].minChars,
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
        section: "writing",
        level: opts.level,
        part: 2,
        topic: meta.label,
        passage: writing.prompt,
        translation_ko: writing.prompt_ko,
        blanks: [],
        choices: null,
        writing,
        verify: { attempts: attempt, result: [] },
        model,
      };
    }

    const { g, model } = await design<P1>(1, user);
    const shape = g ? checkP1(g) : "해석 실패";
    console.info(`[hskW1] 출제#${attempt} ${Date.now() - t0}ms${shape ? `, 형식 탈락: ${shape}` : ""}`);
    if (shape || !g) {
      problems.push(`형식: ${shape}`);
      continue;
    }

    // 그림: 한 장에 네 칸. 계획한 장면이 안 보이는 칸이 있으면 그 칸을 강조해 한 번 더 그린다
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
        image = await drawPanels(panelsPrompt({ characters_en: g.characters_en, setting_en: g.setting_en, panels: g.panels }, emphasis));
      } catch (e) {
        if (!best) throw e;
        console.warn(`[hskW1] 다시 그리기 실패: ${e instanceof Error ? e.message : e}`);
        break;
      }
      const check = await checkPanels(image, scenes);
      const bad = failedPanels(check);
      console.info(`[hskW1] 그림#${round} ${Date.now() - t1}ms, 안 보이는 칸 [${bad.map((i) => i + 1).join(",")}]${check?.has_text ? ", 글자 있음" : ""}`);
      const worse = (x: typeof best) => (x ? x.bad.length + (x.check?.has_text ? 0.5 : 0) : Infinity);
      const cur = { image, check, bad };
      if (worse(cur) < worse(best)) best = cur;
      if (!bad.length && !check?.has_text) break;
    }
    if (!best) throw new Error("그림을 그리지 못했습니다.");
    const drawn = best;

    // 끝내 안 보이는 칸은 그림에 실제로 보이는 장면을 채점 기준으로 (수험생은 그림만 보고 쓰므로)
    const points = g.panels.map((p, i) => ({
      label: `그림 ${i + 1}`,
      ko: drawn.bad.includes(i) && drawn.check ? drawn.check.panels[i].seen_ko.trim() : p.scene_ko.trim(),
    }));
    const writing: HskWritingTask = {
      kind: "picture",
      type,
      prompt: g.prompt.trim(),
      prompt_ko: g.prompt_ko.trim(),
      min_chars: HSK_WRITE_PARTS[1].minChars,
      points,
      image: { path: "", model: imageModel(), checked: !!drawn.check && !drawn.bad.length },
      expressions: tidyExprs(g.expressions),
      outline: g.panels.map((p, i) => ({ label: `그림 ${i + 1}`, ko: p.outline_ko.trim(), zh: p.zh.trim() })),
      model_answer: g.panels.map((p) => p.zh.trim()).join(""),
      model_answer_ko: g.model_answer_ko.trim(),
      words: tidyWords(g.words),
      gist_ko: g.gist_ko.trim(),
    };
    console.info(`[hskW1] 완성 ${Date.now() - began}ms`);
    return {
      section: "writing",
      level: opts.level,
      part: 1,
      topic: meta.label,
      passage: writing.prompt,
      translation_ko: writing.prompt_ko,
      blanks: [],
      choices: null,
      writing,
      image: drawn.image,
      verify: { attempts: attempt, result: [] },
      model,
    };
  }
  throw new Error(`좋은 문제를 만들지 못했습니다. 잠시 뒤 다시 시도하세요. (${problems.join(" / ") || "시간 초과"})`);
}

/* ───────── 채점 ───────── */

const KINDS = ["grammar", "word", "expression", "punctuation", "typo"] as const;

export const GradeSchema = z.object({
  scores: z.object({ content: z.number().int(), structure: z.number().int(), language: z.number().int() }),
  comments: z.object({ content: z.string(), structure: z.string(), language: z.string() }),
  summary_ko: z.string(),
  points: z.array(z.object({ status: z.enum(["full", "partial", "missing"]), note_ko: z.string() })),
  corrections: z.array(
    z.object({ original: z.string(), corrected: z.string(), kind: z.enum(KINDS), reason_ko: z.string() }),
  ),
  good: z.array(z.object({ quote: z.string(), note_ko: z.string() })),
  revised: z.string(),
});

const GRADE_SYSTEM = `
당신은 HSK 5급(HSK 3.0) 쓰기 채점위원이자 한국어 화자를 가르치는 중국어 선생님입니다. 학습자가 쓴 글을 채점하고 고쳐 줍니다.

[입력] 문제(제시문 · 최소 글자 수 · 빠짐없이 써야 할 것 = 그림 네 장의 내용 또는 제시문의 요구 사항), 참고용 모범답안, 학습자의 글.

[점수] 정수로.
- content (0~40): 과제 수행. 써야 할 것을 모두, 제시문에 맞게 썼는지.
  - 그림 이야기: 네 그림의 내용이 모두 들어가고 순서 · 흐름이 맞는지. 그림에 없는 내용을 조금 덧붙이는 것은 괜찮다.
  - 주제 글: 요구한 것을 다 썼는지, 경험 · 이유가 구체적인지.
  - 다 썼고 구체적 34~40 / 하나가 부족 24~33 / 둘 이상 빠짐 12~23 / 거의 관련 없음 0~11
- structure (0~20): 흐름과 연결 (시간 순서 · 연결어 · 도입-전개-마무리). 매끄러움 17~20 / 대체로 자연스러움 12~16 / 끊김이 잦음 6~11 / 흐름 없음 0~5
- language (0~30): 어휘 · 문법 · 문장부호의 정확성과 5급다운 표현. 뜻이 통하지 않는 오류는 크게, 사소한 오류는 작게 깎는다.
  - 오류가 거의 없고 표현이 풍부 26~30 / 사소한 오류 몇 개 20~25 / 뜻은 통하나 오류가 잦음 12~19 / 뜻이 자주 통하지 않음 0~11
- 분량 점수는 서버가 글자 수로 매기니 여기서는 매기지 않는다. 글이 짧으면 그만큼 내용이 부족한 것만 content 에 반영한다.
- 모범답안과 비슷한 수준이면 세 점수의 합이 80~88 안팎. 모범답안과 소재 · 전개가 달라도 제시문에 맞으면 깎지 않는다.
- 중국어가 아니거나(한국어 · 병음만) 내용이 거의 없으면 낮게.

[comments] content · structure · language 마다 한국어 1~2문장. 글에서 근거를 짚어서.
[summary_ko] 총평 2~3문장: 잘한 점 하나와 가장 먼저 고칠 점 하나.
[points] 입력의 '빠짐없이 써야 할 것'과 같은 순서 · 같은 개수.
- status 는 그 그림(요구)의 핵심 사건 · 내용이 들어갔는지로 판단한다: full(핵심을 썼다) / partial(흐릿하거나 반만 썼다) / missing(빠졌다). 표정 · 날씨 · 배경 소품 같은 세부까지 요구하지 않는다.
- note_ko: 무엇을 썼고, 빠졌다면 무엇이 빠졌는지 한 문장.
[corrections] 틀리거나 어색한 곳을 중요한 것부터 모두 (최대 15개).
- original: 학습자 글에 있는 그대로의 연속된 글자 (한 글자도 바꾸지 말고 복사). 고칠 곳을 포함한 짧은 구절 2~15자. 같은 구절이 글에 여러 번 나오면 앞뒤 글자를 더 넣어 한 곳만 가리키게.
- corrected: 그 구절을 고친 것.
- kind: grammar(어순 · 조사 · 보어 · 了 등 문법) / word(단어 선택 · 호응) / expression(뜻은 통하나 어색한 표현) / punctuation(문장부호) / typo(틀린 한자 · 오타)
- reason_ko: 왜 고치는지 한국어 한 문장.
- 맞는 문장을 취향으로 바꾸지 않는다.
[good] 잘 쓴 표현 0~3개: quote (학습자 글 그대로 복사), note_ko (왜 좋은지 한 문장).
[revised] 학습자의 글을 corrections 대로 고친 교정본. 내용 · 구성 · 단락(줄바꿈)은 그대로 두고 틀린 곳만 고친다.
한자 · 병음 외에는 모두 한국어로 쓴다.
`.trim();

const clamp = (n: number, max: number) => Math.max(0, Math.min(max, Math.round(Number.isFinite(n) ? n : 0)));

export async function gradeEssay(
  task: HskWritingTask,
  body: string,
): Promise<{ score: number; grading: HskEssayGrading; model: string }> {
  const chars = countChars(body);
  const model = MODELS.report;

  const user = [
    `[문제] HSK 5급 쓰기 ${task.kind === "picture" ? "1부분 그림 보고 글쓰기" : "2부분 주제 글쓰기"} (${HSK_WRITE_TYPES[task.type].book})`,
    `제시문: ${task.prompt}`,
    `제시문 해석: ${task.prompt_ko}`,
    `최소 글자 수: ${task.min_chars}자`,
    `빠짐없이 써야 할 것:`,
    ...task.points.map((p) => `- ${p.label}: ${p.ko}`),
    `[참고용 모범답안]`,
    task.model_answer,
    `[학습자의 글] (${chars}자${chars < task.min_chars ? `, 최소 글자 수에 ${task.min_chars - chars}자 모자람` : ""})`,
    body,
  ].join("\n");

  const res = await openai().responses.parse({
    model,
    ...reasoning(model, "low"),
    input: [
      { role: "system", content: GRADE_SYSTEM },
      { role: "user", content: user },
    ],
    text: { format: zodTextFormat(GradeSchema, "hsk_essay_grade") },
  });
  const g = res.output_parsed;
  if (!g) throw new Error("채점 결과를 해석하지 못했습니다.");
  return { ...finishGrading(task, body, g), model };
}

/**
 * AI 채점 결과를 다듬어 점수를 매긴다 (쓰기 · 말하기 공통).
 * 분량은 글자 수로, 짧으면 내용 · 구성을 줄이고, 고친 곳 · 잘 쓴 표현은 내 글에 그대로 있는 것만 남긴다.
 */
export function finishGrading(
  task: HskComposeTask,
  body: string,
  g: z.infer<typeof GradeSchema>,
  opts: { dropKinds?: ReadonlyArray<HskEssayGrading["corrections"][number]["kind"]> } = {},
): { score: number; grading: HskEssayGrading } {
  const chars = countChars(body);
  const length = lengthScore(chars, task.min_chars);
  // 중국어가 거의 없으면 점수를 주지 않는다. 최소 글자 수에 못 미치면 과제를 다 못 한 것이라 내용 · 구성을 줄인다
  const noChinese = countHan(body) < 5;
  const short = chars >= task.min_chars ? 1 : 0.5 + (0.5 * chars) / task.min_chars;
  // 써야 할 것(그림 · 요구 · 들은 핵심)을 절반도 못 담았으면 과제와 동떨어진 글이다: 구성 · 어휘 · 분량도 그만큼 줄인다
  // (다 빠지면 0.4배. 내용 점수는 AI 가 이미 낮게 매긴다)
  const cover = g.points.length
    ? g.points.reduce((a, p) => a + (p.status === "full" ? 1 : p.status === "partial" ? 0.5 : 0), 0) / g.points.length
    : 1;
  const offTask = cover >= 0.5 ? 1 : 0.4 + 1.2 * cover;
  const scores = {
    content: noChinese ? 0 : clamp(g.scores.content * short, 40),
    structure: noChinese ? 0 : clamp(g.scores.structure * short * offTask, 20),
    language: noChinese ? 0 : clamp(g.scores.language * offTask, 30),
    length: noChinese ? 0 : Math.round(length * offTask),
  };

  // 고친 곳은 내 글에 그대로 있는 것만 (화면에서 그 자리를 칠한다)
  const seen = new Set<string>();
  const corrections = g.corrections
    .map((c) => ({ ...c, original: c.original.trim(), corrected: c.corrected.trim(), reason_ko: c.reason_ko.trim() }))
    .filter((c) => {
      if (opts.dropKinds?.includes(c.kind)) return false;
      if (!c.original || c.original === c.corrected || !body.includes(c.original) || seen.has(c.original)) return false;
      seen.add(c.original);
      return true;
    })
    .slice(0, 15);

  const grading: HskEssayGrading = {
    scores,
    comments: { content: g.comments.content.trim(), structure: g.comments.structure.trim(), language: g.comments.language.trim() },
    summary_ko: g.summary_ko.trim(),
    points: task.points.map((p, i) => ({
      label: p.label,
      status: g.points[i]?.status ?? "partial",
      note_ko: g.points[i]?.note_ko.trim() ?? "",
    })),
    corrections,
    good: g.good.filter((x) => x.quote.trim() && body.includes(x.quote.trim())).slice(0, 3).map((x) => ({ quote: x.quote.trim(), note_ko: x.note_ko.trim() })),
    revised: g.revised.trim() || body,
  };
  const score = scores.content + scores.structure + scores.language + scores.length;
  return { score, grading };
}

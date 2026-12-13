import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { openai, MODELS, reasoning } from "@/lib/openai";
import { hskStudyText, splitHskSentences } from "@/lib/hsk";
import { isKoreanText } from "@/lib/zh-lang";
import type { HskSetRow, HskStudySentence } from "@/lib/types";
import { verifySegments } from "./zh-pinyin";

/*
 * HSK 독해 지문 공부하기: 문장마다 단어 분절 · 병음 · 단어 뜻 · 한국어 해석.
 * 지문이 길어(6급 3부분은 700자 안팎) 문장 몇 개씩 잘게 묶어 동시에 부른다.
 * AI 는 단어 경계와 뜻 · 해석만 쓰고(출력이 짧아야 빠르다), 병음은 문장 문맥으로 pinyin-pro 가 단다.
 * 분절이 원문과 어긋나면 글자 단위로 나눈다.
 */

/** 한 번에 맡기는 글자 수 (문장 경계에서 끊는다) */
const CHUNK_CHARS = 60;

const ChunkSchema = z.object({
  sentences: z.array(
    z.object({
      segments: z.array(
        z.object({
          h: z.string().describe("단어 (원문 글자 그대로). 문장부호는 빼고"),
          k: z.string().describe("이 문장에서의 뜻, 한국어 2~8자"),
        }),
      ),
      ko: z.string().describe("이 문장의 자연스러운 한국어 해석"),
    }),
  ),
});

const SYSTEM = `
당신은 한국어 화자에게 HSK 6급 독해를 가르치는 선생님입니다. 지문을 문장마다 풀어 학습 자료로 만듭니다.

[입력] 지문 전체 · 참고 번역(지문 전체의 한국어 번역) · 번호 붙은 대상 문장들.

[출력] sentences: 대상 문장과 같은 개수, 같은 순서.
- segments: 그 문장을 단어 단위로 나눈 조각들 (문장부호는 넣지 않는다).
  - 조각의 h 를 모두 이으면 그 문장에서 문장부호만 뺀 글과 글자 하나까지 똑같아야 한다. 글자를 더하거나 빼거나 바꾸지 않는다.
  - 사전 표제어 하나가 한 조각이다. 대부분 1~2자, 성어·고정 표현만 3~4자(例: 不得不, 哭笑不得, 半途而废).
  - 구(句)를 묶지 않는다: 的·地·得·了·着·过·把·被·在·和 는 늘 따로, 수사와 양사도 따로.
    例: 吃饭的顺序 → 吃饭 | 的 | 顺序, 每天步数 → 每天 | 步数, 两层楼梯 → 两 | 层 | 楼梯, 工作节奏 → 工作 | 节奏
  - k: 이 문장에서 쓰인 뜻을 한국어 2~8자로. 문법 표지는 그 역할을 짧게(例: 把 → ~을, 了 → 완료). 고유명사는 한국어 독음(例: 北京 → 베이징).
- ko: 그 문장의 자연스러운 한국어 해석. 참고 번역의 표현을 살리되, 이 문장의 내용만 빠짐없이.

[규칙] 한자·병음 외에는 모두 한국어로 쓴다.
`.trim();

type Unit = { from: number; to: number };
type ChunkOut = z.infer<typeof ChunkSchema>["sentences"];

const HAN = /[\p{Script=Han}A-Za-z0-9]/u;
/** 조각 앞뒤에 붙어 온 문장부호 · 따옴표 (원문 맞추기에서 따로 끼운다) */
const EDGE_PUNCT = /^[^\p{Script=Han}A-Za-z0-9]+|[^\p{Script=Han}A-Za-z0-9]+$/gu;
const bare = (t: string) => t.replace(/[^\p{Script=Han}A-Za-z0-9]/gu, "");

type Raw = { hanzi: string; pinyin: string; ko: string };
const single = (ch: string): Raw => ({ hanzi: ch, pinyin: "", ko: "" });

/**
 * AI 분절을 원문에 맞춘다. 문장부호는 끼워 넣고, 어긋난 곳(글자를 바꾸거나 빠뜨린 조각)만
 * 글자 단위로 메워서 나머지 단어 묶음은 살린다. 결과를 이으면 항상 원문과 같다.
 */
function alignSegments(hanzi: string, segs: Raw[]): Raw[] {
  const out: Raw[] = [];
  let pos = 0;
  for (const g of segs) {
    if (!g.hanzi) continue;
    // 조금 앞(문장부호 · 빠뜨린 글자 몇 개)에서 찾으면 그 사이는 글자 단위로
    const at = hanzi.indexOf(g.hanzi, pos);
    if (at < 0 || at - pos > 4) continue;
    for (const ch of hanzi.slice(pos, at)) out.push(single(ch));
    out.push(g);
    pos = at + g.hanzi.length;
  }
  for (const ch of hanzi.slice(pos)) out.push(single(ch));
  return out;
}

/** 문장들을 글자 수로 묶는다 (한 묶음에 적어도 한 문장) */
function chunk(units: Unit[]): Unit[][] {
  const out: Unit[][] = [];
  let cur: Unit[] = [];
  let len = 0;
  for (const u of units) {
    const n = u.to - u.from;
    if (cur.length && len + n > CHUNK_CHARS) {
      out.push(cur);
      cur = [];
      len = 0;
    }
    cur.push(u);
    len += n;
  }
  if (cur.length) out.push(cur);
  return out;
}

/** 단어라기엔 긴 조각 (구 · 절을 통째로 준 것) */
const MAX_WORD = 5;
const badCount = (out: ChunkOut, n: number) =>
  (out.length === n ? 0 : 10) + out.flatMap((r) => r.segments).filter((g) => bare(g.h).length > MAX_WORD).length;

/** 가벼운 모델이 가끔 절을 통째로 한 조각으로 준다: 그러면 조금 더 생각하게 해서 한 번 더 받고 나은 쪽을 쓴다 */
async function studyChunkChecked(model: string, text: string, translation: string, units: Unit[]) {
  const first = await studyChunk(model, text, translation, units, "minimal");
  if (badCount(first, units.length) === 0) return first;
  const second = await studyChunk(model, text, translation, units, "low").catch(() => first);
  return badCount(second, units.length) < badCount(first, units.length) ? second : first;
}

/** 뜻 정리: "군중|시민" → "군중", 한자가 섞이면(분钟) 버린다 */
function cleanKo(k: string) {
  const t = k.split(/[|/]/)[0].trim();
  return /\p{Script=Han}/u.test(t) ? "" : t;
}

/** 조각 하나: 앞뒤 문장부호를 떼고, 너무 길면 글자 단위로 (뜻은 버리고 병음은 문맥으로) */
function toRaw(g: { h: string; k: string }): Raw[] {
  const hanzi = g.h.replace(/\s+/g, "").replace(EDGE_PUNCT, "");
  if (bare(hanzi).length > MAX_WORD) return [...hanzi].map(single);
  return [{ hanzi, pinyin: "", ko: cleanKo(g.k) }];
}

async function studyChunk(
  model: string,
  text: string,
  translation: string,
  units: Unit[],
  effort: "minimal" | "low",
) {
  const lines = units.map((u, i) => `${i + 1}. ${text.slice(u.from, u.to)}`);
  const res = await openai().responses.parse({
    model,
    ...reasoning(model, effort),
    input: [
      { role: "system", content: SYSTEM },
      {
        role: "user",
        content: `[지문 전체]\n${text}\n\n[참고 번역]\n${translation}\n\n[대상 문장 ${units.length}개]\n${lines.join("\n")}`,
      },
    ],
    text: { format: zodTextFormat(ChunkSchema, "hsk_study") },
  });
  const parsed = res.output_parsed;
  if (!parsed) throw new Error("문장 풀이를 만들지 못했어요.");
  return parsed.sentences;
}

/**
 * 묶음 안에서 이 문장의 풀이를 고른다. 모델이 문장을 합치거나 빼먹어 순서가 밀려도
 * 글이 같은 것을 먼저, 없으면 원문에서 찾아지는 단어가 가장 많은 것을 쓴다.
 */
function pickRaw(hanzi: string, out: ChunkOut, i: number): ChunkOut[number] | undefined {
  const want = bare(hanzi);
  const exact = out.find((r) => bare(r.segments.map((s) => s.h).join("")) === want);
  if (exact) return exact;
  let best: ChunkOut[number] | undefined;
  let bestScore = 0;
  out.forEach((r, j) => {
    const words = r.segments.map((s) => bare(s.h)).filter(Boolean);
    const hit = words.filter((w) => want.includes(w)).reduce((n, w) => n + w.length, 0);
    // 같은 자리면 조금 더 믿는다
    const score = hit / Math.max(want.length, 1) + (j === i ? 0.05 : 0);
    if (score > bestScore) {
      best = r;
      bestScore = score;
    }
  });
  return bestScore >= 0.5 ? best : undefined;
}

export async function buildHskStudy(
  set: Pick<HskSetRow, "level" | "part" | "passage" | "blanks" | "choices" | "translation_ko" | "section" | "writing" | "speaking">,
): Promise<{ sentences: HskStudySentence[]; model: string }> {
  const { text } = hskStudyText(set);
  const units = splitHskSentences(text);
  const groups = chunk(units);
  const model = MODELS.fast;
  // 쓰기 · 말하기는 모범답안(답변)을 풀므로 참고 번역도 그 번역 (translation_ko 는 제시문 · 지문 해석)
  const reference =
    set.section === "writing"
      ? (set.writing?.model_answer_ko ?? "")
      : set.section === "speaking"
        ? (set.speaking?.model_answer_ko ?? "")
        : set.translation_ko;
  const results = await Promise.all(groups.map((g) => studyChunkChecked(model, text, reference, g)));

  const sentences = groups.flatMap((g, gi) =>
    g.map((u, i): HskStudySentence => {
      const hanzi = text.slice(u.from, u.to);
      const raw = pickRaw(hanzi, results[gi], i);
      // 병음은 비워 두면 verifySegments 가 문장 문맥으로 계산한다
      const segs = alignSegments(hanzi, (raw?.segments ?? []).flatMap(toRaw));
      const segments = verifySegments(hanzi, segs).map((g) => (HAN.test(g.hanzi) ? g : { ...g, ko: "" }));
      const ko = raw?.ko.trim() ?? "";
      return { from: u.from, to: u.to, segments, ko: ko && isKoreanText(ko) ? ko : "" };
    }),
  );
  return { sentences, model };
}

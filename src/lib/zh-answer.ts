/**
 * 단어 시험 채점: 한국어 뜻을 보고 중국어를 입력한다 (HSK IBT 처럼 병음으로 친다).
 *
 * - 한자를 넣으면 한자가 같아야 정답 (문장부호·띄어쓰기는 보지 않는다)
 * - 병음을 넣으면 소리가 같아야 정답. 띄어쓰기·대소문자·문장부호는 보지 않고, ü 는 v 나 u: 로 써도 된다
 * - 성조 채점을 켜면 성조까지 같아야 한다. 성조는 숫자(lai2 de ji2)나 부호(láidejí) 어느 쪽이든 된다.
 *   경성은 숫자를 안 붙이거나 5·0 을 붙인다. 一·不 는 성조 변화한 값도 인정한다.
 */

export type Verdict = "correct" | "tone" | "wrong";

export interface Grade {
  verdict: Verdict;
  /** 한자로 답했는지 병음으로 답했는지 */
  via: "hanzi" | "pinyin";
  /** 성조가 다른 음절 (저장된 병음을 공백으로 나눈 조각의 번호) */
  toneMiss: number[];
}

/** 결합 성조 부호 → 성조 번호 */
const TONE_MARK: Record<string, number> = { "̄": 1, "́": 2, "̌": 3, "̀": 4 };
const HAN = /\p{Script=Han}/u;
const MARK = /\p{M}/u;

interface Parsed {
  /** 성조를 뗀 소리 (a-z, ü 는 v) */
  letters: string;
  /** 성조가 붙은 자리 (letters 안의 글자 번호)와 성조 */
  tones: { at: number; tone: number }[];
}

/** 병음 한 덩이를 소리와 성조로 나눈다. 숫자는 바로 앞 글자의 음절 성조로 본다 */
function parsePinyin(s: string): Parsed {
  const letters: string[] = [];
  const tones: Parsed["tones"] = [];
  for (const ch of s.toLowerCase().normalize("NFD")) {
    if (ch >= "a" && ch <= "z") letters.push(ch);
    else if (ch === "̈" || (ch === ":" && letters.at(-1) === "u")) {
      if (letters.at(-1) === "u") letters[letters.length - 1] = "v";
    } else if (ch in TONE_MARK) {
      if (letters.length) tones.push({ at: letters.length - 1, tone: TONE_MARK[ch] });
    } else if (ch >= "1" && ch <= "4") {
      if (letters.length) tones.push({ at: letters.length - 1, tone: Number(ch) });
    }
    // 0·5(경성), 다른 결합 부호(ê), 띄어쓰기, 문장부호는 버린다
  }
  return { letters: letters.join(""), tones };
}

interface Chunk {
  start: number;
  end: number;
  tones: number[];
}

/** 저장된 병음을 공백으로 나눈 조각들 (화면에서 틀린 음절을 칠할 때도 같은 번호를 쓴다) */
function expectedChunks(pinyin: string) {
  let offset = 0;
  const chunks: Chunk[] = [];
  for (const text of pinyin.split(/\s+/).filter(Boolean)) {
    const p = parsePinyin(text);
    chunks.push({ start: offset, end: offset + p.letters.length, tones: p.tones.map((t) => t.tone) });
    offset += p.letters.length;
  }
  return chunks;
}

/** 비교용 한자: 글자·숫자만 남긴다 (전각·반각 통일) */
function hanziKey(s: string) {
  return [...s.normalize("NFKC").toLowerCase()].filter((ch) => /[\p{L}\p{N}]/u.test(ch)).join("");
}

/** 一·不 는 뒤 글자에 따라 성조가 바뀌므로 바뀐 값도 인정 */
const SANDHI: Record<string, number[]> = { "一": [1, 2, 4], "不": [2, 4] };

function sameTones(want: number[], have: number[], hanzi: string | undefined) {
  if (want.length !== have.length) return false;
  const alt = hanzi ? SANDHI[hanzi] : undefined;
  return want.every((w, i) => w === have[i] || (want.length === 1 && !!alt && alt.includes(w) && alt.includes(have[i])));
}

export function gradeAnswer(answer: string, item: { hanzi: string; pinyin: string }, opts: { tones: boolean }): Grade {
  const a = answer.trim();
  const wrong = (via: Grade["via"]): Grade => ({ verdict: "wrong", via, toneMiss: [] });
  if (!a) return wrong("pinyin");

  if (HAN.test(a)) {
    return hanziKey(a) === hanziKey(item.hanzi) ? { verdict: "correct", via: "hanzi", toneMiss: [] } : wrong("hanzi");
  }

  const chunks = expectedChunks(item.pinyin);
  const expected = parsePinyin(item.pinyin).letters;
  const got = parsePinyin(a);
  if (!expected || got.letters !== expected) return wrong("pinyin");
  if (!opts.tones) return { verdict: "correct", via: "pinyin", toneMiss: [] };

  // 음절마다 성조 비교. 조각 수와 한자 수가 같으면 글자와 짝지어 一·不 를 알아본다
  const voiced = chunks.filter((c) => c.end > c.start);
  const han = [...item.hanzi].filter((ch) => HAN.test(ch));
  const aligned = han.length === voiced.length;
  const toneMiss: number[] = [];
  let v = 0;
  chunks.forEach((c, i) => {
    if (c.end === c.start) return;
    const have = got.tones.filter((t) => t.at >= c.start && t.at < c.end).map((t) => t.tone);
    if (!sameTones(c.tones, have, aligned ? han[v] : undefined)) toneMiss.push(i);
    v++;
  });
  return { verdict: toneMiss.length ? "tone" : "correct", via: "pinyin", toneMiss };
}

/** 칠 때 쓰는 숫자 성조 표기: lèi shuǐ → lei4 shui3 (경성은 숫자 없음, ü 는 v) */
export function numberedPinyin(pinyin: string) {
  return pinyin
    .split(/(\s+)/)
    .map((chunk) => {
      let tone = 0;
      let out = "";
      let end = -1;
      for (const ch of chunk.normalize("NFD")) {
        if (ch in TONE_MARK) tone = TONE_MARK[ch];
        else if (ch === "̈") out = out.replace(/u$/, "v").replace(/U$/, "V");
        else if (!MARK.test(ch)) {
          out += ch;
          if (/[a-z]/i.test(ch)) end = out.length;
        }
      }
      return tone && end >= 0 ? out.slice(0, end) + tone + out.slice(end) : out;
    })
    .join("");
}

/**
 * 문제로 낼 뜻에 정답 한자가 섞여 있으면(예: "白白地 · 헛되이") 사전처럼 ～ 로 가린다.
 * 정답에 들어 있는 글자가 이어진 곳을 하나의 ～ 로 바꾼다.
 */
export function maskAnswer(meaning: string, hanzi: string) {
  const chars = [...new Set([...hanzi].filter((ch) => HAN.test(ch)))];
  if (!chars.length) return meaning;
  return meaning.replace(new RegExp(`[${chars.join("")}]+`, "gu"), "～");
}

/** 한자 글자 수 (힌트) */
export function hanCount(hanzi: string) {
  return [...hanzi].filter((ch) => HAN.test(ch)).length;
}

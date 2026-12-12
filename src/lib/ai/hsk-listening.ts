import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { openai, MODELS, reasoning } from "@/lib/openai";
import { HSK_TOPICS, type HskLevel } from "@/lib/hsk";
import { LISTEN_P1, LISTEN_P2, LISTEN_VOICES, lineLabel, scriptText } from "@/lib/hsk-listening";
import type { HskBlank, HskBlankKind, HskListenGroup, HskSpeaker } from "@/lib/types";
import { ttsModel } from "./hsk-audio";
import type { BuiltSet } from "./hsk";

/*
 * HSK 3.0 5급 듣기 출제 (교재 유형을 따른다)
 * 1부분 대화: 짧은 대화 4개(장소·위치 / 직업·신분·관계 / 행동 / 특정 명사·명사구 하나씩) + 긴 대화 1개(2문항)
 * 2부분 단문: 이야기 · 실용문 · 설명문 · 논설문 가운데 2편, 단문마다 3문항
 * 출제 → 형식 검사 → 보기 섞기 → 블라인드 검수(대본만 보고 풀기) → 걸린 문항만 고쳐 재검수 → 그래도 안 되면 새로.
 * 음성은 저장할 때 따로 만든다 (hsk-audio).
 */

const TIME_BUDGET_MS = 200_000;

const P1_KINDS = ["place", "identity", "action", "noun", "detail"] as const;
const P2_KINDS = ["wh", "match", "main", "meaning"] as const;
const SPEAKER = z.enum(["男", "女"]);

const Question = (kinds: readonly [string, ...string[]]) =>
  z.object({
    kind: z.enum(kinds),
    stem: z.string(),
    options: z.array(z.string()),
    answer: z.number().int(),
    evidence: z.string(),
    explanation: z.string(),
    option_notes: z.array(z.string()),
  });
const P1Question = Question(P1_KINDS);
const P2Question = Question(P2_KINDS);
type Q = z.infer<typeof P1Question> | z.infer<typeof P2Question>;

const P1Schema = z.object({
  title: z.string(),
  dialogues: z.array(
    z.object({
      lines: z.array(z.object({ speaker: SPEAKER, text: z.string(), ko: z.string() })),
      questions: z.array(P1Question),
    }),
  ),
});

const P2Schema = z.object({
  title: z.string(),
  passages: z.array(
    z.object({
      genre: z.enum(["이야기", "실용문", "설명문", "논설문"]),
      speaker: SPEAKER,
      sentences: z.array(z.object({ text: z.string(), ko: z.string() })),
      questions: z.array(P2Question),
    }),
  ),
});

const RepairSchema = z.object({
  questions: z.array(
    z.object({
      no: z.number().int(),
      stem: z.string(),
      options: z.array(z.string()),
      answer: z.number().int(),
      evidence: z.string(),
      explanation: z.string(),
      option_notes: z.array(z.string()),
    }),
  ),
});

const VerifySchema = z.object({
  questions: z.array(
    z.object({
      no: z.number().int(),
      choice: z.number().int(),
      acceptable: z.array(z.number().int()),
      reason: z.string(),
    }),
  ),
});
type VerifyRow = z.infer<typeof VerifySchema>["questions"][number];

/** 문항 하나: 묶음 번호와 함께 */
interface Draft {
  group: number;
  q: Q;
}

const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];
function shuffled<T>(xs: readonly T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const norm = (s: string) => s.replace(/[\s，。！？、；：“”‘’"',.!?;:]/g, "");

/* ───────── 출제 지시 ───────── */

const LISTEN_GUIDE = `
[급수 기준: HSK 3.0 5급 듣기]
- 새 HSK(HSK 3.0)의 5급, 중등 단계. 누적 어휘 약 3,600개로 4급보다 한 단계 위, 6급보다는 아래.
- 대화는 일상 · 직장 · 학교 · 서비스 장면의 자연스러운 구어, 단문은 이야기 · 안내 · 설명 · 의견.
- 一旦…就 / 既然…就 / 不仅…而且 / 难怪 / 毕竟 / 居然 / 果然 같은 5급 문형이 자연스럽게 섞인다. 6급 이상의 어려운 성어 · 서면어는 쓰지 않는다.
- 위 단어 · 문형은 수준을 보여 주는 예시일 뿐이다. 일부러 끼워 넣지 않는다.
`.trim();

const COMMON = `
[문항 공통]
- 질문(stem)은 음성으로만 들려준다. 화면에는 보기만 보이므로, 보기만 보고는 답을 알 수 없어야 한다.
- stem 에는 "问：" 을 붙이지 않는다. 남녀는 "男的" / "女的" 로 부른다.
- options: 정확히 4개, 서로 겹치지 않게. 같은 범주 · 같은 문형으로 길이를 비슷하게 (정답만 길거나 자세하지 않게).
- answer: 정답 보기 번호 (0~3). 대본을 한 번 들은 수험생이 하나로 고를 수 있어야 한다.
- evidence: 정답의 단서가 되는 대본 문장을 글자 그대로 복사 (한 문장, 또는 그 일부).
- explanation: 한국어 2~3문장, 교재 해설처럼 세 단계로 쓴다.
  ① 보기를 보고 무엇을 들어야 하는지 (예: "보기가 모두 장소이므로 대화가 일어나는 곳을 짐작하며 듣는다.")
  ② 단서가 된 말을 「」로 인용 (예: "여자가 「我把要还的书都提前放在书架上了」라고 했다.")
  ③ 질문과 이어 정답을 고른다 (예: "질문이 책을 어디에 두었는지 물었으므로 书架上이 정답이다.")
  보기 기호(A~D)는 쓰지 않는다 (보기 순서는 나중에 섞인다). '~다' 평서체.
- option_notes: 보기 4개 각각 한국어 한 문장, "뜻 — 맞거나 틀린 이유" (예: "邮局 우체국 — 남자가 어제 다녀온 곳일 뿐, 지금 있는 곳이 아니다."). options 와 같은 순서.
- 어휘는 HSK 5급 범위. 실제 기출을 베끼지 말고 새로 쓴다.
`.trim();

const P1_TYPE: Record<string, string[]> = {
  place: [
    "장소 — 대화가 일어나는 곳 (问：对话可能发生在哪儿？ / 他们可能在哪儿？). 보기는 장소 명사 4개 (예: 法院 / 超市 / 餐厅 / 邮局).",
    "장소 — 누군가 가려는 곳 · 다녀온 곳 (问：男的打算去哪儿？ / 他们接下来可能会去什么地方？). 보기는 장소 명사 4개.",
    "위치 — 물건이 있는 곳 (问：女的把花盆放在哪儿了？ / 戒指现在在哪儿？). 보기는 '명사+上/下/里/后面/旁边' 4개 (예: 抽屉里 / 门后面 / 书架上 / 沙发下).",
  ],
  identity: [
    "직업 · 신분 (问：男的的职业是什么？ / 女的最可能是做什么的？ / 女的在找谁？). 보기는 직업 명사 4개 (예: 翻译 / 教授 / 记者 / 模特).",
    "관계 (问：他们最可能是什么关系？). 보기는 관계 4개 (예: 同事 / 师生 / 父女 / 同学, 또는 医生和病人 / 老板和员工 …). 호칭(妈妈 / 老婆 / 王老师 …)이나 함께 겪은 일이 단서가 된다.",
  ],
  action: [
    "앞으로 할 행동 (问：男的打算做什么？ / 他们接下来要干什么？). 想 / 要 / 打算 뒤의 말이 단서. 보기는 '동사+목적어' 4개 (예: 做实验 / 报名讲座 / 查询成绩 / 申请交换生).",
    "제안 · 일깨움 (问：女的建议男的做什么？ / 女的提醒男的做什么？). 제안 · 요청한 내용이 단서. 보기는 '동사+목적어' 4개.",
    "지금 · 방금 · 어제 한 행동 (问：女的正在做什么？ / 男的昨天做什么了？ / 女的刚才做了什么？). 现在 / 昨天 / 刚才 같은 시점 표현이 단서. 보기는 '동사+목적어' 4개.",
  ],
  noun: [
    "화제 (问：他们在谈什么？). 보기는 명사구 4개 (예: 化学实验 / 学校风景 / 学校情况 / 音乐表演).",
    "시점 · 날짜 (问：女的什么时候去旅游？ / 男的买的是什么时间的票？). 보기는 시점 4개 (예: 早晨 / 傍晚 / 中午 / 深夜). 대화에 여러 시점이 나오고 질문에 맞는 것은 하나.",
    "특정 물건 · 자료 · 부위 (问：男的想看什么书？ / 男的接下来需要提供什么材料？ / 男的哪儿不舒服？). 보기는 명사구 4개.",
  ],
};

function p1System(level: HskLevel) {
  return `
당신은 HSK ${level}급 듣기 문제 출제위원입니다. 한국어 화자를 위한 연습 문제를 새로 만듭니다.
형식: 듣기 1부분(对话). 짧은 대화 ${LISTEN_P1.short}개는 대화마다 1문항, 긴 대화 ${LISTEN_P1.long}개는 2문항. 수험생은 대화와 질문을 한 번 듣고, 시험지에 인쇄된 보기 4개 중에서 고른다.

${LISTEN_GUIDE}

[대화]
- 간체자, 표준 중국어 구어. 남녀(男 / 女)가 번갈아 말한다. 咱们 / 挺…的 / 吧 / 呢 / 啊 / 哎呀 처럼 실제 대화다운 말투.
- 짧은 대화: 정확히 ${LISTEN_P1.shortTurns[0]}마디 (예: 男 → 女 → 男 → 女). 한 마디는 1~2문장, 12~40자.
- 긴 대화: ${LISTEN_P1.longTurns[0]}~${LISTEN_P1.longTurns[1]}마디, 모두 160~260자. 첫 문항은 대화 앞부분, 둘째 문항은 뒷부분에서 단서가 나온다 (문항 순서 = 대화 순서).
- 대화마다 장면을 다르게 한다 (집 · 회사 · 학교 · 가게 · 병원 · 은행 · 교통 · 여행 · 방송국 · 도서관 …).
- 일부러 헷갈리게: 보기 가운데 둘 이상은 대화에 실제로 나오거나 대화와 관련 있는 말이어야 한다 (예: 지금 있는 곳은 邮局인데 남자가 어제 超市에 다녀왔다고 말한다). 질문이 묻는 것과 대상 · 시점 · 사람이 어긋나는 보기로 함정을 만든다.
- 정답은 대화에서 그대로 들리거나, 관련 표현으로 짐작할 수 있다 (예: 还书 · 借书证 → 图书馆, 咱们毕业已经五年了 → 同学). 짐작형은 단서가 둘 이상 있게.
- ko: 그 마디의 자연스러운 한국어 번역.

[유형 — 교재 1부분 유형 01~04]
- place: 장소 · 위치 / identity: 직업 · 신분 · 관계 / action: 행동 / noun: 특정 명사 · 명사구
- detail: 긴 대화의 둘째 문항. 대화 뒷부분의 상황 · 계획 · 이유 · 상태를 묻는다 (问：关于男的，可以知道什么？ / 女的为什么不能去？ / 楼下怎么了？). 보기는 5~10자 짧은 문장 4개 (예: 没空和男的吃饭 / 只录半天的节目 / 将担任节目主持人 / 计划去拜访男的的公司).
- 사용자가 알려 주는 문항 구성을 그대로 따른다.

${COMMON}

[출력]
- title: 긴 대화의 화제를 담은 짧은 중국어 제목.
- dialogues: 짧은 대화 ${LISTEN_P1.short}개를 먼저, 긴 대화를 마지막에. 대화마다 lines(speaker, text, ko)와 questions.
- text · stem · options · evidence 는 중국어, 나머지는 한국어.
`.trim();
}

function p1Plan(topic: string) {
  const kinds = shuffled(["place", "identity", "action", "noun"] as const);
  const longFirst = pick(["place", "identity", "action", "noun"] as const);
  const lines = kinds.map(
    (k, i) => `${i + 1}번 (짧은 대화, ${pick(["男", "女"])}가 먼저 말함): ${k} — ${pick(P1_TYPE[k])}`,
  );
  lines.push(
    `${LISTEN_P1.short + 1}~${LISTEN_P1.short + 2}번 (긴 대화, 화제: ${topic}): ${LISTEN_P1.short + 1}번 ${longFirst} — ${pick(P1_TYPE[longFirst])} / ${LISTEN_P1.short + 2}번 detail`,
  );
  return lines.join("\n");
}

const P2_GENRES = {
  이야기:
    "이야기 — 일상의 에피소드나 옛 인물의 일화로 교훈 · 유머를 준다. 인물과 사건의 전개 · 결과가 중요하다. 문항은 내용 순서를 따르고, 마지막은 흔히 '这段话主要想告诉我们什么？'.",
  실용문:
    "실용문 — 안내 방송 · 공지 · 광고. 첫 문장에 인사말이나 멘트 (大家好 / 尊敬的住户 / 各位乘客 / 欢迎…). 장소 · 날짜 · 대상 · 주의 사항을 차례로 알린다. 문항은 그런 세부 내용을 묻는다.",
  설명문:
    "설명문 — 일반 상식 · 전문 지식 · 중국 관련 객관 정보. 대상의 특징 · 쓰임 · 원리를 설명한다. 조금 전문적인 어휘가 섞인다. 문항은 세부 특징과 '这段话中“…”说明什么？' 같은 의미 파악.",
  논설문:
    "논설문 — 교육 · 사회 문제에 대한 화자의 주장 · 의견. 뒷받침하는 짧은 이야기나 예시가 들어간다. 화자의 의견은 처음과 끝에 나온다. 문항은 세부 내용과 '这段话主要想告诉我们什么？' / '说话人对…有什么看法？'.",
} as const;
type P2Genre = keyof typeof P2_GENRES;

function p2System(level: HskLevel) {
  return `
당신은 HSK ${level}급 듣기 문제 출제위원입니다. 한국어 화자를 위한 연습 문제를 새로 만듭니다.
형식: 듣기 2부분(短文). 한 사람이 읽는 단문 ${LISTEN_P2.passages}편, 단문마다 ${LISTEN_P2.questions}문항. 수험생은 단문과 질문을 한 번 듣고, 시험지에 인쇄된 보기 4개 중에서 고른다.

${LISTEN_GUIDE}

[단문]
- 간체자, 표준 중국어. 한 편에 ${LISTEN_P2.length[0]}~${LISTEN_P2.length[1]}자, 들어서 이해할 수 있게 문장을 너무 길게 만들지 않는다.
- sentences: 단문을 문장 단위로 나눈 것 (문장부호 포함, 이어 붙이면 단문 전체). 문장마다 ko(한국어 번역).
- speaker: 읽는 사람의 성별 (1인칭 이야기면 그 사람에 맞게).
- 사실처럼 단정하기 어려운 수치 · 고유명사는 지어내지 않는다 ("某市" "一家公司"). 옛 인물 일화는 널리 알려진 이야기를 새 말로.
- 글의 종류(genre)는 사용자가 정해 준 대로:
${Object.values(P2_GENRES)
  .map((g) => `  - ${g}`)
  .join("\n")}

[유형 — 교재 2부분 질문 형태]
- wh: 의문사로 묻는 세부 내용 (老人觉得豆腐的味道怎么样？ / 周围人为什么担心那个小伙子？ / 夏令营将在什么时候进行？ / 竹子为什么会被用来盖房子？).
- match: 일치 (关于徐悲鸿，可以知道什么？ / 根据这段话，下列哪项正确？).
- main: 중심 내용 (这段话主要想告诉我们什么？ / 这段话主要谈的是什么？). 단문의 마지막 문항으로만.
- meaning: 단문 속 말의 뜻 (这段话中“食不可无笋”说明什么？).
- 단문마다 ${LISTEN_P2.questions}문항, 단문의 내용 순서를 따른다. 사용자가 알려 주는 구성을 따른다.
- 단문은 한 사람이 읽는 글이므로 질문에서 "男的" / "女的" 로 부르지 않는다. 읽는 사람은 "说话人", 이야기 속 인물은 이름이나 "他" / "她" / "那个人" 으로 부른다 (예: 说话人对…有什么看法？ / 关于那个小伙子，可以知道什么？).
- 보기는 4~14자의 짧은 문장 4개 (예: 墨子对学生很宽容 / 耕柱子总让墨子失望 / 耕柱子没得到老师信任 / 墨子最喜欢的学生是耕柱子). 5급이라 정답은 단서 문장의 핵심어를 그대로 쓰거나 살짝 바꿔 말한다.
- 오답은 반대로 뒤집기 · 과장(都 / 一定 / 完全 / 只) · 단문에 없는 내용 · 대상 바꾸기를 섞는다. 단문에 나온 말을 섞어 그럴듯하게.

${COMMON}

[출력]
- title: 첫 단문의 화제를 담은 짧은 중국어 제목.
- passages: 정해 준 순서대로 ${LISTEN_P2.passages}편.
- text · stem · options · evidence 는 중국어, 나머지는 한국어.
`.trim();
}

function p2Plan(topic: string) {
  const genres = shuffled(Object.keys(P2_GENRES) as P2Genre[]).slice(0, LISTEN_P2.passages);
  return genres
    .map((g, i) => {
      const from = i * LISTEN_P2.questions + 1;
      const shape =
        g === "실용문"
          ? pick(["wh 2개, match 1개", "wh 1개, match 1개, wh 1개"])
          : g === "설명문"
            ? pick(["match 1개, wh 1개, meaning 1개", "wh 1개, wh 1개, match 1개", "match 1개, wh 1개, main 1개"])
            : pick(["match 1개, wh 1개, main 1개", "wh 1개, match 1개, main 1개", "wh 1개, meaning 1개, main 1개"]);
      return `${from}~${from + LISTEN_P2.questions - 1}번: ${g}${i === 0 ? ` (화제: ${topic})` : " (첫 단문과 다른 화제)"} — 문항 ${shape}`;
    })
    .join("\n");
}

const VERIFY_SYSTEM = `
당신은 중국어 원어민 교사이자 HSK 듣기 문제 검수자입니다. 듣기 문제를 대본으로 받아 정답 없이 수험생처럼 풉니다.
수험생은 대본을 한 번 듣고 질문을 들은 뒤 보기만 보고 고른다는 점을 생각한다.
각 문항에 대해:
- choice: 정답 보기 번호 (0~3).
- acceptable: 대본을 근거로 정답이라고 방어할 수 있는 보기 번호를 모두. 대본과 어긋나거나 근거가 없으면 넣지 않는다. 엄격하게 판단한다.
- reason: 한국어 한 문장.
`.trim();

/* ───────── 형식 검사 · 정리 ───────── */

type P1 = z.infer<typeof P1Schema>;
type P2 = z.infer<typeof P2Schema>;

function questionProblem(q: Q, label: string, maxLen: number): string | null {
  if (q.options.length !== 4 || q.option_notes.length !== 4) return `${label} 보기 수`;
  const opts = q.options.map((o) => o.trim());
  if (new Set(opts).size !== 4 || opts.some((o) => !o)) return `${label} 보기 중복`;
  if (opts.some((o) => [...o].length > maxLen)) return `${label} 보기가 너무 김`;
  if (!(q.answer >= 0 && q.answer <= 3)) return `${label} 정답 번호`;
  if (!q.stem.trim()) return `${label} 질문 없음`;
  return null;
}

function checkP1(g: P1): string | null {
  const want = LISTEN_P1.short + LISTEN_P1.long;
  if (g.dialogues.length !== want) return `대화 ${g.dialogues.length}개`;
  for (const [i, d] of g.dialogues.entries()) {
    const long = i >= LISTEN_P1.short;
    const [lo, hi] = long ? LISTEN_P1.longTurns : LISTEN_P1.shortTurns;
    if (d.lines.length < lo || d.lines.length > hi + 1) return `${i + 1}번째 대화 ${d.lines.length}마디`;
    if (d.lines.some((l) => !l.text.trim())) return `${i + 1}번째 대화 빈 줄`;
    if (new Set(d.lines.map((l) => l.speaker)).size < 2) return `${i + 1}번째 대화 한 사람만 말함`;
    if (d.questions.length !== (long ? 2 : 1)) return `${i + 1}번째 대화 문항 ${d.questions.length}개`;
    for (const q of d.questions) {
      const p = questionProblem(q, `${i + 1}번째 대화`, q.kind === "detail" ? 14 : 9);
      if (p) return p;
    }
  }
  return null;
}

function checkP2(g: P2): string | null {
  if (g.passages.length !== LISTEN_P2.passages) return `단문 ${g.passages.length}편`;
  for (const [i, p] of g.passages.entries()) {
    const len = [...norm(p.sentences.map((s) => s.text).join(""))].length;
    if (len < LISTEN_P2.length[0] * 0.7 || len > LISTEN_P2.length[1] * 1.4) return `${i + 1}번째 단문 ${len}자`;
    if (p.sentences.length < 4) return `${i + 1}번째 단문 문장 ${p.sentences.length}개`;
    if (p.questions.length !== LISTEN_P2.questions) return `${i + 1}번째 단문 문항 ${p.questions.length}개`;
    for (const q of p.questions) {
      const e = questionProblem(q, `${i + 1}번째 단문`, 16);
      if (e) return e;
    }
  }
  return null;
}

/** 대본 묶음 + 문항 초안 (번호 순서대로) */
function toGroups(part: number, g: P1 | P2): { groups: HskListenGroup[]; drafts: Draft[] } {
  const groups: HskListenGroup[] = [];
  const drafts: Draft[] = [];
  let no = 1;
  if (part === 1) {
    for (const d of (g as P1).dialogues) {
      const nos = d.questions.map(() => no++);
      groups.push({
        nos,
        intro: nos.length > 1 ? `第${nos[0]}到${nos[nos.length - 1]}题，请听下面一段对话。` : "",
        lines: d.lines.map((l) => ({ speaker: l.speaker, text: l.text.trim() })),
        ko: d.lines.map((l) => l.ko.trim()),
      });
      d.questions.forEach((q) => drafts.push({ group: groups.length - 1, q }));
    }
  } else {
    for (const p of (g as P2).passages) {
      const nos = p.questions.map(() => no++);
      groups.push({
        nos,
        intro: `第${nos[0]}到${nos[nos.length - 1]}题，请听下面一段话。`,
        lines: p.sentences.map((s) => ({ speaker: p.speaker as HskSpeaker, text: s.text.trim() })),
        ko: p.sentences.map((s) => s.ko.trim()),
        genre: p.genre,
      });
      p.questions.forEach((q) => drafts.push({ group: groups.length - 1, q }));
    }
  }
  return { groups, drafts };
}

const groupText = (g: HskListenGroup) => g.lines.map((l) => (g.genre ? l.text : `${lineLabel(l.speaker)}${l.text}`)).join(g.genre ? "" : "\n");

/** 보기를 섞어 정답 위치를 고르게. 근거는 대본에 그대로 있을 때만 남긴다 (화면에서 칠하므로) */
function toBlank(q: Omit<Q, "kind"> & { kind: string }, no: number, group: HskListenGroup): HskBlank {
  const order = shuffled([0, 1, 2, 3]);
  const raw = q.evidence.trim().replace(/^(男|女)[：:]/, "");
  const line = group.lines.find((l) => norm(l.text).includes(norm(raw)) && norm(raw).length > 0);
  // 근거가 한 줄 안에 있으면 그 줄에서 실제 글자 그대로 (문장부호가 조금 달라도)
  const evidence = line ? (line.text.includes(raw) ? raw : line.text) : "";
  return {
    no,
    kind: q.kind as HskBlankKind,
    stem: q.stem.trim().replace(/^问[：:]/, ""),
    options: order.map((k) => q.options[k].trim().replace(/[。.]$/, "")),
    option_notes: order.map((k) => q.option_notes[k].trim()),
    answer: order.indexOf(q.answer),
    explanation: q.explanation.trim(),
    evidence,
  };
}

/* ───────── 검수 · 고치기 ───────── */

function problemText(groups: HskListenGroup[], blanks: HskBlank[], only?: number[]) {
  return groups
    .filter((g) => !only || g.nos.some((n) => only.includes(n)))
    .map((g) => {
      const qs = blanks.filter((b) => g.nos.includes(b.no) && (!only || only.includes(b.no)));
      return [
        `[대본 ${g.nos.join("·")}번]`,
        groupText(g),
        ...qs.flatMap((b) => [`${b.no}. 问：${b.stem}`, ...b.options.map((o, i) => `  ${i}) ${o}`)]),
      ].join("\n");
    })
    .join("\n\n");
}

async function verifyBlind(groups: HskListenGroup[], blanks: HskBlank[], only?: number[]) {
  const model = MODELS.report;
  const res = await openai().responses.parse({
    model,
    ...reasoning(model, "low"),
    input: [
      { role: "system", content: VERIFY_SYSTEM },
      { role: "user", content: problemText(groups, blanks, only) },
    ],
    text: { format: zodTextFormat(VerifySchema, "hsk_listen_verify") },
  });
  if (!res.output_parsed) throw new Error("검수 결과를 해석하지 못했습니다.");
  return res.output_parsed.questions;
}

function failed(blanks: HskBlank[], result: VerifyRow[], only?: number[]) {
  return blanks
    .filter((b) => !only || only.includes(b.no))
    .filter((b) => {
      const v = result.find((r) => r.no === b.no);
      return !v || v.choice !== b.answer || v.acceptable.some((a) => a !== b.answer);
    })
    .map((b) => b.no);
}

async function repair(system: string, groups: HskListenGroup[], blanks: HskBlank[], result: VerifyRow[], bad: number[]) {
  const model = MODELS.report;
  const feedback = bad
    .map((no) => {
      const b = blanks.find((x) => x.no === no)!;
      const v = result.find((r) => r.no === no);
      const also = v ? v.acceptable.filter((a) => a !== b.answer).map((a) => `「${b.options[a]}」`) : [];
      return [
        `${no}번 (${b.kind}) 问：${b.stem}`,
        ...b.options.map((o, i) => `  ${i}) ${o}${i === b.answer ? "  ← 정답" : ""}`),
        v && v.choice !== b.answer ? `  검수자는 「${b.options[v.choice]}」를 골랐음.` : "",
        also.length ? `  검수자가 함께 정답으로 방어할 수 있다고 본 보기: ${also.join(", ")}` : "",
        v ? `  검수 의견: ${v.reason}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");
  const res = await openai().responses.parse({
    model,
    ...reasoning(model, "low"),
    input: [
      { role: "system", content: system },
      {
        role: "user",
        content: [
          "아래 대본의 일부 문항에서 정답이 하나로 모이지 않았습니다. 대본은 그대로 두고, 지적된 문항만 다시 만드세요.",
          "- 유형은 그대로. 정답은 대본의 한 문장으로 근거를 댈 수 있게, 오답은 대본과 분명히 어긋나게.",
          "- 검수자가 함께 방어할 수 있다고 본 보기는 빼거나 대본과 확실히 어긋나게 고친다.",
          "- 지적된 문항만 questions 에 담고, no 에 원래 번호를 넣는다.",
          "",
          problemText(groups, blanks, bad),
          "",
          "[검수 결과]",
          feedback,
        ].join("\n"),
      },
    ],
    text: { format: zodTextFormat(RepairSchema, "hsk_listen_repair") },
  });
  return (res.output_parsed?.questions ?? []).filter(
    (q) =>
      bad.includes(q.no) &&
      q.options.length === 4 &&
      q.option_notes.length === 4 &&
      new Set(q.options.map((o) => o.trim())).size === 4 &&
      q.answer >= 0 &&
      q.answer <= 3 &&
      q.stem.trim(),
  );
}

/* ───────── 실행 ───────── */

export async function buildListeningSet(opts: {
  level: HskLevel;
  part: number;
  topic?: string | null;
  avoidTitles?: string[];
}): Promise<BuiltSet> {
  const { level, part } = opts;
  const topic = opts.topic || pick(HSK_TOPICS);
  const system = part === 1 ? p1System(level) : p2System(level);
  const problems: string[] = [];
  const began = Date.now();
  const left = () => TIME_BUDGET_MS - (Date.now() - began);
  let calls = 0;

  for (let attempt = 1; attempt <= 2 && left() > 90_000; attempt++) {
    const t0 = Date.now();
    const model = MODELS.report;
    const user = [
      `주제: ${topic}`,
      "[문항 구성]",
      part === 1 ? p1Plan(topic) : p2Plan(topic),
      opts.avoidTitles?.length ? `최근 출제한 제목과 겹치지 않게: ${opts.avoidTitles.join(" / ")}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    const res = await openai().responses.parse({
      model,
      ...reasoning(model, "low"),
      input: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      text: {
        format: part === 1 ? zodTextFormat(P1Schema, "hsk_listen_p1") : zodTextFormat(P2Schema, "hsk_listen_p2"),
      },
    });
    calls++;
    const g = res.output_parsed as P1 | P2 | null;
    const shape = !g ? "해석 실패" : part === 1 ? checkP1(g as P1) : checkP2(g as P2);
    if (shape || !g) {
      problems.push(`형식: ${shape}`);
      console.info(`[hskL${part}] 출제#${attempt} ${Date.now() - t0}ms, 형식 탈락: ${shape}`);
      continue;
    }
    const { groups, drafts } = toGroups(part, g);
    let blanks = drafts.map((d, i) => toBlank(d.q, i + 1, groups[d.group]));
    const t1 = Date.now();
    let result = await verifyBlind(groups, blanks);
    calls++;
    let bad = failed(blanks, result);
    console.info(`[hskL${part}] 출제#${attempt} ${t1 - t0}ms, 검수 ${Date.now() - t1}ms, 걸림 [${bad.join(",")}]`);

    for (let round = 1; bad.length && round <= 2 && left() > 40_000; round++) {
      const t2 = Date.now();
      const fixed = await repair(system, groups, blanks, result, bad).catch(() => []);
      calls++;
      if (!fixed.length) break;
      const checking = fixed.map((f) => f.no);
      blanks = blanks.map((b) => {
        const f = fixed.find((x) => x.no === b.no);
        const group = groups.find((x) => x.nos.includes(b.no))!;
        return f ? toBlank({ ...f, kind: b.kind }, b.no, group) : b;
      });
      const recheck = await verifyBlind(groups, blanks, checking);
      calls++;
      result = [...result.filter((r) => !checking.includes(r.no)), ...recheck];
      bad = failed(blanks, result);
      console.info(`[hskL${part}]  고치기#${round} ${Date.now() - t2}ms, 걸림 [${bad.join(",")}]`);
    }

    if (bad.length) {
      problems.push(`검수: ${bad.join(",")}번 정답이 하나로 모이지 않음`);
      continue;
    }
    console.info(`[hskL${part}] 완성 ${Date.now() - began}ms, 호출 ${calls}회`);
    return {
      section: "listening",
      level,
      part,
      topic,
      title: g.title.trim(),
      passage: scriptText(groups),
      translation_ko: groups.map((x) => x.ko.join(x.genre ? " " : "\n")).join("\n\n"),
      blanks,
      choices: null,
      script: { groups, voices: LISTEN_VOICES, tts_model: ttsModel() },
      verify: {
        attempts: calls,
        result: result.sort((a, b) => a.no - b.no).map(({ no, choice, acceptable, reason }) => ({ no, choice, acceptable, reason })),
      },
      model,
    };
  }
  throw new Error(`좋은 문제를 만들지 못했습니다. 잠시 뒤 다시 시도하세요. (${problems.join(" / ") || "시간 초과"})`);
}

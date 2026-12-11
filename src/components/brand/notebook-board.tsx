"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Check, Languages, Library, PenLine, Sparkles } from "lucide-react";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { cn } from "@/lib/utils";
import {
  NB_COLORS,
  NB_CONTRAST,
  NB_DARK,
  NB_LIGHT,
  NB_MARKS,
  NB_TOKEN_LABELS,
  NbMark,
  NbTile,
  NbWordmark,
  type NbMarkId,
  type NbTokens,
} from "./notebook-marks";

const vars = (t: NbTokens) =>
  Object.entries(t)
    .map(([k, v]) => `${k}:${v};`)
    .join("");

/** 보드 전체를 시안 A 색으로 (사이트 테마를 따라간다). 앱 전체 색은 그대로 B */
const SCOPE_CSS = `.nb-scope{${vars(NB_LIGHT)}--dot-ring:#1F2A44;}[data-theme="dark"] .nb-scope{${vars(NB_DARK)}--dot-ring:transparent;}`;

const MONO: React.CSSProperties = { fontFamily: "var(--font-nb-mono), var(--font-mono)" };
/** 한글 제목: 도서관과 같은 Noto Serif KR (함렛 한글은 고딕에 가까워 글자 로고에만 쓴다) */
const SERIF = "var(--font-nb-ko), var(--font-serif)";

/** 모눈종이 배경 */
const GRID: React.CSSProperties = {
  backgroundImage:
    "linear-gradient(var(--grid) 1px, transparent 1px), linear-gradient(90deg, var(--grid) 1px, transparent 1px)",
  backgroundSize: "18px 18px",
};

type PairId = "notebook" | "lab";
type HeadingStyle = { fontFamily: string; fontWeight: number };
const PAIRS: { id: PairId; name: string; desc: string; heading: HeadingStyle; recommended?: boolean }[] = [
  {
    id: "notebook",
    name: "연구 노트",
    desc: "제목 Noto Serif KR(명조), 본문 Pretendard, 숫자 · 라벨 IBM Plex Mono",
    heading: { fontFamily: SERIF, fontWeight: 600 },
    recommended: true,
  },
  {
    id: "lab",
    name: "실험 기록",
    desc: "제목 · 본문 Pretendard, 숫자 · 라벨 IBM Plex Mono",
    heading: { fontFamily: "var(--font-sans)", fontWeight: 600 },
  },
];

function scoped(tokens: NbTokens, dark: boolean) {
  return { ...tokens, "--dot-ring": dark ? "transparent" : "#1F2A44" } as React.CSSProperties;
}

export function NotebookBoard() {
  const [mark, setMark] = React.useState<NbMarkId>("plot");
  const [pair, setPair] = React.useState<PairId>("notebook");
  const heading = PAIRS.find((p) => p.id === pair)!.heading;

  return (
    <div className="nb-scope min-h-dvh bg-background text-foreground">
      <style dangerouslySetInnerHTML={{ __html: SCOPE_CSS }} />
      <div className="mx-auto max-w-5xl px-4 py-10 md:px-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Link
              href="/design/brand"
              className="inline-flex items-center gap-1 text-caption text-muted transition-colors hover:text-foreground"
            >
              <ArrowLeft className="size-3.5" /> 브랜드 B · 매일의 점 (적용 중)
            </Link>
            <h1 className="mt-2 text-title font-semibold tracking-tight">브랜드 시안 A · 관찰 노트</h1>
            <p className="mt-1 text-caption text-muted">
              비교용 시안이에요. 이 페이지만 A 색으로 보이고, 앱에는 B가 적용돼 있어요. 로고와 글꼴을 고르면 아래
              미리보기가 바뀌어요.
            </p>
          </div>
          <ThemeToggle />
        </header>

        <Hero mark={mark} heading={heading} />

        <Section title="1. 로고 후보" hint="눌러서 고르기">
          <div className="grid gap-3 md:grid-cols-3">
            {NB_MARKS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMark(m.id)}
                aria-pressed={mark === m.id}
                className={cn(
                  "rounded-xl border bg-surface p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                  mark === m.id ? "border-accent ring-1 ring-accent" : "border-border hover:border-border-strong",
                )}
              >
                <div className="flex gap-2">
                  <NbTile id={m.id} size={88} />
                  <NbTile id={m.id} size={88} tone="paper" />
                </div>
                <div className="mt-3 flex items-end gap-2.5">
                  {[32, 24, 16].map((s) => (
                    <NbTile key={s} id={m.id} size={s} />
                  ))}
                  <span className="mx-1 h-6 w-px bg-border" />
                  {[32, 24, 16].map((s) => (
                    <NbTile key={s} id={m.id} size={s} tone="paper" />
                  ))}
                </div>
                <div className="mt-4 flex items-center gap-2">
                  <p className="text-heading font-semibold">{m.name}</p>
                  {m.recommended && <Badge>추천</Badge>}
                  {mark === m.id && <Check className="ml-auto size-4 text-accent" />}
                </div>
                <p className="mt-1 text-caption leading-relaxed text-muted">{m.desc}</p>
              </button>
            ))}
          </div>
          <p className="mt-3 text-caption text-subtle">
            종이 바탕에서는 형광펜 점이 거의 안 보여서(1.4:1) 잉크 테두리를 둘렀어요. 실제 형광펜처럼 늘 잉크와 함께 써요.
          </p>
        </Section>

        <Section title="2. 글자 로고">
          <div className="grid gap-3 md:grid-cols-2">
            <div style={{ ...scoped(NB_DARK, true), ...GRID }} className="rounded-xl bg-background p-6 text-foreground">
              <NbWordmark className="text-[64px]" />
              <Lockup mark={mark} dark className="mt-7" />
            </div>
            <div
              style={{ ...scoped(NB_LIGHT, false), ...GRID }}
              className="rounded-xl border border-border bg-background p-6 text-foreground"
            >
              <NbWordmark className="text-[64px]" />
              <Lockup mark={mark} className="mt-7" />
            </div>
          </div>
          <ul className="mt-4 space-y-1.5 text-caption leading-relaxed text-muted">
            <li>
              · 명조로 쓴 <b className="font-semibold text-foreground">daily</b> 아래에 형광펜을 한 번 그었어요. 손으로 쓴
              연구 노트의 제목 같은 느낌이에요.
            </li>
            <li>
              · 이름을 바꾼다면 &lsquo;필드노트&rsquo; · &lsquo;관찰일지&rsquo;도 어울리지만, 같은 글자 로고에 Daily를 그대로
              두는 쪽을 추천해요.
            </li>
          </ul>
        </Section>

        <Section title="3. 색">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {NB_COLORS.map((c) => (
              <div key={c.hex} className="overflow-hidden rounded-xl border border-border bg-surface">
                <div className="h-24 border-b border-border" style={{ background: c.hex }} />
                <div className="p-3">
                  <p className="text-body font-semibold">{c.name}</p>
                  <p className="text-micro text-subtle" style={MONO}>
                    {c.hex}
                  </p>
                  <p className="mt-1.5 text-caption leading-snug text-muted">{c.use}</p>
                </div>
              </div>
            ))}
          </div>
          <TokenRow title="라이트 · 종이" tokens={NB_LIGHT} />
          <TokenRow title="다크 · 밤의 연구실" tokens={NB_DARK} />
          <div className="mt-5 flex flex-wrap gap-1.5">
            {NB_CONTRAST.map((n) => (
              <span key={n.label} className="rounded-full border border-border bg-surface px-2.5 py-1 text-micro text-muted">
                {n.label} <b className="font-semibold text-foreground">{n.ratio}</b>
              </span>
            ))}
          </div>
          <p className="mt-2 text-caption text-subtle">
            링크 · 강조 글자는 만년필 파랑, 중요한 문장은 형광 배경 위 잉크 글자로 나눴어요.
          </p>
        </Section>

        <Section title="4. 글꼴" hint="눌러서 고르기">
          <div className="grid gap-3 md:grid-cols-2">
            {PAIRS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPair(p.id)}
                aria-pressed={pair === p.id}
                className={cn(
                  "rounded-xl border bg-surface p-5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                  pair === p.id ? "border-accent ring-1 ring-accent" : "border-border hover:border-border-strong",
                )}
              >
                <div className="flex items-center gap-2">
                  <p className="text-heading font-semibold">{p.name}</p>
                  {p.recommended && <Badge>추천</Badge>}
                  {pair === p.id && <Check className="ml-auto size-4 text-accent" />}
                </div>
                <p className="mt-0.5 text-caption text-muted">{p.desc}</p>
                <p className="mt-5 text-[26px] font-semibold leading-tight tracking-tight" style={p.heading}>
                  오늘은 무엇을 관찰했나요
                </p>
                <p className="mt-2 text-body leading-relaxed text-muted">
                  아무렇게나 적어도 감정 · 사건 · 상황이 관찰 기록으로 남고,{" "}
                  <Hi>쌓인 기록에서 중요한 한 줄</Hi>을 찾아 줘요.
                </p>
                <div className="mt-4 flex items-baseline gap-4 border-t border-border pt-4" style={MONO}>
                  <span className="text-[28px] font-medium leading-none">27</span>
                  <span className="text-[28px] font-medium leading-none">137</span>
                  <span className="text-[28px] font-medium leading-none text-accent">6.2</span>
                  <span className="ml-auto text-micro uppercase tracking-wider text-subtle">obs. no.137</span>
                </div>
              </button>
            ))}
          </div>
        </Section>

        <Section title="5. 앱에 입혀 보기">
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <p className="mb-2 text-caption font-medium text-muted">라이트</p>
              <AppPreview tokens={NB_LIGHT} dark={false} mark={mark} heading={heading} />
            </div>
            <div>
              <p className="mb-2 text-caption font-medium text-muted">다크</p>
              <AppPreview tokens={NB_DARK} dark mark={mark} heading={heading} />
            </div>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <HomeScreen mark={mark} />
            <BrowserTabs mark={mark} />
          </div>
        </Section>

        <Section title="6. 지금 적용된 B와 비교">
          <ul className="space-y-2 text-body leading-relaxed">
            <Note>
              <b className="font-semibold">성격</b>: B는 꾸준히 쌓는 따뜻한 밤, A는 차분히 들여다보는 연구 노트예요. A가
              &lsquo;나를 연구하는 도구&rsquo;라는 문장과 더 바로 이어지고, B가 매일 쓰는 앱으로서 더 다정해요.
            </Note>
            <Note>
              <b className="font-semibold">형광펜 규칙</b>: 노랑은 종이 위에서 글자가 될 수 없어서, 강조는 늘 &lsquo;형광 배경 + 잉크
              글자&rsquo;로만 써요. AI 리포트에서 중요한 문장을 칠하는 식으로 쓰면 가장 잘 살아요.
            </Note>
            <Note>
              <b className="font-semibold">감정 색</b>: 형광펜 노랑이 &lsquo;기쁨&rsquo;(금색)과 가까워요. A로 바꾸면 기쁨을 다시
              호박색 쪽으로 돌리고 색각 검증을 다시 돌려야 해요.
            </Note>
            <Note>
              <b className="font-semibold">글꼴</b>: 한글 제목은 도서관에서 이미 쓰는 Noto Serif KR이라 새로 받을 한글 글꼴이
              없어요. 글자 로고의 함렛과 숫자의 IBM Plex Mono만 더해져요.
            </Note>
            <Note>
              <b className="font-semibold">바꾸는 범위</b>: B 적용 때와 같아요. 색 토큰 · 로고 · 글자 로고 · 앱 아이콘 ·
              파비콘을 갈아 끼우면 되고, 구조는 이미 브랜드 파일로 나눠 둬서 빠르게 바꿀 수 있어요.
            </Note>
          </ul>
        </Section>
      </div>
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="mt-14">
      <div className="mb-4 flex items-baseline gap-2">
        <h2 className="text-heading font-semibold">{title}</h2>
        {hint && <span className="text-caption text-subtle">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full bg-accent-soft px-2 py-0.5 text-micro font-medium text-foreground">{children}</span>
  );
}

/** 형광펜으로 칠한 글자 */
function Hi({ children }: { children: React.ReactNode }) {
  return (
    <mark className="rounded-[3px] px-0.5 text-foreground [box-decoration-break:clone]" style={{ background: "var(--accent-soft)" }}>
      {children}
    </mark>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <span className="mt-[0.55em] h-2 w-3 shrink-0 -rotate-6 rounded-[2px] bg-[var(--hi)]" />
      <span className="text-muted">{children}</span>
    </li>
  );
}

function Hero({ mark, heading }: { mark: NbMarkId; heading: HeadingStyle }) {
  return (
    <div
      style={{ ...scoped(NB_DARK, true), ...GRID }}
      className="mt-8 grid items-center gap-8 overflow-hidden rounded-2xl bg-background px-6 py-10 text-foreground md:grid-cols-[auto_1fr] md:px-12"
    >
      <NbMark id={mark} ink="var(--fg)" hi="var(--hi)" className="size-32 md:size-40" />
      <div>
        <p className="text-micro uppercase tracking-[0.2em] text-muted" style={MONO}>
          field note · obs. no.137 · 2026.12.11
        </p>
        <NbWordmark className="mt-3 text-[56px] md:text-[72px]" />
        <p
          className="mt-5 max-w-md text-[22px] font-semibold leading-snug tracking-tight md:text-[26px]"
          style={heading}
        >
          나는 연구자이자, 연구 대상.
          <br />
          매일을 관찰하고 <Hi>한 줄</Hi>을 남겨요.
        </p>
      </div>
    </div>
  );
}

function Lockup({ mark, dark, className }: { mark: NbMarkId; dark?: boolean; className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <AppMark mark={mark} size={40} dark={dark} />
      <NbWordmark className="text-[30px]" />
      <span className="h-7 w-px bg-border-strong" />
      <span className="text-micro uppercase leading-tight tracking-wider text-muted" style={MONO}>
        field
        <br />
        note
      </span>
    </div>
  );
}

/** 앱 안의 로고: 주요 버튼 색 바탕 (라이트는 잉크 타일, 다크는 종이 타일) */
function AppMark({ mark, size, dark }: { mark: NbMarkId; size: number; dark?: boolean }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center bg-primary"
      style={{ width: size, height: size, borderRadius: size * 0.24 }}
      aria-hidden
    >
      <NbMark id={mark} ink="var(--primary-fg)" hi="var(--hi)" onLight={dark} small={size <= 24} className="size-[80%]" />
    </span>
  );
}

function TokenRow({ title, tokens }: { title: string; tokens: NbTokens }) {
  return (
    <div className="mt-6">
      <p className="mb-2 text-caption font-medium text-muted">{title}</p>
      <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
        {NB_TOKEN_LABELS.map(([k, label]) => (
          <div key={k} className="space-y-1">
            <div className="h-10 rounded-md border border-border" style={{ background: tokens[k] }} />
            <p className="text-micro font-medium">{label}</p>
            <p className="text-[10px] text-subtle" style={MONO}>
              {tokens[k]}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

/** 지난 2주 기록 강도를 모눈 위에 그린 작은 선 (마지막 점이 오늘) */
const SPARK = [3, 4, 2, 0, 3, 5, 4, 3, 2, 0, 4, 3, 5, 4];
function Sparkline({ className }: { className?: string }) {
  const W = 200;
  const H = 44;
  const step = W / (SPARK.length - 1);
  const pts = SPARK.map((v, i) => [i * step, H - 6 - (v / 5) * (H - 12)] as const);
  const last = pts[pts.length - 1];
  return (
    <svg viewBox={`-6 0 ${W + 12} ${H}`} className={className} aria-label="지난 2주 기록" role="img">
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1={-6} x2={W + 6} y1={H * f} y2={H * f} stroke="var(--fg)" strokeOpacity={0.08} />
      ))}
      <polyline
        points={pts.map(([x, y]) => `${x},${y}`).join(" ")}
        fill="none"
        stroke="var(--fg)"
        strokeWidth={1.6}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {pts.slice(0, -1).map(([x, y], i) =>
        SPARK[i] === 0 ? (
          <circle key={i} cx={x} cy={y} r={2.2} fill="var(--surface)" stroke="var(--fg-subtle)" />
        ) : (
          <circle key={i} cx={x} cy={y} r={2} fill="var(--fg)" />
        ),
      )}
      <circle cx={last[0]} cy={last[1]} r={5} fill="var(--hi)" stroke="var(--dot-ring)" strokeWidth={1.5} />
    </svg>
  );
}

const SPACES_PREVIEW = [
  { label: "기록", icon: PenLine },
  { label: "중국어", icon: Languages },
  { label: "도서관", icon: Library },
  { label: "꿈", icon: Sparkles },
];

function AppPreview({
  tokens,
  dark,
  mark,
  heading,
}: {
  tokens: NbTokens;
  dark: boolean;
  mark: NbMarkId;
  heading: HeadingStyle;
}) {
  return (
    <div
      style={scoped(tokens, dark)}
      className="overflow-hidden rounded-xl border border-border bg-background text-foreground shadow-md"
    >
      <div className="flex">
        <aside className="hidden w-[148px] shrink-0 flex-col gap-6 border-r border-border bg-background p-3 sm:flex">
          <div className="flex items-center gap-2">
            <AppMark mark={mark} size={28} dark={dark} />
            <div className="min-w-0">
              <NbWordmark className="text-[19px]" />
              <p className="mt-1 truncate text-[9px] uppercase tracking-wider text-subtle" style={MONO}>
                field note
              </p>
            </div>
          </div>
          <nav className="space-y-0.5">
            {SPACES_PREVIEW.map((s, i) => (
              <div
                key={s.label}
                className={cn(
                  "flex h-8 items-center gap-2 rounded-md px-2 text-[12px] font-medium",
                  i === 0 ? "bg-surface-2 text-foreground" : "text-muted",
                )}
              >
                <s.icon className="size-3.5" />
                {i === 0 ? <Hi>{s.label}</Hi> : s.label}
              </div>
            ))}
          </nav>
        </aside>

        <div className="min-w-0 flex-1 space-y-3 p-4" style={GRID}>
          <p className="text-[10px] uppercase tracking-wider text-subtle" style={MONO}>
            obs. no.137 · 12.11 thu · 맑음 6°
          </p>
          <div className="rounded-lg border border-border bg-surface p-3">
            <div className="flex items-baseline justify-between">
              <p className="text-[13px] font-semibold" style={heading}>
                <span className="text-[16px]" style={MONO}>
                  27
                </span>
                일째 관찰 중
              </p>
              <span className="text-[10px] text-subtle" style={MONO}>
                14d
              </span>
            </div>
            <Sparkline className="mt-2 h-11 w-full" />
          </div>

          <div className="rounded-lg border border-border bg-surface p-3">
            <p className="text-[15px] font-semibold tracking-tight" style={heading}>
              오늘은 무엇을 관찰했나요
            </p>
            <p className="mt-1.5 text-[11px] leading-relaxed text-subtle">감정 · 사건 · 상황, 아무렇게나 적어도 괜찮아요.</p>
            <div className="mt-6 flex justify-end">
              <span className="rounded-md bg-primary px-3 py-1.5 text-[11px] font-semibold text-primary-foreground">기록</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {[
              ["streak", "27", "일 연속"],
              ["week", "6", "일 이번 주"],
              ["total", "137", "개 전체"],
            ].map(([en, n, unit]) => (
              <div key={en} className="rounded-lg border border-dashed border-border-strong bg-surface px-2.5 py-2">
                <p className="text-[9px] uppercase tracking-wider text-subtle" style={MONO}>
                  {en}
                </p>
                <p className="mt-1 flex items-baseline gap-1 leading-none">
                  <span className="text-[20px] font-medium" style={MONO}>
                    {n}
                  </span>
                  <span className="truncate text-[10px] text-muted">{unit}</span>
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-lg border border-border bg-surface p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-muted">
              <span className="text-[9px] uppercase tracking-wider" style={MONO}>
                note
              </span>
              관찰 메모
              <span className="ml-auto text-[10px] font-normal text-subtle">예시 문장</span>
            </p>
            <p className="mt-1.5 text-[12px] leading-relaxed text-foreground">
              운동한 다음 날에는 <Hi>&lsquo;평온&rsquo;이 더 자주</Hi> 기록됐어요.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function HomeScreen({ mark }: { mark: NbMarkId }) {
  return (
    <div className="rounded-xl p-5" style={{ background: "#2E3443" }}>
      <p className="mb-4 text-micro text-white/60">홈 화면 아이콘</p>
      <div className="flex items-start gap-5">
        <div className="flex flex-col items-center gap-1.5">
          <NbTile id={mark} size={60} />
          <span className="text-[11px] text-white">Daily</span>
        </div>
        {["메모", "캘린더", "사진"].map((n) => (
          <div key={n} className="flex flex-col items-center gap-1.5">
            <span className="size-[60px] rounded-[15px] bg-white/12" />
            <span className="text-[11px] text-white/70">{n}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function BrowserTabs({ mark }: { mark: NbMarkId }) {
  return (
    <div className="space-y-2 rounded-xl border border-border bg-surface p-5">
      <p className="mb-3 text-micro text-subtle">브라우저 탭 (16px)</p>
      {[
        { bg: "#E8E4DC", tab: "#FFFEFA", fg: "#1F2A44", tone: "ink" as const },
        { bg: "#202124", tab: "#35363A", fg: "#E8EAED", tone: "paper" as const },
      ].map((t) => (
        <div key={t.bg} className="flex items-end gap-1 rounded-md px-2 pt-2" style={{ background: t.bg }}>
          <div className="flex h-8 w-52 items-center gap-2 rounded-t-md px-3" style={{ background: t.tab, color: t.fg }}>
            <NbTile id={mark} size={16} tone={t.tone} />
            <span className="truncate text-[12px]">기록 · Daily</span>
          </div>
          <div className="flex h-8 items-center gap-2 px-3 text-[12px] opacity-50" style={{ color: t.fg }}>
            <span className="size-4 rounded-sm bg-current opacity-30" /> 새 탭
          </div>
        </div>
      ))}
    </div>
  );
}

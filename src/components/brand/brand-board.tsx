"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Check, Languages, Library, PenLine, Sparkles } from "lucide-react";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { cn } from "@/lib/utils";
import { BrandMark, BrandTile, MARKS, OUTFIT, Wordmark, type MarkId } from "./marks";
import {
  BRAND_COLORS,
  BRAND_DARK,
  BRAND_LIGHT,
  CONTRAST_NOTES,
  TOKEN_LABELS,
  type BrandTokens,
} from "./palette";

type PairId = "clear" | "warm";
const PAIRS: { id: PairId; name: string; desc: string; heading: string; recommended?: boolean }[] = [
  {
    id: "clear",
    name: "또렷한 밤",
    desc: "제목 · 본문 Pretendard, 글자 로고 · 숫자 Outfit",
    heading: "var(--font-sans)",
    recommended: true,
  },
  {
    id: "warm",
    name: "따뜻한 밤",
    desc: "제목 고운바탕, 본문 Pretendard, 글자 로고 · 숫자 Outfit",
    heading: "var(--font-warm), var(--font-serif)",
  },
];

function scoped(tokens: BrandTokens) {
  return tokens as React.CSSProperties;
}

const vars = (t: BrandTokens) =>
  Object.entries(t)
    .map(([k, v]) => `${k}:${v};`)
    .join("");

/** 보드 전체를 시안 B 색으로 (사이트 테마를 따라간다). 앱 전체 색은 A "관찰 노트" */
const SCOPE_CSS = `.dot-scope{${vars(BRAND_LIGHT)}}[data-theme="dark"] .dot-scope{${vars(BRAND_DARK)}}`;

export function BrandBoard() {
  const [mark, setMark] = React.useState<MarkId>("orbit");
  const [pair, setPair] = React.useState<PairId>("clear");
  const heading = PAIRS.find((p) => p.id === pair)!.heading;

  return (
    <div className="dot-scope min-h-dvh bg-background text-foreground">
      <style dangerouslySetInnerHTML={{ __html: SCOPE_CSS }} />
      <div className="mx-auto max-w-5xl px-4 py-10 md:px-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Link
              href="/design/brand"
              className="inline-flex items-center gap-1 text-caption text-muted transition-colors hover:text-foreground"
            >
              <ArrowLeft className="size-3.5" /> 브랜드 · 관찰 노트 (적용 중)
            </Link>
            <h1 className="mt-2 text-title font-semibold tracking-tight">이전 시안 B · 매일의 점</h1>
            <p className="mt-1 text-caption text-muted">
              비교용으로 남겨 둔 이전 브랜드예요. 이 페이지만 B 색으로 보이고, 앱에는 A &lsquo;관찰 노트&rsquo;가 적용돼
              있어요.
            </p>
          </div>
          <ThemeToggle />
        </header>

        <Hero mark={mark} heading={heading} />

        <Section title="1. 로고 후보" hint="눌러서 고르기">
          <div className="grid gap-3 md:grid-cols-3">
            {MARKS.map((m) => (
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
                  <BrandTile id={m.id} size={88} />
                  <BrandTile id={m.id} size={88} tone="paper" />
                </div>
                <div className="mt-3 flex items-end gap-2.5">
                  {[32, 24, 16].map((s) => (
                    <BrandTile key={s} id={m.id} size={s} />
                  ))}
                  <span className="mx-1 h-6 w-px bg-border" />
                  {[32, 24, 16].map((s) => (
                    <BrandTile key={s} id={m.id} size={s} tone="paper" />
                  ))}
                </div>
                <div className="mt-4 flex items-center gap-2">
                  <p className="text-heading font-semibold">{m.name}</p>
                  {m.recommended && (
                    <span className="rounded-full bg-accent-soft px-2 py-0.5 text-micro font-medium text-accent">추천</span>
                  )}
                  {mark === m.id && <Check className="ml-auto size-4 text-accent" />}
                </div>
                <p className="mt-1 text-caption leading-relaxed text-muted">{m.desc}</p>
              </button>
            ))}
          </div>
        </Section>

        <Section title="2. 글자 로고">
          <div className="grid gap-3 md:grid-cols-2">
            <div style={scoped(BRAND_DARK)} className="rounded-xl bg-background p-6 text-foreground">
              <Wordmark className="text-[64px]" />
              <Lockup mark={mark} className="mt-6" />
            </div>
            <div
              style={scoped(BRAND_LIGHT)}
              className="rounded-xl border border-border bg-background p-6 text-foreground"
            >
              <Wordmark className="text-[64px]" />
              <Lockup mark={mark} className="mt-6" />
            </div>
          </div>
          <ul className="mt-4 space-y-1.5 text-caption leading-relaxed text-muted">
            <li>
              · 이름은 <b className="font-semibold text-foreground">Daily를 그대로</b> 두는 걸 추천해요. i 위의 점이
              노을색 &lsquo;오늘의 점&rsquo;이 되면서 이름과 심볼이 한 몸이 돼요.
            </li>
            <li>· 소문자 daily로 바꿔 사전 속 단어보다 손에 쥔 물건처럼 보이게 했어요. 한글 별칭이 필요하면 &lsquo;하루점&rsquo;.</li>
          </ul>
        </Section>

        <Section title="3. 색">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {BRAND_COLORS.map((c) => (
              <div key={c.hex} className="overflow-hidden rounded-xl border border-border bg-surface">
                <div className="h-24 border-b border-border" style={{ background: c.hex }} />
                <div className="p-3">
                  <p className="text-body font-semibold">{c.name}</p>
                  <p className="font-mono text-micro text-subtle">{c.hex}</p>
                  <p className="mt-1.5 text-caption leading-snug text-muted">{c.use}</p>
                </div>
              </div>
            ))}
          </div>
          <TokenRow title="라이트 · 새벽 종이" tokens={BRAND_LIGHT} />
          <TokenRow title="다크 · 밤하늘" tokens={BRAND_DARK} />
          <div className="mt-5 flex flex-wrap gap-1.5">
            {CONTRAST_NOTES.map((n) => (
              <span key={n.label} className="rounded-full border border-border bg-surface px-2.5 py-1 text-micro text-muted">
                {n.label} <b className="font-semibold text-foreground">{n.ratio}</b>
              </span>
            ))}
          </div>
          <p className="mt-2 text-caption text-subtle">
            노을은 밝은 바탕에서 글자로 읽기 어려워 점 · 그림에만 쓰고, 글자 강조는 한 톤 짙은 색으로 나눴어요.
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
                  {p.recommended && (
                    <span className="rounded-full bg-accent-soft px-2 py-0.5 text-micro font-medium text-accent">추천</span>
                  )}
                  {pair === p.id && <Check className="ml-auto size-4 text-accent" />}
                </div>
                <p className="mt-0.5 text-caption text-muted">{p.desc}</p>
                <p className="mt-5 text-[26px] font-semibold leading-tight tracking-tight" style={{ fontFamily: p.heading }}>
                  오늘은 어떤 하루였나요
                </p>
                <p className="mt-2 text-body leading-relaxed text-muted">
                  아무렇게나 적어도 감정 · 사건 · 상황이 점으로 남고, 점이 모이면 나를 설명하는 선이 돼요.
                </p>
                <div className="mt-4 flex items-baseline gap-4 border-t border-border pt-4">
                  <span style={{ fontFamily: OUTFIT }} className="text-[32px] font-medium leading-none tracking-tight">
                    27
                  </span>
                  <span style={{ fontFamily: OUTFIT }} className="text-[32px] font-medium leading-none tracking-tight">
                    137
                  </span>
                  <span style={{ fontFamily: OUTFIT }} className="text-[32px] font-medium leading-none tracking-tight text-accent">
                    6.2
                  </span>
                  <Wordmark className="ml-auto text-[26px]" />
                </div>
              </button>
            ))}
          </div>
        </Section>

        <Section title="5. 앱에 입혀 보기">
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <p className="mb-2 text-caption font-medium text-muted">라이트</p>
              <AppPreview tokens={BRAND_LIGHT} mark={mark} heading={heading} />
            </div>
            <div>
              <p className="mb-2 text-caption font-medium text-muted">다크</p>
              <AppPreview tokens={BRAND_DARK} mark={mark} heading={heading} />
            </div>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <HomeScreen mark={mark} />
            <BrowserTabs mark={mark} />
          </div>
        </Section>

        <Section title="6. B를 적용했을 때 정리한 것">
          <ul className="space-y-2 text-body leading-relaxed">
            <Note>
              <b className="font-semibold">감정 &lsquo;기쁨&rsquo; 색</b>: 라이트에서 호박색이 노을과 가까워 금색(#B58A0E)으로 옮겼어요.
              색각 이상 시뮬레이션 거리는 그대로 두고 노을과는 더 멀어졌어요. 다크의 기쁨은 이미 충분히 떨어져 있어 그대로예요.
            </Note>
            <Note>
              <b className="font-semibold">청록 강조</b>를 노을 계열로 바꿨어요. 글자 강조는 대비를 맞춘 #AD4510(라이트) ·
              #FF9A55(다크)이고, 노을 #FF8A3D는 점 · 그림에만 써요.
            </Note>
            <Note>
              색 토큰을 <b className="font-semibold">브랜드(노을 · 달빛) · 의미(글자 · 강조 · 위험) · 데이터(감정 · 카테고리)</b>로
              나눴고, 앱 설치 정보 · 브라우저 테마색도 새 색으로 바꿨어요.
            </Note>
            <Note>
              로고를 브랜드 전용 파일로 옮겨 메뉴 · 모바일 상단 · 로그인 · 설정 안내에 같은 로고를 쓰고, 파비콘 · 홈 화면 아이콘
              (PNG 포함)을 새로 만들었어요.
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

function Note({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <span className="mt-[0.6em] size-1.5 shrink-0 rounded-full bg-[var(--brand)]" />
      <span className="text-muted">{children}</span>
    </li>
  );
}

/** 맨 위: 밤하늘 위의 로고와 한 문장 (테마와 상관없이 밤) */
function Hero({ mark, heading }: { mark: MarkId; heading: string }) {
  return (
    <div
      style={scoped(BRAND_DARK)}
      className="mt-8 grid items-center gap-8 overflow-hidden rounded-2xl bg-background px-6 py-10 text-foreground md:grid-cols-[auto_1fr] md:px-12"
    >
      <BrandMark id={mark} ink="var(--fg)" dot="var(--brand)" className="size-32 md:size-40" />
      <div>
        <Wordmark className="text-[56px] md:text-[72px]" />
        <p
          className="mt-5 max-w-md text-[22px] font-semibold leading-snug tracking-tight md:text-[26px]"
          style={{ fontFamily: heading }}
        >
          하루는 점 하나.
          <br />
          쌓이면 선이 되고, 선은 나를 설명해요.
        </p>
        <DotStreak className="mt-6 max-w-sm" />
      </div>
    </div>
  );
}

/** 심볼 + 글자 로고 + 한 줄 소개를 가로로 */
function Lockup({ mark, className }: { mark: MarkId; className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <SidebarMark mark={mark} size={40} />
      <Wordmark className="text-[30px]" />
      <span className="h-7 w-px bg-border-strong" />
      <span className="text-caption leading-tight text-muted">
        나를 연구하는
        <br />
        기록
      </span>
    </div>
  );
}

/** 앱 안에서 쓰는 로고: 주요 버튼 색 바탕 위에 */
function SidebarMark({ mark, size }: { mark: MarkId; size: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center bg-primary"
      style={{ width: size, height: size, borderRadius: size * 0.28 }}
      aria-hidden
    >
      <BrandMark id={mark} ink="var(--primary-fg)" dot="var(--brand)" small={size <= 24} className="size-[78%]" />
    </span>
  );
}

/** 지난 2주의 점. 1 기록한 날, 0 빠진 날, 마지막이 오늘 */
const STREAK = [1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 1, 1, 1];
function DotStreak({ className }: { className?: string }) {
  return (
    <div className={cn("relative flex items-center justify-between", className)} aria-label="지난 2주 기록">
      <span className="absolute inset-x-1 top-1/2 h-px -translate-y-1/2 bg-[var(--brand-line)] opacity-60" />
      {STREAK.map((on, i) => (
        <span
          key={i}
          className={cn(
            "relative size-2 rounded-full",
            on ? "bg-[var(--fg-muted)]" : "border border-[var(--border-strong)] bg-background",
          )}
        />
      ))}
      <span className="relative size-3.5 rounded-full bg-[var(--brand)] ring-4 ring-[color-mix(in_oklab,var(--brand)_25%,transparent)]" />
    </div>
  );
}

function TokenRow({ title, tokens }: { title: string; tokens: BrandTokens }) {
  return (
    <div className="mt-6">
      <p className="mb-2 text-caption font-medium text-muted">{title}</p>
      <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
        {TOKEN_LABELS.map(([k, label]) => (
          <div key={k} className="space-y-1">
            <div className="h-10 rounded-md border border-border" style={{ background: tokens[k] }} />
            <p className="text-micro font-medium">{label}</p>
            <p className="font-mono text-[10px] text-subtle">{tokens[k]}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

const SPACES_PREVIEW = [
  { label: "기록", icon: PenLine },
  { label: "중국어", icon: Languages },
  { label: "도서관", icon: Library },
  { label: "꿈", icon: Sparkles },
];

/** 쓰기 화면을 줄여 그린 미리보기 */
function AppPreview({ tokens, mark, heading }: { tokens: BrandTokens; mark: MarkId; heading: string }) {
  return (
    <div
      style={scoped(tokens)}
      className="overflow-hidden rounded-xl border border-border bg-background text-foreground shadow-md"
    >
      <div className="flex">
        <aside className="hidden w-[148px] shrink-0 flex-col gap-6 border-r border-border p-3 sm:flex">
          <div className="flex items-center gap-2">
            <SidebarMark mark={mark} size={28} />
            <div className="min-w-0">
              <Wordmark className="text-[19px]" />
              <p className="mt-1 truncate text-[10px] text-subtle">나를 연구하는 기록</p>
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
                {s.label}
                {i === 0 && <span className="ml-auto size-1.5 rounded-full bg-[var(--brand)]" />}
              </div>
            ))}
          </nav>
        </aside>

        <div className="min-w-0 flex-1 space-y-3 p-4">
          <p className="text-[11px] text-subtle">12월 11일 목요일 · 맑음 6°</p>
          <div className="rounded-lg border border-border bg-surface p-3">
            <div className="flex items-baseline justify-between">
              <p className="text-[13px] font-semibold" style={{ fontFamily: heading }}>
                <span style={{ fontFamily: OUTFIT }} className="text-[17px]">
                  27
                </span>
                일째 이어 가는 중
              </p>
              <span className="text-[10px] text-subtle">지난 2주</span>
            </div>
            <DotStreak className="mt-3" />
          </div>

          <div className="rounded-lg border border-border bg-surface p-3">
            <p className="text-[15px] font-semibold tracking-tight" style={{ fontFamily: heading }}>
              오늘은 어떤 하루였나요
            </p>
            <p className="mt-1.5 text-[11px] leading-relaxed text-subtle">아무렇게나 적어도 괜찮아요. 저장하면 오늘의 점이 찍혀요.</p>
            <div className="mt-6 flex justify-end">
              <span className="rounded-md bg-primary px-3 py-1.5 text-[11px] font-semibold text-primary-foreground">저장</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {[
              ["연속", "27", "일"],
              ["이번 주", "6", "일"],
              ["전체", "137", "개"],
            ].map(([label, n, unit]) => (
              <div key={label} className="rounded-lg border border-border bg-surface px-2.5 py-2">
                <p className="text-[10px] text-subtle">{label}</p>
                <p className="mt-0.5 text-[20px] font-medium leading-none tracking-tight">
                  <span style={{ fontFamily: OUTFIT }}>{n}</span>
                  <span className="ml-0.5 text-[11px] font-normal text-muted">{unit}</span>
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-lg bg-accent-soft p-3">
            <p className="flex items-center gap-1.5 text-[12px] font-semibold text-accent">
              <span className="flex gap-0.5">
                <span className="size-1 rounded-full bg-current opacity-50" />
                <span className="size-1 rounded-full bg-current opacity-75" />
                <span className="size-1 rounded-full bg-current" />
              </span>
              점을 이어 보니
              <span className="ml-auto text-[10px] font-normal opacity-70">예시 문장</span>
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-foreground">
              운동한 다음 날에는 &lsquo;평온&rsquo;이 더 자주 기록됐어요.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** 휴대폰 홈 화면에 놓인 앱 아이콘 */
function HomeScreen({ mark }: { mark: MarkId }) {
  return (
    <div className="rounded-xl p-5" style={{ background: "#2B3047" }}>
      <p className="mb-4 text-micro text-white/60">홈 화면 아이콘</p>
      <div className="flex items-start gap-5">
        <div className="flex flex-col items-center gap-1.5">
          <BrandTile id={mark} size={60} />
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

/** 브라우저 탭의 파비콘 (16px) */
function BrowserTabs({ mark }: { mark: MarkId }) {
  return (
    <div className="space-y-2 rounded-xl border border-border bg-surface p-5">
      <p className="mb-3 text-micro text-subtle">브라우저 탭 (16px)</p>
      {[
        { bg: "#E8E4DC", tab: "#FFFDF9", fg: "#161A2E", tone: "night" as const },
        { bg: "#202124", tab: "#35363A", fg: "#E8EAED", tone: "paper" as const },
      ].map((t) => (
        <div key={t.bg} className="flex items-end gap-1 rounded-md px-2 pt-2" style={{ background: t.bg }}>
          <div className="flex h-8 w-52 items-center gap-2 rounded-t-md px-3" style={{ background: t.tab, color: t.fg }}>
            <BrandTile id={mark} size={16} tone={t.tone} />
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

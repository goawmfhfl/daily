"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Settings, Pin, PanelLeftClose } from "lucide-react";
import { cn } from "@/lib/utils";
import { SPACES, locate, type Space } from "./spaces";
import { useModKeyLabel, usePrefetchData, useSpaceHref } from "./space-nav";

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href + "/");
}

/* 사이드바 고정 여부 (기기별 편의 설정). 기본은 숨김: 왼쪽 가장자리에 마우스를 대면 나타난다 */
const PIN_KEY = "daily:sidebar-pinned";
const pinListeners = new Set<() => void>();
function readPinned() {
  try {
    return localStorage.getItem(PIN_KEY) === "1";
  } catch {
    return false;
  }
}
function writePinned(v: boolean) {
  try {
    localStorage.setItem(PIN_KEY, v ? "1" : "0");
  } catch {}
  pinListeners.forEach((l) => l());
}
function subscribePinned(l: () => void) {
  pinListeners.add(l);
  return () => pinListeners.delete(l);
}

/** 마우스가 떠난 뒤 닫히기까지 (살짝 벗어나도 바로 닫히지 않게) */
const CLOSE_DELAY = 280;
/** 가장자리에 스치기만 해도 열리지 않게 */
const OPEN_DELAY = 90;

/**
 * 데스크톱 사이드바.
 * - 로고를 누르면 고정(펼쳐 둠), 고정된 상태에서 로고를 누르면 숨김
 * - 숨긴 뒤엔 왼쪽 가장자리에 마우스를 대면 잠시 나타났다가, 벗어나면 들어간다
 */
export function Sidebar() {
  const pinned = React.useSyncExternalStore(subscribePinned, readPinned, () => false);
  const [peek, setPeek] = React.useState(false);
  const openTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 방금 숨겼다면 마우스가 가장자리를 한 번 벗어날 때까지 다시 열지 않는다 */
  const suppress = React.useRef(false);
  const pathname = usePathname();

  const clear = () => {
    if (openTimer.current) clearTimeout(openTimer.current);
    if (closeTimer.current) clearTimeout(closeTimer.current);
  };
  const show = React.useCallback(() => {
    if (suppress.current) return;
    clear();
    openTimer.current = setTimeout(() => setPeek(true), OPEN_DELAY);
  }, []);
  const keep = React.useCallback(() => {
    clear();
  }, []);
  const hide = React.useCallback(() => {
    clear();
    closeTimer.current = setTimeout(() => setPeek(false), CLOSE_DELAY);
  }, []);

  function toggleFromLogo() {
    clear();
    if (pinned) {
      suppress.current = true;
      setPeek(false);
      writePinned(false);
    } else {
      setPeek(false);
      writePinned(true);
    }
  }

  // 화면을 옮기면 잠깐 열린 사이드바는 접는다
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPeek(false);
  }, [pathname]);
  React.useEffect(() => {
    if (!peek) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPeek(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [peek]);
  React.useEffect(() => clear, []);

  const visible = pinned || peek;

  return (
    <>
      {/* 자리 잡기: 고정이면 사이드바 폭, 숨김이면 로고 자리만 */}
      <div
        aria-hidden
        className={cn(
          "hidden shrink-0 transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] md:block",
          pinned ? "w-60" : "w-20",
        )}
      />

      {/* 숨김 상태: 로고(누르면 고정) + 가장자리 감지 영역 */}
      {!pinned && (
        <div
          className="fixed inset-y-0 left-0 z-40 hidden w-20 md:block"
          onMouseEnter={show}
          onMouseLeave={() => {
            suppress.current = false;
            if (openTimer.current) clearTimeout(openTimer.current);
            if (peek) hide();
          }}
        >
          <button
            type="button"
            onClick={toggleFromLogo}
            aria-label="메뉴 펼쳐 두기"
            title="메뉴 펼쳐 두기"
            className="absolute left-6 top-6 rounded-[10px] transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            <Logo />
          </button>
        </div>
      )}

      {/* 잠깐 열렸을 때 바깥을 누르면 닫힘 (터치용) */}
      {peek && !pinned && (
        <div className="fixed inset-0 z-40 hidden md:block" onClick={() => setPeek(false)} aria-hidden />
      )}

      <aside
        onMouseEnter={pinned ? undefined : keep}
        onMouseLeave={pinned ? undefined : hide}
        onBlur={(e) => {
          if (!pinned && !e.currentTarget.contains(e.relatedTarget as Node | null)) hide();
        }}
        inert={!visible}
        className={cn(
          "fixed inset-y-0 left-0 z-50 hidden w-60 flex-col border-r border-border px-4 py-6 transition-[translate,opacity,box-shadow,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] md:flex",
          pinned ? "bg-surface/60 backdrop-blur" : "bg-surface/95 shadow-lg backdrop-blur-md",
          visible ? "translate-x-0 opacity-100" : "pointer-events-none -translate-x-full opacity-0",
        )}
      >
        <SidebarBody pinned={pinned} onLogo={toggleFromLogo} />
      </aside>
    </>
  );
}

function SidebarBody({ pinned, onLogo }: { pinned: boolean; onLogo: () => void }) {
  const pathname = usePathname();
  const prefetch = usePrefetchData();
  return (
    <>
      <div className="flex items-center gap-2">
        {/* 로고: 펼쳐 둠 ↔ 숨김 */}
        <button
          type="button"
          onClick={onLogo}
          aria-pressed={pinned}
          title={pinned ? "메뉴 숨기기" : "메뉴 펼쳐 두기"}
          className="group flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          <Logo className="transition-transform group-hover:scale-105" />
          <div className="leading-tight">
            <p className="text-heading font-semibold tracking-tight">Daily</p>
            <p className="text-micro text-subtle">나를 연구하는 기록</p>
          </div>
        </button>
        <button
          type="button"
          onClick={onLogo}
          aria-label={pinned ? "메뉴 숨기기" : "메뉴 펼쳐 두기"}
          title={pinned ? "숨기기 (왼쪽 끝에 마우스를 대면 잠시 나타나요)" : "펼쳐 두기"}
          className="rounded-md p-1.5 text-subtle transition-colors hover:bg-surface-2 hover:text-foreground"
        >
          {pinned ? <PanelLeftClose className="size-4" /> : <Pin className="size-4" />}
        </button>
      </div>

      {/* 세 공간. 지금 있는 공간만 펼쳐서 그 안의 탭을 보여 준다 */}
      <nav className="mt-8 flex flex-1 flex-col gap-1" aria-label="공간">
        {SPACES.map((space, i) => (
          <SpaceGroup key={space.id} space={space} shortcut={i + 1} pathname={pathname} prefetch={prefetch} />
        ))}
      </nav>

      <Link
        href="/settings"
        {...prefetch("/settings")}
        aria-current={isActive(pathname, "/settings") ? "page" : undefined}
        className={cn(
          "flex h-10 items-center gap-3 rounded-md px-3 text-body font-medium transition-colors",
          isActive(pathname, "/settings")
            ? "bg-surface text-foreground shadow-sm"
            : "text-muted hover:bg-surface-2 hover:text-foreground",
        )}
      >
        <Settings className="size-[18px]" strokeWidth={1.8} />
        설정
      </Link>
    </>
  );
}

function SpaceGroup({
  space,
  shortcut,
  pathname,
  prefetch,
}: {
  space: Space;
  /** ⌘ + 이 숫자로 이동 */
  shortcut: number;
  pathname: string;
  prefetch: ReturnType<typeof usePrefetchData>;
}) {
  const loc = locate(pathname);
  const here = loc?.space.id === space.id;
  const href = useSpaceHref(space, pathname);
  const mod = useModKeyLabel();
  const Icon = space.icon;
  return (
    <div>
      <Link
        href={href}
        {...prefetch(href)}
        title={mod ? `${space.label} (${mod}${shortcut})` : undefined}
        aria-keyshortcuts={`Meta+${shortcut} Control+${shortcut}`}
        aria-current={here && loc?.exact && loc.tab.href === space.tabs[0].href ? "page" : undefined}
        className={cn(
          "group flex h-11 items-center gap-3 rounded-md px-3 transition-colors",
          here ? "text-foreground" : "text-muted hover:bg-surface-2 hover:text-foreground",
        )}
      >
        <Icon className={cn("size-[18px] shrink-0", here && "text-accent")} strokeWidth={here ? 2.2 : 1.8} />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block text-body font-semibold">{space.label}</span>
          {!here && <span className="block truncate text-micro font-normal text-subtle">{space.hint}</span>}
        </span>
        {mod && (
          <kbd className="shrink-0 rounded border border-border px-1 font-sans text-micro tabular text-subtle opacity-60 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
            {mod}
            {shortcut}
          </kbd>
        )}
      </Link>
      {here && (
        <ul className="mb-2 ml-[1.3rem] mt-0.5 space-y-0.5 border-l border-border pl-2.5 animate-fade-in">
          {space.tabs.map((t) => {
            const active = loc?.tab.href === t.href;
            return (
              <li key={t.href}>
                <Link
                  href={t.href}
                  {...prefetch(t.href)}
                  aria-current={active && loc?.exact ? "page" : undefined}
                  className={cn(
                    "flex h-9 items-center rounded-md px-2.5 text-body transition-colors",
                    active
                      ? "bg-surface font-medium text-foreground shadow-sm"
                      : "text-muted hover:bg-surface-2 hover:text-foreground",
                  )}
                >
                  {t.label}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** 모바일 하단: 세 공간. 공간 안 탭은 본문 위 탭 막대로 */
export function BottomNav() {
  const pathname = usePathname();
  const prefetch = usePrefetchData();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/90 backdrop-blur safe-bottom md:hidden">
      <ul className="mx-auto grid max-w-lg grid-cols-3">
        {SPACES.map((space) => (
          <BottomItem key={space.id} space={space} pathname={pathname} prefetch={prefetch} />
        ))}
      </ul>
    </nav>
  );
}

function BottomItem({
  space,
  pathname,
  prefetch,
}: {
  space: Space;
  pathname: string;
  prefetch: ReturnType<typeof usePrefetchData>;
}) {
  const here = locate(pathname)?.space.id === space.id;
  const href = useSpaceHref(space, pathname);
  const Icon = space.icon;
  return (
    <li>
      <Link
        href={href}
        {...prefetch(href)}
        aria-current={here ? "page" : undefined}
        className={cn(
          "flex h-14 flex-col items-center justify-center gap-1 text-micro font-medium transition-colors",
          here ? "text-accent" : "text-subtle hover:text-foreground",
        )}
      >
        <Icon className="size-[22px]" strokeWidth={here ? 2.2 : 1.8} />
        {space.label}
      </Link>
    </li>
  );
}

export function MobileTopBar({ title }: { title?: string }) {
  return (
    <div className="sticky top-0 z-30 flex h-12 items-center justify-between border-b border-border bg-background/85 px-4 backdrop-blur md:hidden">
      <Link href="/" className="flex items-center gap-2">
        <Logo className="size-6" />
        <span className="text-body font-semibold">{title ?? "Daily"}</span>
      </Link>
      <Link
        href="/settings"
        aria-label="설정"
        className="rounded-md p-2 text-muted hover:text-foreground"
      >
        <Settings className="size-5" strokeWidth={1.8} />
      </Link>
    </div>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex size-8 items-center justify-center rounded-[10px] bg-primary text-primary-foreground",
        className,
      )}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" className="size-[60%]" fill="none">
        <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="2" />
        <circle cx="12" cy="12" r="2.6" fill="var(--accent)" />
      </svg>
    </span>
  );
}

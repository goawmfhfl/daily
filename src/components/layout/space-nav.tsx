"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { readPref, usePrefRaw, writePref } from "@/lib/local-pref";
import { prefetchRoute, useBookNotes, useBooks, useZhVocab } from "@/lib/query/hooks";
import { SPACES, locate, spaceMemoryKey, validSpacePath, type Space } from "./spaces";

/** 메뉴에 손이 가는 순간(hover·focus·touch) 그 화면의 데이터를 미리 받아 둔다. 이미 캐시에 있으면 요청하지 않는다 */
export function usePrefetchData() {
  const qc = useQueryClient();
  return (href: string) => {
    const run = () => prefetchRoute(qc, href);
    return { onMouseEnter: run, onFocus: run, onTouchStart: run };
  };
}

/**
 * 공간 항목이 여는 곳: 다른 공간에서 오면 그 공간에서 마지막으로 본 화면,
 * 이미 그 공간 안이면 첫 탭 (모바일 탭바처럼 다시 누르면 처음으로).
 */
export function useSpaceHref(space: Space, pathname: string) {
  return spaceHref(space, pathname, usePrefRaw(spaceMemoryKey(space.id)));
}

function spaceHref(space: Space, pathname: string, saved: string | null) {
  if (locate(pathname)?.space.id === space.id) return space.tabs[0].href;
  return validSpacePath(space, saved) ? saved : space.tabs[0].href;
}

const isMac = () => /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
const noSubscribe = () => () => {};

/** 단축키 표시용 수식 키: 맥은 ⌘, 그 밖은 Ctrl. 정적 HTML 단계에서는 null (화면이 뜬 뒤 그린다) */
export function useModKeyLabel() {
  return React.useSyncExternalStore(noSubscribe, () => (isMac() ? "⌘" : "Ctrl "), () => null);
}

/**
 * ⌘1 · ⌘2 · ⌘3 · ⌘4 (Windows·Linux 는 Ctrl): 기록 · 중국어 · 도서관 · 꿈으로.
 * 사이드바의 공간 항목을 누른 것과 같은 곳으로 간다 (마지막으로 본 화면, 이미 그 공간이면 첫 탭).
 * 시험·확인 창처럼 모달이 열려 있으면 그 창을 먼저 끝내도록 움직이지 않는다.
 */
export function SpaceShortcuts() {
  const router = useRouter();
  const pathname = usePathname();
  const qc = useQueryClient();
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.isComposing) return;
      const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1] ?? (/^\d$/.test(e.key) ? e.key : null);
      const space = digit ? SPACES[Number(digit) - 1] : undefined;
      if (!space) return;
      // 브라우저 탭 전환(⌘1~4) 대신 공간 이동
      e.preventDefault();
      if (e.repeat || document.querySelector("dialog[open]")) return;
      const href = spaceHref(space, pathname, readPref(spaceMemoryKey(space.id)));
      if (href === pathname) return;
      prefetchRoute(qc, href);
      router.push(href);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, pathname, qc]);
  return null;
}

/** 지금 공간에서 보고 있는 화면을 기억해 둔다 */
function useRememberSpace(pathname: string) {
  React.useEffect(() => {
    const loc = locate(pathname);
    if (loc) writePref(spaceMemoryKey(loc.space.id), pathname);
  }, [pathname]);
}

/**
 * 본문 맨 위 공간 탭 막대. 모든 공간이 같은 모양이다.
 * 상세 화면(기록 하나, 리포트 하나, 책 하나)에서는 그 화면의 "뒤로"를 쓰므로 그리지 않는다.
 */
export function SpaceTabs() {
  const pathname = usePathname();
  const prefetch = usePrefetchData();
  useRememberSpace(pathname);

  const loc = locate(pathname);
  if (!loc || !loc.exact) return null;
  const { space, tab: current } = loc;
  const SpaceIcon = space.icon;

  return (
    <div className={cn("mb-6 md:mb-8", space.width)}>
      <nav
        aria-label={`${space.label} 탭`}
        className="-mx-4 flex items-end gap-5 overflow-x-auto border-b border-border px-4 [scrollbar-width:none] md:mx-0 md:px-0"
      >
        {/* 모바일은 하단 탭이 공간을 보여 주므로 탭만 */}
        <span className="hidden shrink-0 items-center gap-1.5 pb-3 text-caption font-semibold text-subtle md:flex">
          <SpaceIcon className="size-3.5" strokeWidth={2.2} />
          {space.label}
        </span>
        <span aria-hidden className="mb-3.5 hidden h-3.5 w-px shrink-0 bg-border-strong md:block" />
        {space.tabs.map((t) => {
          const active = t.href === current.href;
          return (
            <Link
              key={t.href}
              href={t.href}
              {...prefetch(t.href)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "-mb-px inline-flex h-11 shrink-0 items-center gap-1.5 border-b-2 text-body font-medium transition-colors",
                active
                  ? "border-accent text-foreground"
                  : "border-transparent text-muted hover:border-border-strong hover:text-foreground",
              )}
            >
              {t.label}
              <TabBadge href={t.href} active={active} />
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

/** 탭 옆 작은 개수. 그 공간을 보고 있을 때만 그려지므로 다른 공간 데이터는 받지 않는다 */
function TabBadge({ href, active }: { href: string; active: boolean }) {
  switch (href) {
    case "/chinese/vocab":
      return <VocabCount active={active} />;
    case "/library":
      return <BookCount active={active} />;
    case "/library/quotes":
      return <NoteCount active={active} />;
    default:
      return null;
  }
}

function Count({ n, active }: { n: number | undefined; active: boolean }) {
  if (!n) return null;
  return <span className={cn("text-micro font-semibold tabular", active ? "text-accent" : "text-subtle")}>{n}</span>;
}
function VocabCount({ active }: { active: boolean }) {
  return <Count n={useZhVocab().data?.length} active={active} />;
}
function BookCount({ active }: { active: boolean }) {
  return <Count n={useBooks().data?.length} active={active} />;
}
function NoteCount({ active }: { active: boolean }) {
  return <Count n={useBookNotes().data?.length} active={active} />;
}

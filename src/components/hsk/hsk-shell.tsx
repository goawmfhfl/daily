"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { HSK_SECTIONS } from "@/lib/hsk-sections";
import { PageHeader } from "@/components/ui/page-header";

/**
 * HSK 탭의 틀 (/chinese/hsk 레이아웃): 제목과 영역 탭(독해 · 듣기 · 쓰기 · 말하기).
 * 영역을 오가도 제목은 그대로 있고 아래만 바뀐다. 아직 열지 않은 영역은 "준비 중"으로 보인다.
 */
export function HskShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="space-y-8">
      <div className="space-y-5">
        <PageHeader
          title="HSK 시험 대비"
          description="영역별로 AI가 만든 HSK 문제를 풀고, 푼 세트는 언제든 처음부터 다시 풉니다."
        />
        <nav aria-label="HSK 영역" className="flex flex-wrap gap-1.5">
          {HSK_SECTIONS.map((s) => {
            const active = pathname === s.href;
            const label = (
              <>
                {s.label}
                <span lang="zh-CN" className={cn("text-micro", active ? "opacity-70" : "text-subtle")}>
                  {s.zh}
                </span>
              </>
            );
            if (!s.ready) {
              return (
                <span
                  key={s.id}
                  aria-disabled
                  title="준비 중"
                  className="inline-flex h-8 cursor-default items-center gap-1.5 rounded-full border border-dashed border-border px-3 text-caption font-medium text-subtle"
                >
                  {label}
                  <span className="rounded-sm bg-surface-2 px-1 text-[0.625rem] font-semibold">준비 중</span>
                </span>
              );
            }
            return (
              <Link
                key={s.id}
                href={s.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-caption font-medium transition-colors",
                  active
                    ? "border-transparent bg-primary text-primary-foreground"
                    : "border-border bg-surface text-muted hover:border-border-strong hover:text-foreground",
                )}
              >
                {label}
              </Link>
            );
          })}
        </nav>
      </div>
      {children}
    </div>
  );
}

"use client";

import * as React from "react";
import { AudioLines, Check, ImageIcon, ListTree, PenLine, ScanSearch, Shuffle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";

/** 실제 진행 상황은 알 수 없어 흐른 시간으로 단계를 보여 준다 (보통 40초~1분 30초) */
const STEPS = [
  { at: 0, icon: PenLine, label: "주제를 고르고 지문을 쓰는 중" },
  { at: 20, icon: Shuffle, label: "빈칸마다 헷갈리는 보기 4개를 만드는 중" },
  { at: 40, icon: ScanSearch, label: "다른 눈으로 직접 풀어 보며 정답이 하나뿐인지 검수하는 중" },
] as const;

/** 듣기: 대본 → 보기 → 검수 → 녹음 (보통 1분~1분 30초) */
const LISTEN_STEPS = [
  { at: 0, icon: PenLine, label: "대화와 단문 대본을 쓰는 중" },
  { at: 18, icon: Shuffle, label: "들은 말로 헷갈리는 보기 4개를 만드는 중" },
  { at: 36, icon: ScanSearch, label: "다른 눈으로 직접 풀어 보며 정답이 하나뿐인지 검수하는 중" },
  { at: 45, icon: AudioLines, label: "남녀 목소리로 문장마다 녹음하는 중" },
] as const;

/** 쓰기 1부분: 이야기 · 모범답안 → 네 칸 그림 → 그림 확인 (보통 40초~1분) */
const PICTURE_STEPS = [
  { at: 0, icon: PenLine, label: "네 장면의 이야기와 모범답안을 쓰는 중" },
  { at: 22, icon: ImageIcon, label: "네 칸 그림을 그리는 중" },
  { at: 36, icon: ScanSearch, label: "그림만 보고도 이야기가 보이는지 확인하는 중" },
] as const;

/** 말하기 1부분: 들려줄 글 · 모범답변 → 녹음 (보통 30초 안팎) */
const RETELL_STEPS = [
  { at: 0, icon: PenLine, label: "들려줄 글과 기억할 핵심을 쓰는 중" },
  { at: 10, icon: ListTree, label: "刚才我听到的… 틀로 모범답변을 쓰는 중" },
  { at: 20, icon: AudioLines, label: "문장마다 녹음하는 중" },
] as const;

/** 말하기 2부분: 이야기 · 모범답변 → 사진 세 장 → 사진 확인 (보통 40초~1분) */
const PHOTO_STEPS = [
  { at: 0, icon: PenLine, label: "세 장면의 이야기와 모범답변을 쓰는 중" },
  { at: 22, icon: ImageIcon, label: "사진 세 장을 찍는 중" },
  { at: 34, icon: ScanSearch, label: "사진만 보고도 이야기가 보이는지 확인하는 중" },
] as const;

/** 말하기 3부분: 질문 → 의견 · 이유 · 마무리 모범답변 (보통 20초 안팎) */
const QUESTION_STEPS = [
  { at: 0, icon: PenLine, label: "질문을 쓰는 중" },
  { at: 8, icon: ListTree, label: "의견 · 이유 세 가지 · 마무리 모범답변과 활용 표현을 쓰는 중" },
] as const;

/** 쓰기 2부분: 제시문 → 아웃라인 · 모범답안 (보통 20초 안팎) */
const TOPIC_STEPS = [
  { at: 0, icon: PenLine, label: "제시문을 쓰는 중" },
  { at: 8, icon: ListTree, label: "도입 · 전개 · 마무리 모범답안과 활용 표현을 쓰는 중" },
] as const;

export function HskGenerating({
  similar,
  order,
  listening,
  writing,
  speaking,
  onCancel,
}: {
  similar: boolean;
  /** 5급 단락 배열 */
  order?: boolean;
  /** 듣기 (녹음 단계가 더 있다) */
  listening?: boolean;
  /** 쓰기: 그림 보고 글쓰기(그림 단계가 있다) · 주제 글쓰기 */
  writing?: "picture" | "topic";
  /** 말하기 부분 */
  speaking?: 1 | 2 | 3;
  onCancel: () => void;
}) {
  const steps =
    speaking === 1
      ? RETELL_STEPS
      : speaking === 2
        ? PHOTO_STEPS
        : speaking === 3
          ? QUESTION_STEPS
          : writing === "picture"
            ? PICTURE_STEPS
            : writing === "topic"
              ? TOPIC_STEPS
              : listening
                ? LISTEN_STEPS
                : STEPS;
  const one = !!(writing || speaking);
  const [sec, setSec] = React.useState(0);
  React.useEffect(() => {
    const t = setInterval(() => setSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const current = steps.reduce((acc, s, i) => (sec >= s.at ? i : acc), 0);

  return (
    <Card>
      <CardBody className="space-y-6 py-10">
        <div className="flex flex-col items-center text-center">
          <Spinner className="size-6 text-accent" />
          <p className="mt-4 text-heading font-semibold">
            {similar ? "비슷한 문제를 만들고 있어요" : one ? "새 문제를 만들고 있어요" : "새 세트를 만들고 있어요"}
          </p>
          <p className="mt-1 text-caption text-muted">
            {speaking
              ? `준비된 문제가 없어 지금 만들어요. ${speaking === 2 ? "사진이 이야기와 다르면 다시 찍어서 1~2분" : speaking === 1 ? "녹음까지 30초~1분" : "30초 안팎"} 걸려요.`
              : writing
              ? `준비된 문제가 없어 지금 만들어요. ${writing === "picture" ? "그림이 이야기와 다르면 다시 그려서 1~2분" : "30초 안팎"} 걸려요.`
              : `준비된 세트가 없어 지금 만들어요. 검수에서 정답이 애매하면 버리고 다시 만들어서 ${listening ? "녹음까지 1~3분" : "1~2분"} 걸릴 수 있어요.`}
          </p>
        </div>
        <ol className="mx-auto max-w-sm space-y-3">
          {steps.map((step, i) => {
            const s = order && i === 1 ? { ...step, label: "단락을 나누고 순서를 섞는 중" } : step;
            const done = i < current;
            const on = i === current;
            const Icon = s.icon;
            return (
              <li key={s.label} className={cn("flex items-center gap-3 text-body transition-opacity", !done && !on && "opacity-40")}>
                <span
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-full",
                    done ? "bg-success-soft text-success" : on ? "bg-accent-soft text-accent" : "bg-surface-2 text-subtle",
                  )}
                >
                  {done ? <Check className="size-3.5" /> : <Icon className={cn("size-3.5", on && "animate-pulse-soft")} />}
                </span>
                <span className={cn(on && "font-medium")}>{s.label}</span>
              </li>
            );
          })}
        </ol>
        <p className="text-center text-micro tabular text-subtle">{sec}초</p>
        <div className="flex justify-center">
          <Button variant="ghost" size="sm" onClick={onCancel}>
            기다리지 않고 돌아가기
          </Button>
        </div>
        <p className="-mt-4 text-center text-micro text-subtle">
          돌아가도 만들던 {one ? "문제는 완성되면 준비된 문제에" : "세트는 완성되면 준비된 세트에"} 들어가요.
        </p>
      </CardBody>
    </Card>
  );
}

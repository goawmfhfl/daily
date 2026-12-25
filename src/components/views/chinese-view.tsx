"use client";

import * as React from "react";
import { AlignLeft, EyeOff, Languages, ListOrdered, PenLine, Search, Sparkles } from "lucide-react";
import { ZH_LEVELS, ZH_LEVEL_META, ZH_MAX_INPUT, type ZhLevel } from "@/lib/constants";
import { useMe, usePolishKo, useTranslateZh, useZhPhrases, useZhVocab } from "@/lib/query/hooks";
import { useLocalFlag, useLocalPref } from "@/lib/local-pref";
import { PageHeader, SectionTitle } from "@/components/ui/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { PageSkeleton, QueryError } from "@/components/ui/query-state";
import { useToast } from "@/components/ui/toast";
import { PhraseCard } from "@/components/chinese/phrase-card";
import { PolishButton, PolishResult } from "@/components/chinese/ko-polish";
import { WritingPanel } from "@/components/chinese/writing-panel";
import { VocabPanel } from "@/components/chinese/vocab-panel";
import { HskPanel } from "@/components/hsk/hsk-panel";
import { HskWritingPanel } from "@/components/hsk/hsk-writing";
import { HskSpeakingPanel } from "@/components/hsk/hsk-speaking";
import type { ZhView } from "@/components/chinese/zh-study";
import type { KoPolish, ZhPhraseWithTranslations } from "@/lib/types";

/*
 * 중국어 공간: 단어장(/chinese/vocab) · 번역(/chinese/translate) · HSK(/chinese/hsk, 영역별 틀은 HskShell).
 * 탭은 주소로 나뉘고, 병음·가리기·문단/문장 보기는 세 탭이 함께 쓰는 기기별 설정이다.
 */

const LEVEL_KEY = "daily:zh-level";
const PINYIN_KEY = "daily:zh-pinyin";
const VIEW_KEY = "daily:zh-view";
const HIDE_KEY = "daily:zh-hide";
const VIEWS = ["paragraph", "sentences"] as const;
const MODE_KEY = "daily:zh-translate-mode";
const MODES = ["translate", "write"] as const;
type TranslateMode = (typeof MODES)[number];

function useZhPrefs() {
  const [showPinyin, togglePinyin] = useLocalFlag(PINYIN_KEY, true);
  const [hide, toggleHide] = useLocalFlag(HIDE_KEY, false);
  const [view, setView] = useLocalPref<ZhView>(VIEW_KEY, "paragraph", VIEWS);
  return { showPinyin, togglePinyin, hide, toggleHide, view, setView };
}

/** 가리기: 한국어만 보고 중국어를 떠올린 뒤 눌러서 확인 / 병음: 한자 아래 발음 */
function PrefChips({ prefs }: { prefs: ReturnType<typeof useZhPrefs> }) {
  return (
    <div className="flex items-center gap-1.5">
      <Chip
        size="sm"
        selected={prefs.hide}
        onClick={prefs.toggleHide}
        title="모든 카드의 중국어 가리기 · 카드마다 눈 아이콘으로 따로 바꿀 수 있어요"
      >
        <EyeOff className="size-3.5" /> 중국어 가리기
      </Chip>
      <Chip size="sm" selected={prefs.showPinyin} onClick={prefs.togglePinyin}>
        병음 보기
      </Chip>
    </div>
  );
}

const PAGE = "space-y-8";

/** 번역: 한국어 → 중국어 / 내가 쓴 중국어 첨삭 */
export function ZhTranslateView() {
  const me = useMe();
  const phrases = useZhPhrases();
  // 문장 저장 여부 표시용. 함께 받아 두되 기다리지는 않는다
  useZhVocab();
  const prefs = useZhPrefs();
  const [mode, setMode] = useLocalPref<TranslateMode>(MODE_KEY, "translate", MODES);
  const writing = mode === "write";

  return (
    <div className={PAGE}>
      <div className="space-y-5">
        <PageHeader
          title={writing ? "내가 쓴 중국어를 첨삭받기" : "말하고 싶은 문장을 중국어로"}
          description={
            writing
              ? "떠오르는 생각을 중국어로 자유롭게 써 보세요. 틀린 곳과 이유, 더 자연스러운 표현을 알려 줍니다."
              : "한국어로 쓰면 원하는 난이도의 중국어로 바꿔 줍니다. 번역한 문장은 아래에 쌓입니다."
          }
        />
        <Segmented<TranslateMode>
          value={mode}
          onChange={setMode}
          options={[
            { value: "translate", label: "한국어 → 중국어", icon: <Languages className="size-3.5" /> },
            { value: "write", label: "내 중국어 첨삭", icon: <PenLine className="size-3.5" /> },
          ]}
        />
      </div>
      {/* 오가도 쓰던 글이 남도록 둘 다 띄워 두고 하나만 보인다 */}
      <div hidden={!writing}>
        <WritingPanel
          showPinyin={prefs.showPinyin}
          pinyinToggle={
            <Chip size="sm" selected={prefs.showPinyin} onClick={prefs.togglePinyin}>
              병음 보기
            </Chip>
          }
          aiAvailable={me.data?.aiAvailable ?? true}
        />
      </div>
      <div hidden={writing}>
        {phrases.isError ? (
          <QueryError error={phrases.error} onRetry={() => void phrases.refetch()} />
        ) : !phrases.data ? (
          <PageSkeleton />
        ) : (
          <TranslatePanel
            phrases={phrases.data}
            showPinyin={prefs.showPinyin}
            view={prefs.view}
            onViewChange={prefs.setView}
            hide={prefs.hide}
            pinyinToggle={<PrefChips prefs={prefs} />}
            aiAvailable={me.data?.aiAvailable ?? true}
          />
        )}
      </div>
    </div>
  );
}

/** 단어장 */
export function ZhVocabView() {
  const me = useMe();
  const vocab = useZhVocab();
  const prefs = useZhPrefs();

  return (
    <div className={PAGE}>
      <PageHeader
        title="모아 둔 단어와 문장"
        description="외우고 싶은 단어·숙어·문장을 모아 둡니다. 뜻과 해석, 예문은 AI가 만들어 줍니다."
      />
      {vocab.isError ? (
        <QueryError error={vocab.error} onRetry={() => void vocab.refetch()} />
      ) : !vocab.data ? (
        <PageSkeleton />
      ) : (
        <VocabPanel
          items={vocab.data}
          showPinyin={prefs.showPinyin}
          hide={prefs.hide}
          pinyinToggle={<PrefChips prefs={prefs} />}
          aiAvailable={me.data?.aiAvailable ?? true}
        />
      )}
    </div>
  );
}

/** HSK 독해 (제목과 영역 탭은 HSK 레이아웃이 그린다) */
export function ZhReadingView() {
  const me = useMe();
  return <HskPanel aiAvailable={me.data?.aiAvailable ?? true} />;
}

/** HSK 듣기 */
export function ZhListeningView() {
  const me = useMe();
  return <HskPanel key="listening" section="listening" aiAvailable={me.data?.aiAvailable ?? true} />;
}

/** HSK 쓰기 */
export function ZhWritingView() {
  const me = useMe();
  return <HskWritingPanel aiAvailable={me.data?.aiAvailable ?? true} />;
}

/** HSK 말하기 (녹음 대신 타이핑) */
export function ZhSpeakingView() {
  const me = useMe();
  return <HskSpeakingPanel aiAvailable={me.data?.aiAvailable ?? true} />;
}

function TranslatePanel({
  phrases,
  showPinyin,
  view,
  onViewChange,
  hide,
  pinyinToggle,
  aiAvailable,
}: {
  phrases: ZhPhraseWithTranslations[];
  showPinyin: boolean;
  view: ZhView;
  onViewChange: (v: ZhView) => void;
  hide: boolean;
  pinyinToggle: React.ReactNode;
  aiAvailable: boolean;
}) {
  const toast = useToast();
  const translate = useTranslateZh();
  const polish = usePolishKo();

  const [level, changeLevel] = useLocalPref<ZhLevel>(LEVEL_KEY, "conversation", ZH_LEVELS);
  const [text, setText] = React.useState("");
  const [lastId, setLastId] = React.useState<string | null>(null);
  const [q, setQ] = React.useState("");
  const [onlyFav, setOnlyFav] = React.useState(false);

  const trimmed = text.trim();
  // 다듬기는 입력칸의 글을 업그레이드한 글로 바로 바꾼다. 그 뒤에 직접 고치면 되돌리기는 사라진다
  const [upgrade, setUpgrade] = React.useState<{ original: string; result: KoPolish } | null>(null);
  const shownUpgrade = upgrade && upgrade.result.polished === text ? upgrade : null;

  function runPolish() {
    if (!trimmed || polish.isPending || translate.isPending) return;
    const original = text;
    polish.mutate(trimmed, {
      onSuccess: (result) => {
        setText(result.polished);
        setUpgrade({ original, result });
      },
      onError: (e) => toast.push({ tone: "error", title: "글을 다듬지 못했습니다", description: e.message }),
    });
  }

  function undoPolish() {
    if (!shownUpgrade) return;
    setText(shownUpgrade.original);
    setUpgrade(null);
  }

  function submit() {
    if (!trimmed || translate.isPending) return;
    translate.mutate(
      { source_ko: trimmed, level },
      {
        onSuccess: (p) => {
          setUpgrade(null);
          setText("");
          setLastId(p.id);
          setQ("");
          setOnlyFav(false);
        },
        onError: (e) => toast.push({ tone: "error", title: "번역하지 못했습니다", description: e.message }),
      },
    );
  }

  const filtered = React.useMemo(() => {
    const needle = q.trim().toLowerCase();
    return phrases.filter((p) => {
      if (onlyFav && !p.favorite) return false;
      if (!needle) return true;
      return (
        p.source_ko.toLowerCase().includes(needle) ||
        p.zh_translations.some(
          (t) => t.hanzi.includes(needle) || t.pinyin.toLowerCase().includes(needle),
        )
      );
    });
  }, [phrases, q, onlyFav]);

  return (
    <div className="space-y-8">
      <Card className="overflow-hidden">
        <CardBody className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Segmented<ZhLevel>
              value={level}
              onChange={changeLevel}
              options={ZH_LEVELS.map((l) => ({ value: l, label: ZH_LEVEL_META[l].label }))}
            />
            <p className="text-caption text-subtle">{ZH_LEVEL_META[level].description}</p>
          </div>

          <Textarea
            autoResize
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                submit();
              }
            }}
            maxLength={ZH_MAX_INPUT}
            disabled={translate.isPending || polish.isPending}
            placeholder="예: 오늘 회사에서 너무 바빠서 점심도 못 먹었어."
            className="min-h-[96px] text-[1.0625rem]"
          />

          {shownUpgrade && (
            <PolishResult original={shownUpgrade.original} result={shownUpgrade.result} onUndo={undoPolish} />
          )}

          <div className="flex items-center justify-between gap-3">
            <span className="text-micro text-subtle">
              {text.length > 0 ? `${text.length}/${ZH_MAX_INPUT}자` : ""}
              {/* 좁은 화면은 버튼이 둘이라 단축키 안내는 넓은 화면에서만 */}
              <span className="hidden sm:inline">{text.length > 0 ? " · " : ""}⌘/Ctrl + Enter</span>
            </span>
            <div className="flex items-center gap-2">
              <PolishButton
                onClick={runPolish}
                loading={polish.isPending}
                disabled={!trimmed || !aiAvailable || translate.isPending}
              />
              <Button onClick={() => submit()} disabled={!trimmed || !aiAvailable || polish.isPending} loading={translate.isPending}>
                <Sparkles className="size-4" /> 번역
              </Button>
            </div>
          </div>
          {!aiAvailable && (
            <p className="text-caption text-warning">OPENAI_API_KEY 가 설정되지 않아 번역할 수 없습니다.</p>
          )}
        </CardBody>
      </Card>

      <section className="space-y-3">
        <SectionTitle action={pinyinToggle}>
          {`쌓인 문장 ${phrases.length}`}
        </SectionTitle>

        {phrases.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Segmented<ZhView>
              value={view}
              onChange={onViewChange}
              size="sm"
              options={[
                { value: "paragraph", label: "문단", icon: <AlignLeft className="size-3.5" /> },
                { value: "sentences", label: "문장별", icon: <ListOrdered className="size-3.5" /> },
              ]}
            />
            <p className="text-caption text-subtle">
              {hide
                ? "한국어만 보고 중국어로 말해 본 뒤, 눌러서 맞춰 보세요."
                : view === "sentences"
                  ? "한 문장씩 나눠 외우기 좋게 보여 줍니다."
                  : "중국어 가리기를 켜거나, 카드의 눈 아이콘으로 그 카드만 가려 즉석 번역 연습을 할 수 있어요."}
            </p>
          </div>
        )}

        {phrases.length > 0 && (
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="한국어, 한자, 병음으로 찾기"
                className="pl-9"
              />
            </div>
            <Chip selected={onlyFav} onClick={() => setOnlyFav((v) => !v)} className="h-10 px-3.5">
              즐겨찾기
            </Chip>
          </div>
        )}

        {phrases.length === 0 ? (
          <EmptyState
            icon={<Languages className="size-5" />}
            title="아직 번역한 문장이 없습니다"
            description="오늘 하고 싶었던 말 한 문장부터 중국어로 바꿔 보세요."
          />
        ) : filtered.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border-strong/70 px-4 py-8 text-center text-caption text-muted">
            조건에 맞는 문장이 없습니다.
          </p>
        ) : (
          <ul className="space-y-3">
            {filtered.map((p) => (
              <li key={p.id}>
                <PhraseCard
                  phrase={p}
                  showPinyin={showPinyin}
                  preferredLevel={level}
                  highlight={p.id === lastId}
                  view={view}
                  hide={hide}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

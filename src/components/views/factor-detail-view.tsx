"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, GitMerge, Pencil } from "lucide-react";
import { FACTOR_KINDS, FACTOR_KIND_LABEL } from "@/lib/constants";
import { formatDateKo, josa } from "@/lib/utils";
import { emotionColor } from "@/components/charts/chart-shared";
import { useEntries, useEntryFactors, useMergeFactorEntity, useToday, useUpdateFactorEntity } from "@/lib/query/hooks";
import { buildFactorIndex, entityProfile, periodLabel, periodStartOf, shiftPeriod } from "@/lib/emotion-timeline";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { PageSkeleton, QueryError } from "@/components/ui/query-state";
import type { EntryFactorsResponse, EntryWithTags, FactorEntityRow } from "@/lib/types";

const WEEKS = 12;

/** 따옴표로 감싼 이름 뒤에 붙일 조사만 */
const particle = (word: string, pair: "은/는" | "이/가") => josa(word, pair).slice(word.length);

export function FactorDetailView({ id }: { id: string }) {
  const today = useToday();
  const entries = useEntries();
  const factors = useEntryFactors();

  const failed = [entries, factors].find((q) => q.isError);
  if (failed) return <QueryError error={failed.error} onRetry={() => { void entries.refetch(); void factors.refetch(); }} />;
  if (!today || !entries.data || !factors.data) return <PageSkeleton />;

  const entity = factors.data.entities.find((e) => e.id === id);
  if (!entity) {
    return (
      <EmptyState
        title="요인을 찾을 수 없어요"
        description="합쳐졌거나 주소가 잘못되었어요."
        action={<ButtonLink href="/dashboard">대시보드로</ButtonLink>}
      />
    );
  }
  if (entity.merged_into) {
    const target = factors.data.entities.find((e) => e.id === entity.merged_into);
    return (
      <EmptyState
        title={`‘${entity.name}’${particle(entity.name, "은/는")} 다른 요인에 합쳐졌어요`}
        action={<ButtonLink href={`/dashboard/factors/${entity.merged_into}`}>{target ? `${target.name} 보기` : "합친 요인 보기"}</ButtonLink>}
      />
    );
  }
  return <FactorDetail today={today} entity={entity} entries={entries.data} data={factors.data} />;
}

function FactorDetail({
  today,
  entity,
  entries,
  data,
}: {
  today: string;
  entity: FactorEntityRow;
  entries: EntryWithTags[];
  data: EntryFactorsResponse;
}) {
  // 숨긴 요인도 이 화면에서는 보이게 (숨김만 풀어서 센다)
  const index = React.useMemo(
    () => buildFactorIndex(data.factors, data.entities.map((e) => (e.id === entity.id ? { ...e, hidden: false } : e))),
    [data, entity.id],
  );
  const profile = React.useMemo(() => entityProfile(entries, index, entity.id), [entries, index, entity.id]);

  const weeks = React.useMemo(() => {
    const cur = periodStartOf(today, "week");
    const firstWeek = profile.first ? periodStartOf(profile.first, "week") : cur;
    const cols: { start: string; count: number }[] = [];
    for (let i = WEEKS - 1; i >= 0; i--) {
      const start = shiftPeriod(cur, "week", -i);
      if (start < firstWeek && cols.length === 0 && i > 3) continue;
      const end = shiftPeriod(start, "week", 1);
      cols.push({ start, count: new Set(profile.mentions.filter((m) => m.date >= start && m.date < end).map((m) => m.entryId)).size });
    }
    return cols;
  }, [today, profile]);
  const weekMax = Math.max(1, ...weeks.map((w) => w.count));
  const emoMax = Math.max(1, ...profile.emotions.map((e) => e.count));

  // 기록마다 한 줄 (같은 기록에서 두 감정이면 함께)
  const byEntry = React.useMemo(() => {
    const m = new Map<string, { entryId: string; date: string; items: typeof profile.mentions }>();
    for (const x of profile.mentions) {
      const row = m.get(x.entryId) ?? { entryId: x.entryId, date: x.date, items: [] };
      row.items.push(x);
      m.set(x.entryId, row);
    }
    return [...m.values()];
  }, [profile]);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-3">
        <Link href="/dashboard" className="inline-flex items-center gap-1 text-caption text-muted hover:text-foreground">
          <ArrowLeft className="size-3.5" /> 대시보드
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-title font-semibold sm:text-display">{entity.name}</h1>
          <Badge>{FACTOR_KIND_LABEL[entity.kind]}</Badge>
          {entity.hidden && <Badge tone="warning">숨김</Badge>}
        </div>
        <p className="text-caption text-muted">
          {profile.entryCount === 0
            ? "아직 이 요인이 나온 기록이 없어요."
            : `처음 ${formatDateKo(profile.first!, "M/d")} · 마지막 ${formatDateKo(profile.last!, "M/d")} · 기록 ${profile.entryCount}개`}
        </p>
      </div>

      {profile.emotions.length > 0 && (
        <Card>
          <CardHeader title={`${josa(entity.name, "과/와")} 함께 느낀 감정`} description="이 요인이 나온 기록에서, 감정별로 센 기록 수" />
          <CardBody className="space-y-2.5 pt-4">
            {profile.emotions.map((e) => (
              <div key={e.emotion} className="flex items-center gap-3">
                <span className="w-12 shrink-0 text-caption font-medium">{e.emotion}</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
                  <span className="block h-full rounded-full" style={{ width: `${(e.count / emoMax) * 100}%`, background: emotionColor(e.emotion) }} />
                </span>
                <span className="w-8 shrink-0 text-right text-caption tabular text-muted">{e.count}</span>
              </div>
            ))}
          </CardBody>
        </Card>
      )}

      {profile.entryCount > 0 && (
        <Card>
          <CardHeader title="주마다" description={`최근 ${weeks.length}주, 이 요인이 나온 기록 수`} />
          <CardBody className="pt-4">
            <div className="flex h-24 items-end gap-1">
              {weeks.map((w) => (
                <Link
                  key={w.start}
                  href={`/dashboard?s=${w.start}`}
                  className="group flex h-full flex-1 flex-col items-center justify-end gap-1"
                  title={`${periodLabel(w.start, "week")} · ${w.count}번`}
                >
                  <span className="text-micro tabular text-subtle opacity-0 group-hover:opacity-100">{w.count || ""}</span>
                  <span
                    className="w-full max-w-6 rounded-sm bg-accent/80 transition-opacity group-hover:opacity-80"
                    style={{ height: w.count ? `${Math.max(8, (w.count / weekMax) * 70)}%` : "2px", opacity: w.count ? 1 : 0.3 }}
                  />
                  <span className="text-micro tabular text-subtle">{periodLabel(w.start, "week", true)}</span>
                </Link>
              ))}
            </div>
          </CardBody>
        </Card>
      )}

      {byEntry.length > 0 && (
        <Card>
          <CardHeader title="기록" description="이 요인이 나온 부분을 그대로 옮겼어요" />
          <CardBody className="pt-3">
            <ul className="-mx-2 space-y-0.5">
              {byEntry.map((r) => (
                <li key={r.entryId}>
                  <Link href={`/entries/${r.entryId}`} className="block rounded-md px-2 py-2.5 transition-colors hover:bg-surface-2">
                    <span className="flex items-center gap-2 text-caption">
                      <span className="font-medium tabular">{formatDateKo(r.date, "M/d (EEE)")}</span>
                      {r.items.map((x) => (
                        <span key={x.emotion} className="inline-flex items-center gap-1 text-muted">
                          <span className="size-2 rounded-full" style={{ background: emotionColor(x.emotion) }} />
                          {x.emotion}
                        </span>
                      ))}
                    </span>
                    {[...new Set(r.items.map((x) => x.quote))].map((q) => (
                      <span key={q} className="mt-1 block text-caption text-foreground/90">“{q}”</span>
                    ))}
                    {r.items[0].label && <span className="mt-0.5 block text-micro text-subtle">{r.items[0].label}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}

      <ManageCard entity={entity} data={data} index={index} />
    </div>
  );
}

/** 이름 바꾸기 · 숨기기 · 다른 요인과 합치기 */
function ManageCard({
  entity,
  data,
  index,
}: {
  entity: FactorEntityRow;
  data: EntryFactorsResponse;
  index: ReturnType<typeof buildFactorIndex>;
}) {
  const router = useRouter();
  const update = useUpdateFactorEntity();
  const merge = useMergeFactorEntity();
  const [editing, setEditing] = React.useState(false);
  const [name, setName] = React.useState(entity.name);
  const [target, setTarget] = React.useState("");
  const [confirm, setConfirm] = React.useState(false);

  // 합칠 후보: 많이 나온 순, 같은 종류 먼저
  const counts = React.useMemo(() => {
    const m = new Map<string, number>();
    for (const list of index.byEntry.values()) for (const f of list) m.set(f.entity_id, (m.get(f.entity_id) ?? 0) + 1);
    return m;
  }, [index]);
  const candidates = data.entities
    .filter((e) => e.id !== entity.id && !e.merged_into)
    .sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0));
  const targetEntity = data.entities.find((e) => e.id === target);

  return (
    <Card>
      <CardHeader title="요인 정리" description="이름이 이상하거나 같은 것이 둘로 나뉘었으면 여기서 고쳐요" />
      <CardBody className="space-y-5 pt-4">
        <section className="space-y-2">
          <p className="text-micro font-semibold text-subtle">이름</p>
          {editing ? (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                update.mutate({ id: entity.id, name: name.trim() }, { onSuccess: () => setEditing(false) });
              }}
            >
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} autoFocus aria-label="요인 이름" />
              <Button type="submit" size="md" loading={update.isPending} disabled={!name.trim() || name.trim() === entity.name}>
                저장
              </Button>
              <Button type="button" variant="ghost" size="md" onClick={() => { setEditing(false); setName(entity.name); }}>
                취소
              </Button>
            </form>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
              <Pencil className="size-3.5" /> 이름 바꾸기
            </Button>
          )}
          {update.isError && <p className="text-caption text-danger">{update.error.message}</p>}
          {entity.aliases.length > 0 && <p className="text-micro text-subtle">다른 표현: {entity.aliases.join(", ")}</p>}
        </section>

        <section className="space-y-2">
          <p className="text-micro font-semibold text-subtle">다른 요인과 합치기</p>
          <div className="flex gap-2">
            <select
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              aria-label="합칠 요인"
              className="h-10 min-w-0 flex-1 rounded-md border border-border bg-surface px-3 text-body"
            >
              <option value="">합칠 요인 고르기</option>
              {[entity.kind, ...FACTOR_KINDS.filter((k) => k !== entity.kind)].map((k) => {
                const list = candidates.filter((c) => c.kind === k);
                if (!list.length) return null;
                return (
                  <optgroup key={k} label={FACTOR_KIND_LABEL[k]}>
                    {list.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({counts.get(c.id) ?? 0})
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
            <Button variant="secondary" size="md" disabled={!target} onClick={() => setConfirm(true)}>
              <GitMerge className="size-4" /> 합치기
            </Button>
          </div>
        </section>

        <section className="space-y-2">
          <p className="text-micro font-semibold text-subtle">숨기기</p>
          <p className="text-caption text-muted">숨기면 대시보드에서 세지 않아요. 기록은 그대로예요.</p>
          <Button variant="ghost" size="sm" loading={update.isPending} onClick={() => update.mutate({ id: entity.id, hidden: !entity.hidden })}>
            {entity.hidden ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />} {entity.hidden ? "다시 보이기" : "숨기기"}
          </Button>
        </section>
      </CardBody>

      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="요인을 합칠까요?"
        description={
          targetEntity
            ? `‘${entity.name}’${particle(entity.name, "이/가")} 나온 기록을 모두 ‘${targetEntity.name}’ 쪽으로 옮겨요. 되돌릴 수 없어요.`
            : undefined
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>취소</Button>
            <Button
              variant="primary"
              loading={merge.isPending}
              onClick={() =>
                merge.mutate(
                  { id: entity.id, into: target },
                  { onSuccess: () => { setConfirm(false); router.replace(`/dashboard/factors/${target}`); } },
                )
              }
            >
              합치기
            </Button>
          </>
        }
      >
        {merge.isError && <p className="text-caption text-danger">{merge.error.message}</p>}
      </Dialog>
    </Card>
  );
}

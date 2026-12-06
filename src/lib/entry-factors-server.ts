import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchEntries, fetchEntry } from "@/lib/data";
import { hasOpenAI } from "@/lib/openai";
import {
  extractEntryFactors,
  FACTOR_PROMPT_VERSION,
  nameKey,
  type DictItem,
  type ExtractedFactor,
} from "@/lib/ai/entry-factors";
import type { FactorKind } from "@/lib/constants";
import type { EntryWithTags } from "@/lib/types";

/**
 * 감정 요인 뽑기·저장 (서버 전용).
 * - 기록 저장·수정·태그 수정 뒤 after() 로 refreshEntryFactors
 * - 대시보드를 열 때 밀린 기록은 backfill 로 몇 개씩
 */

/** AI 한 번에 읽을 기록 수 (실험: 4개에 15~20초) */
const BATCH = 4;
/** 같은 기록을 몇 번까지 다시 시도할지 */
const MAX_ATTEMPTS = 3;

type TagLite = { kind: string; value: string };
type EntryLite = {
  id: string;
  entry_date: string;
  created_at: string;
  updated_at: string;
  risk_flag: boolean;
  entry_tags: TagLite[];
};
type RunRow = { entry_id: string; source_sig: string; status: "done" | "empty" | "failed"; attempts: number };

const emotionsOf = (tags: TagLite[]) => tags.filter((t) => t.kind === "emotion").map((t) => t.value);

/**
 * 다시 뽑아야 하는지 판단하는 지문.
 * 본문·날짜를 고치면 updated_at 이 바뀌고, 태그 수정은 감정 묶음이 바뀔 때만 다시 뽑는다.
 */
export function factorSig(e: { updated_at: string; entry_tags: TagLite[] }) {
  return `v${FACTOR_PROMPT_VERSION}|${e.updated_at}|${emotionsOf(e.entry_tags).sort().join(",")}`;
}

function needsRun(e: EntryLite, run: RunRow | undefined) {
  if (e.risk_flag) return false;
  if (!run) return true;
  if (run.source_sig !== factorSig(e)) return true;
  return run.status === "failed" && run.attempts < MAX_ATTEMPTS;
}

/** 밀린 기록 (오래된 순) + 위기 표시가 붙었는데 요인이 남은 기록 */
export async function pendingEntries(supabase: SupabaseClient) {
  const [entries, runs] = await Promise.all([
    supabase
      .from("entries")
      .select("id, entry_date, created_at, updated_at, risk_flag, entry_tags(kind, value)")
      .order("entry_date", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(5000),
    supabase.from("entry_factor_runs").select("entry_id, source_sig, status, attempts"),
  ]);
  if (entries.error) throw entries.error;
  if (runs.error) throw runs.error;
  const runMap = new Map((runs.data as RunRow[]).map((r) => [r.entry_id, r]));
  const list = entries.data as EntryLite[];
  // 방금 저장·수정한 기록은 그 요청의 after() 가 뽑는 중이라 2분 동안은 밀린 것으로 치지 않는다
  const now = Date.now();
  const busy = (e: EntryLite) => now - Date.parse(e.updated_at) < 120_000;
  return {
    pending: list.filter((e) => needsRun(e, runMap.get(e.id)) && !busy(e)).map((e) => e.id),
    riskWithRun: list.filter((e) => e.risk_flag && runMap.has(e.id)).map((e) => e.id),
  };
}

/** 위기 표시 기록은 분석하지 않는다 (사람 우선 원칙). 이미 뽑은 요인이 있으면 지운다 */
async function clearFactors(supabase: SupabaseClient, ids: string[]) {
  if (!ids.length) return;
  await supabase.from("entry_factors").delete().in("entry_id", ids);
  await supabase.from("entry_factor_runs").delete().in("entry_id", ids);
}

interface Dictionary {
  items: DictItem[];
  /** 합쳐진 요인 → 합친 곳 */
  mergedTo: Map<string, string>;
}

/** 요인 사전: 많이 나온 순 → 최근에 만든 순. 합쳐진 요인은 빼고 이름만 합친 곳의 별칭으로 붙인다 */
async function loadDictionary(supabase: SupabaseClient): Promise<Dictionary> {
  const { data, error } = await supabase
    .from("factor_entities")
    .select("id, kind, name, aliases, merged_into, created_at, entry_factors(count)");
  if (error) throw error;
  type Row = {
    id: string;
    kind: FactorKind;
    name: string;
    aliases: string[];
    merged_into: string | null;
    created_at: string;
    entry_factors: { count: number }[];
  };
  const rows = (data ?? []) as Row[];
  const mergedTo = new Map(rows.filter((r) => r.merged_into).map((r) => [r.id, r.merged_into!]));
  const live = rows.filter((r) => !r.merged_into);
  const extraAliases = new Map<string, string[]>();
  for (const r of rows) {
    if (!r.merged_into) continue;
    const list = extraAliases.get(r.merged_into) ?? [];
    list.push(r.name);
    extraAliases.set(r.merged_into, list);
  }
  const count = (r: Row) => r.entry_factors?.[0]?.count ?? 0;
  const items = live
    .sort((a, b) => count(b) - count(a) || b.created_at.localeCompare(a.created_at))
    .map((r) => ({
      id: r.id,
      kind: r.kind,
      name: r.name,
      aliases: [...new Set([...(extraAliases.get(r.id) ?? []), ...r.aliases])],
    }));
  return { items, mergedTo };
}

/** 새 이름을 사전에 넣고 id 를 돌려준다 (같은 이름이 이미 있으면 그것, 합쳐진 것이면 합친 곳) */
async function ensureEntities(
  supabase: SupabaseClient,
  userId: string,
  dict: Dictionary,
  factors: ExtractedFactor[],
): Promise<Map<string, string>> {
  const keyOf = (kind: FactorKind, name: string) => `${kind}:${nameKey(name)}`;
  const ids = new Map<string, string>();
  const fresh = new Map<string, { kind: FactorKind; name: string }>();
  for (const f of factors) {
    if (f.entityId) continue;
    const k = keyOf(f.kind, f.name);
    if (!fresh.has(k)) fresh.set(k, { kind: f.kind, name: f.name });
  }
  if (fresh.size) {
    const { data, error } = await supabase
      .from("factor_entities")
      .upsert(
        [...fresh.values()].map((v) => ({ user_id: userId, kind: v.kind, name: v.name })),
        { onConflict: "user_id,kind,name" },
      )
      .select("id, kind, name, merged_into");
    if (error) throw error;
    for (const r of (data ?? []) as { id: string; kind: FactorKind; name: string; merged_into: string | null }[]) {
      const target = r.merged_into ?? r.id;
      ids.set(keyOf(r.kind, r.name), target);
      // 다음 묶음부터는 사전에서 고르게 맨 앞에 넣는다
      if (!r.merged_into && !dict.items.some((d) => d.id === r.id)) {
        dict.items.unshift({ id: r.id, kind: r.kind, name: r.name, aliases: [] });
      }
    }
  }
  return ids;
}

async function saveBatch(
  supabase: SupabaseClient,
  userId: string,
  dict: Dictionary,
  entries: EntryWithTags[],
  results: Map<string, ExtractedFactor[]>,
  model: string,
) {
  const all = entries.flatMap((e) => results.get(e.id) ?? []);
  const newIds = await ensureEntities(supabase, userId, dict, all);
  const resolve = (f: ExtractedFactor) => {
    const id = f.entityId ?? newIds.get(`${f.kind}:${nameKey(f.name)}`);
    return id ? (dict.mergedTo.get(id) ?? id) : null;
  };

  const ids = entries.map((e) => e.id);
  const del = await supabase.from("entry_factors").delete().in("entry_id", ids);
  if (del.error) throw del.error;

  const seen = new Set<string>();
  const rows = entries.flatMap((e) =>
    (results.get(e.id) ?? []).flatMap((f) => {
      const entity_id = resolve(f);
      const key = `${e.id}:${entity_id}:${f.emotion}`;
      if (!entity_id || seen.has(key)) return [];
      seen.add(key);
      return [{ user_id: userId, entry_id: e.id, entity_id, emotion: f.emotion, label: f.label, quote: f.quote }];
    }),
  );
  if (rows.length) {
    // 저장 직후 요청과 소급이 겹쳐도 깨지지 않게 같은 행은 건너뛴다
    const ins = await supabase
      .from("entry_factors")
      .upsert(rows, { onConflict: "entry_id,entity_id,emotion", ignoreDuplicates: true });
    if (ins.error) throw ins.error;
  }

  const now = new Date().toISOString();
  const runs = await supabase.from("entry_factor_runs").upsert(
    entries.map((e) => ({
      entry_id: e.id,
      user_id: userId,
      source_sig: factorSig(e),
      status: rows.some((r) => r.entry_id === e.id) ? "done" : "empty",
      attempts: 1,
      model,
      error: null,
      updated_at: now,
    })),
    { onConflict: "entry_id" },
  );
  if (runs.error) throw runs.error;
}

async function markFailed(supabase: SupabaseClient, userId: string, entries: EntryWithTags[], message: string) {
  const { data } = await supabase
    .from("entry_factor_runs")
    .select("entry_id, source_sig, attempts")
    .in("entry_id", entries.map((e) => e.id));
  const prev = new Map((data ?? []).map((r) => [r.entry_id as string, r as { source_sig: string; attempts: number }]));
  const now = new Date().toISOString();
  await supabase.from("entry_factor_runs").upsert(
    entries.map((e) => {
      const sig = factorSig(e);
      const p = prev.get(e.id);
      return {
        entry_id: e.id,
        user_id: userId,
        source_sig: sig,
        status: "failed",
        attempts: p && p.source_sig === sig ? p.attempts + 1 : 1,
        model: null,
        error: message.slice(0, 500),
        updated_at: now,
      };
    }),
    { onConflict: "entry_id" },
  );
}

/** 기록들의 요인을 (다시) 뽑아 저장한다. 감정 태그가 없는 기록은 AI 없이 empty 로 둔다 */
export async function extractAndSave(supabase: SupabaseClient, userId: string, entries: EntryWithTags[]) {
  const target = entries.filter((e) => !e.risk_flag);
  const dict = await loadDictionary(supabase);
  const batches: EntryWithTags[][] = [];
  for (let i = 0; i < target.length; i += BATCH) batches.push(target.slice(i, i + BATCH));
  let processed = 0;
  let failed = 0;

  for (let i = 0; i < batches.length; ) {
    // 사전이 작을 때는 하나씩 (이름이 갈라지지 않게), 어느 정도 차면 셋씩 함께 읽는다
    const group = batches.slice(i, i + (dict.items.length < 20 ? 1 : 3));
    i += group.length;
    const outs = await Promise.allSettled(
      group.map(async (batch) => {
        const withEmotion = batch.filter((e) => emotionsOf(e.entry_tags).length > 0);
        if (!withEmotion.length) return { model: "none", results: new Map<string, ExtractedFactor[]>() };
        return extractEntryFactors({ entries: withEmotion, dictionary: dict.items });
      }),
    );
    // 저장은 차례로: 같은 새 이름이 두 묶음에서 나와도 사전에 한 번만 들어간다
    for (let j = 0; j < group.length; j++) {
      const batch = group[j];
      const out = outs[j];
      try {
        if (out.status === "rejected") throw out.reason;
        const results = out.value.results;
        for (const e of batch) if (!results.has(e.id)) results.set(e.id, []);
        await saveBatch(supabase, userId, dict, batch, results, out.value.model);
        processed += batch.length;
      } catch (e) {
        console.error("[entry-factors]", e);
        failed += batch.length;
        await markFailed(supabase, userId, batch, e instanceof Error ? e.message : "요인 분석 실패");
      }
    }
  }
  return { processed, failed };
}

/**
 * 기록 하나가 바뀐 뒤 (저장·본문 수정·태그 수정). after() 안에서 부른다.
 * 지문이 같으면 AI 를 부르지 않는다.
 */
export async function refreshEntryFactors(supabase: SupabaseClient, userId: string, entryId: string) {
  try {
    if (!hasOpenAI()) return;
    const entry = await fetchEntry(supabase, entryId);
    if (!entry) return;
    if (entry.risk_flag) return void (await clearFactors(supabase, [entryId]));
    const { data: run } = await supabase
      .from("entry_factor_runs")
      .select("entry_id, source_sig, status, attempts")
      .eq("entry_id", entryId)
      .maybeSingle<RunRow>();
    if (!needsRun(entry, run ?? undefined)) return;
    await extractAndSave(supabase, userId, [entry]);
  } catch (e) {
    console.error("[entry-factors refresh]", e);
  }
}

/**
 * 날짜·시각만 고쳤을 때: 본문과 감정은 그대로라 다시 뽑지 않고 지문만 새로 맞춘다.
 * (지문에 updated_at 이 들어 있어 그냥 두면 밀린 기록으로 잡힌다)
 */
export async function touchFactorRun(supabase: SupabaseClient, entryId: string) {
  try {
    const [{ data: entry }, { data: run }] = await Promise.all([
      supabase.from("entries").select("id, updated_at, entry_tags(kind, value)").eq("id", entryId).maybeSingle(),
      supabase.from("entry_factor_runs").select("source_sig, status").eq("entry_id", entryId).maybeSingle(),
    ]);
    if (!entry || !run || run.status === "failed") return;
    const next = factorSig(entry as { updated_at: string; entry_tags: TagLite[] });
    const tail = (sig: string) => sig.split("|").slice(2).join("|"); // 감정 묶음
    const head = (sig: string) => sig.split("|")[0]; // 프롬프트 버전
    if (head(run.source_sig) !== head(next) || tail(run.source_sig) !== tail(next)) return;
    await supabase.from("entry_factor_runs").update({ source_sig: next }).eq("entry_id", entryId);
  } catch (e) {
    console.error("[entry-factors touch]", e);
  }
}

/** 밀린 기록을 최대 limit 개 처리하고 남은 수를 돌려준다 */
export async function backfillFactors(supabase: SupabaseClient, userId: string, limit: number) {
  const { pending, riskWithRun } = await pendingEntries(supabase);
  await clearFactors(supabase, riskWithRun);
  const ids = pending.slice(0, limit);
  if (!ids.length) return { processed: 0, failed: 0, pending: 0 };
  const entries = await fetchEntries(supabase, { ids, ascending: true });
  const { processed, failed } = await extractAndSave(supabase, userId, entries);
  const after = await pendingEntries(supabase);
  return { processed, failed, pending: after.pending.length };
}

import { zodTextFormat } from "openai/helpers/zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { openai, MODELS } from "@/lib/openai";
import type { EntryMode, EntrySummary } from "@/lib/types";
import { EntrySummarySchema } from "./schemas";
import { SUMMARY_SYSTEM_PROMPT } from "./prompts";
import { reasoningFor } from "./tagging";

/** 기록 한 건의 핵심 요약 (제목 한 줄 + 요점 1~3개) */
export async function summarizeEntry(input: { content: string; mode: EntryMode }): Promise<EntrySummary> {
  const model = MODELS.fast;
  const res = await openai().responses.parse({
    model,
    ...reasoningFor(model, "minimal"),
    input: [
      { role: "system", content: SUMMARY_SYSTEM_PROMPT },
      {
        role: "user",
        content: [
          `기록 방식: ${input.mode === "free" ? "자유 메모" : "셀프 대화(사용자가 두 화자를 모두 직접 맡아 스스로와 나눈 대화)"}`,
          "",
          "----- 기록 -----",
          input.content,
        ].join("\n"),
      },
    ],
    text: { format: zodTextFormat(EntrySummarySchema, "entry_summary") },
  });

  const out = res.output_parsed;
  if (!out) throw new Error("요약 결과를 해석하지 못했습니다.");
  const title = out.title.trim().replace(/[.。]+$/, "");
  const points = out.points.map((p) => p.trim()).filter(Boolean).slice(0, 3);
  if (!title) throw new Error("요약 제목이 비어 있습니다.");
  return { title, points };
}

/** 요약을 만들어 저장한다. 실패하면 null (기록은 그대로 둔다) */
export async function saveEntrySummary(
  supabase: SupabaseClient,
  entry: { id: string; content: string; mode: EntryMode },
): Promise<EntrySummary | null> {
  try {
    const summary = await summarizeEntry(entry);
    const { error } = await supabase.from("entries").update({ summary }).eq("id", entry.id);
    if (error) throw error;
    return summary;
  } catch (e) {
    console.error("[summary]", entry.id, e);
    return null;
  }
}

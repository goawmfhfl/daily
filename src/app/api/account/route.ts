import { handler, requireUser, json, fail } from "@/lib/api-server";
import { removeUserAudio } from "@/lib/ai/hsk-audio";
import { removeUserImages } from "@/lib/ai/hsk-image";

/**
 * DELETE /api/account — 내 기록 데이터 전체 삭제.
 * entries 삭제 시 태그·임베딩·근거는 cascade. reports, habits 는 별도 삭제.
 * 인증 계정 자체 삭제는 service role 이 필요하므로 여기서 하지 않는다.
 */
export const DELETE = handler(async () => {
  const { supabase, user } = await requireUser();
  const steps = [
    supabase.from("reports").delete().eq("user_id", user.id),
    // 지침별 판단 · 반영 기록은 리포트와 함께 cascade, 지침은 따로
    supabase.from("behavior_guidelines").delete().eq("user_id", user.id),
    supabase.from("daily_briefs").delete().eq("user_id", user.id),
    supabase.from("today_messages").delete().eq("user_id", user.id),
    supabase.from("period_insights").delete().eq("user_id", user.id),
    // 기록별 감정 요인·뽑기 상태는 cascade, 요인 사전은 따로
    supabase.from("entries").delete().eq("user_id", user.id),
    supabase.from("entry_folders").delete().eq("user_id", user.id),
    supabase.from("factor_entities").delete().eq("user_id", user.id),
    // 꿈 만다라트: 카테고리·칸·칸 기록·돌아보기·요인 잇기는 판 삭제 시 cascade
    supabase.from("dream_boards").delete().eq("user_id", user.id),
    // 활동 메모는 체크와 함께 cascade, 메모 돌아보기는 "전체" 정리가 활동에 묶이지 않아 따로
    supabase.from("habit_note_insights").delete().eq("user_id", user.id),
    supabase.from("habits").delete().eq("user_id", user.id),
    supabase.from("todos").delete().eq("user_id", user.id),
    supabase.from("todo_insights").delete().eq("user_id", user.id),
    supabase.from("experiences").delete().eq("user_id", user.id),
    supabase.from("zh_vocab").delete().eq("user_id", user.id),
    supabase.from("talk_sessions").delete().eq("user_id", user.id),
    supabase.from("zh_writings").delete().eq("user_id", user.id),
    supabase.from("zh_phrases").delete().eq("user_id", user.id),
    // 풀이는 세트 삭제 시 cascade
    supabase.from("hsk_sets").delete().eq("user_id", user.id),
    // 구절은 책 삭제 시 cascade
    supabase.from("books").delete().eq("user_id", user.id),
  ];
  // 표지 파일 (책 행을 지우기 전에 경로를 모아 둔다)
  const { data: covers } = await supabase.from("books").select("cover_path").not("cover_path", "is", null);
  for (const s of steps) {
    const { error } = await s;
    if (error) return fail(error.message, 500);
  }
  const paths = (covers ?? []).map((c) => c.cover_path as string);
  if (paths.length) await supabase.storage.from("book-covers").remove(paths);
  // HSK 듣기 음성
  await removeUserAudio(supabase, user.id).catch((e) => console.warn(e));
  // HSK 쓰기 그림
  await removeUserImages(supabase, user.id).catch((e) => console.warn(e));
  return json({ ok: true });
});

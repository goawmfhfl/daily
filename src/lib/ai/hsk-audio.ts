import type { SupabaseClient } from "@supabase/supabase-js";
import { openai } from "@/lib/openai";
import { allClips, clipInfo, type ClipInfo } from "@/lib/hsk-listening";
import type { HskBlank, HskListenScript } from "@/lib/types";

/*
 * HSK 듣기 음성: 문장(클립)마다 합성해서 Storage hsk-audio/{user_id}/{set_id}/{clip}.mp3 에 둔다.
 * 세트를 만들 때 미리 다 만들어 두고, 빠진 클립은 처음 들을 때 만든다 (getClipAudio).
 * 한 번 만든 음성은 바뀌지 않는다 (세트는 고치지 않으므로).
 */

export const AUDIO_BUCKET = "hsk-audio";

/** 합성 모델. 회화 탭과 같은 설정을 쓴다 (gpt-4o-mini-tts 는 2027-01-06 종료 예정 → 환경 변수로 바꾼다) */
export const ttsModel = () => process.env.OPENAI_MODEL_TTS || "gpt-4o-mini-tts";

export const audioPath = (userId: string, setId: string, clip: string) => `${userId}/${setId}/${clip}.mp3`;

/** 역할별 읽는 방식 (gpt-* 합성 모델만 받는다) */
function instructions(c: ClipInfo) {
  if (c.role !== "line") {
    return "你是HSK听力考试的播音员。用标准普通话平稳、清楚地读出来，语速适中，不带感情色彩。";
  }
  if (c.monologue) {
    return "这是HSK五级听力考试录音里的一段独白。用标准普通话自然地朗读，语速正常（每分钟约200字），语气符合内容，吐字清楚。";
  }
  return "这是HSK五级听力考试录音里的一句日常对话。用标准普通话像真人一样自然地说，语速正常，语气符合说话人的情绪，吐字清楚。";
}

export async function synthesize(c: ClipInfo, voice: string, model = ttsModel()): Promise<ArrayBuffer> {
  const audio = await openai().audio.speech.create({
    model,
    voice,
    input: c.text,
    response_format: "mp3",
    ...(model.startsWith("gpt-") ? { instructions: instructions(c) } : {}),
  });
  return audio.arrayBuffer();
}

/** 저장된 클립을 내려받고, 없으면 만들어 저장한다 */
export async function getClipAudio(
  supabase: SupabaseClient,
  set: { id: string; user_id: string; script: HskListenScript; blanks: HskBlank[] },
  clip: string,
): Promise<ArrayBuffer | null> {
  const info = clipInfo(set.script, set.blanks, clip);
  if (!info) return null;
  const path = audioPath(set.user_id, set.id, clip);
  const { data } = await supabase.storage.from(AUDIO_BUCKET).download(path);
  if (data) return data.arrayBuffer();
  const buf = await synthesize(info, set.script.voices[info.speaker], set.script.tts_model || ttsModel());
  await supabase.storage
    .from(AUDIO_BUCKET)
    .upload(path, new Blob([buf], { type: "audio/mpeg" }), { contentType: "audio/mpeg", upsert: true });
  return buf;
}

/**
 * 세트의 클립을 모두 미리 만든다 (동시에 몇 개씩). 시간 안에 못 만든 것 · 실패한 것은 건너뛴다 —
 * 들을 때 getClipAudio 가 채운다. 만든 클립 수를 돌려준다.
 */
export async function prepareAudio(
  supabase: SupabaseClient,
  set: { id: string; user_id: string; script: HskListenScript; blanks: HskBlank[] },
  opts: { deadline: number; concurrency?: number },
): Promise<{ done: number; total: number }> {
  const clips = allClips(set.script, set.blanks);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < clips.length && Date.now() < opts.deadline) {
      const c = clips[next++];
      try {
        const buf = await synthesize(c, set.script.voices[c.speaker], set.script.tts_model || ttsModel());
        const { error } = await supabase.storage
          .from(AUDIO_BUCKET)
          .upload(audioPath(set.user_id, set.id, c.id), new Blob([buf], { type: "audio/mpeg" }), {
            contentType: "audio/mpeg",
            upsert: true,
          });
        if (!error) done++;
        else console.warn(`[hsk-audio] ${c.id} 저장 실패: ${error.message}`);
      } catch (e) {
        console.warn(`[hsk-audio] ${c.id} 합성 실패: ${e instanceof Error ? e.message : e}`);
      }
    }
  };
  await Promise.all(Array.from({ length: opts.concurrency ?? 6 }, worker));
  return { done, total: clips.length };
}

/** 계정 · 세트를 지울 때 음성 파일도 (사용자 폴더 아래 세트 폴더들) */
export async function removeUserAudio(supabase: SupabaseClient, userId: string) {
  const { data: folders } = await supabase.storage.from(AUDIO_BUCKET).list(userId, { limit: 1000 });
  for (const f of folders ?? []) {
    const { data: files } = await supabase.storage.from(AUDIO_BUCKET).list(`${userId}/${f.name}`, { limit: 100 });
    const paths = (files ?? []).map((x) => `${userId}/${f.name}/${x.name}`);
    if (paths.length) await supabase.storage.from(AUDIO_BUCKET).remove(paths);
  }
}

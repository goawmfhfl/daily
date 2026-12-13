import type { SupabaseClient } from "@supabase/supabase-js";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { openai, MODELS, reasoning } from "@/lib/openai";

/*
 * HSK 그림 문제: 여러 장면을 한 장에 그려서(인물 모습이 칸마다 같도록) Storage 에 둔다.
 *   hsk-images/{user_id}/{set_id}/panels.jpg
 *   쓰기 1부분: 네 칸 그림 (2×2 정사각형, 교재 삽화풍)
 *   말하기 2부분: 사진 세 장 (세로로 긴 한 장에 위 · 가운데 · 아래, 사진풍) — 화면이 셋으로 잘라 교재처럼 놓는다
 * 그린 뒤에는 다른 눈(이미지를 읽는 모델)으로 칸마다 계획한 장면이 보이는지 확인한다.
 */

export const IMAGE_BUCKET = "hsk-images";

/** 그림 모델. gpt-image-2.6-flare 는 1024 정사각형 한 장에 10초 안팎 */
export const imageModel = () => process.env.OPENAI_MODEL_IMAGE || "gpt-image-2.6-flare";

export const panelsPath = (userId: string, setId: string) => `${userId}/${setId}/panels.jpg`;

export interface PanelPlan {
  characters_en: string;
  setting_en: string;
  panels: Array<{ draw_en: string }>;
}

/** grid4: 2×2 네 칸 (쓰기 1부분) · stack3: 위아래로 사진 세 장 (말하기 2부분) */
export type PanelLayout = "grid4" | "stack3";

const LAYOUT = {
  grid4: {
    count: 4,
    size: "1024x1024",
    positions: ["top-left", "top-right", "bottom-left", "bottom-right"],
    intro: [
      "A four-panel picture story for a Chinese language writing exam, arranged as a 2x2 grid of four equal square panels separated by thin white gutters.",
      "Reading order: top-left (1), top-right (2), bottom-left (3), bottom-right (4).",
      "Style: clean, friendly textbook illustration, soft flat colors, clear outlines, simple uncluttered backgrounds, everyday modern China. Each panel shows one clear moment; actions and facial expressions are easy to read at a glance.",
    ],
    order_ko: "HSK 쓰기 시험의 네 칸 그림(2×2)입니다. 왼쪽 위(1) → 오른쪽 위(2) → 왼쪽 아래(3) → 오른쪽 아래(4) 순서로 읽습니다.",
  },
  stack3: {
    count: 3,
    size: "1024x1536",
    positions: ["top", "middle", "bottom"],
    intro: [
      "Three realistic photographs for a Chinese speaking exam, stacked vertically as three equal horizontal panels (each panel exactly one third of the image height, full width), separated by thin pure white horizontal gutters.",
      "Reading order: top panel (1), middle panel (2), bottom panel (3).",
      "Style: natural, realistic stock photography like a language textbook: real-looking people in everyday modern China, soft even daylight, simple uncluttered background, people clearly visible, actions and facial expressions easy to read at a glance. Each panel shows one clear moment.",
    ],
    order_ko: "HSK 말하기 시험의 사진 세 장입니다. 한 장에 위(1) → 가운데(2) → 아래(3) 순서로 놓여 있습니다.",
  },
} as const;

export const panelCount = (layout: PanelLayout) => LAYOUT[layout].count;

export function panelsPrompt(plan: PanelPlan, emphasis?: string, layout: PanelLayout = "grid4") {
  const L = LAYOUT[layout];
  return [
    ...L.intro,
    `Characters (they must look identical in every panel — same face, hair and clothes): ${plan.characters_en}`,
    `Setting: ${plan.setting_en}`,
    ...plan.panels.map((p, i) => `Panel ${i + 1} (${L.positions[i]}): ${p.draw_en}`),
    emphasis ?? "",
    "No text anywhere: no letters, no Chinese characters, no numbers, no signs with writing, no speech bubbles with words, no panel numbers. A thought bubble may contain only a small picture.",
  ]
    .filter(Boolean)
    .join("\n");
}

export async function drawPanels(prompt: string, layout: PanelLayout = "grid4"): Promise<Buffer> {
  const res = await openai().images.generate({
    model: imageModel(),
    prompt,
    size: LAYOUT[layout].size,
    quality: "medium",
    output_format: "jpeg",
    n: 1,
  });
  const b64 = res.data?.[0]?.b64_json;
  if (!b64) throw new Error("그림을 받지 못했습니다.");
  return Buffer.from(b64, "base64");
}

const CheckSchema = z.object({
  panels: z.array(
    z.object({
      seen_ko: z.string().describe("이 칸에 실제로 보이는 장면, 한국어 한 문장 (장소 · 인물 · 행동 · 표정)"),
      matches: z.boolean().describe("계획한 장면의 핵심(행동 · 상황 · 감정)이 그림만 보고도 알아볼 수 있게 그려졌는가"),
    }),
  ),
  has_text: z.boolean().describe("읽을 수 있는 글자 · 숫자가 그림에 있는가"),
});
export type PanelCheck = z.infer<typeof CheckSchema>;

/** 칸마다 계획한 장면이 보이는지 (다른 눈으로). 실패하면 null — 확인 없이 쓴다 */
export async function checkPanels(image: Buffer, scenes: string[], layout: PanelLayout = "grid4"): Promise<PanelCheck | null> {
  const L = LAYOUT[layout];
  const model = MODELS.fast;
  try {
    const res = await openai().responses.parse({
      model,
      ...reasoning(model, "low"),
      input: [
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: [
                L.order_ko,
                "칸마다 실제로 보이는 장면을 쓰고, 아래 계획한 장면의 핵심이 그림만 보고도 알아볼 수 있게 그려졌는지 판단하세요.",
                "수험생이 이 그림만 보고 답하므로, 계획의 핵심 행동 · 상황 · 감정이 안 보이면 matches 는 false 입니다. 배경 소품이 조금 다른 것은 괜찮습니다.",
                ...scenes.map((s, i) => `계획 ${i + 1}: ${s}`),
                `panels 는 정확히 ${L.count}개, 칸 순서대로.`,
              ].join("\n"),
            },
            { type: "input_image", image_url: `data:image/jpeg;base64,${image.toString("base64")}`, detail: "low" },
          ],
        },
      ],
      text: { format: zodTextFormat(CheckSchema, "hsk_panels_check") },
    });
    const out = res.output_parsed;
    return out && out.panels.length === L.count ? out : null;
  } catch (e) {
    console.warn(`[hsk-image] 확인 실패: ${e instanceof Error ? e.message : e}`);
    return null;
  }
}

export const failedPanels = (c: PanelCheck | null) => (c ? c.panels.flatMap((p, i) => (p.matches ? [] : [i])) : []);

/** 계정을 지울 때 그림 파일도 (사용자 폴더 아래 세트 폴더들) */
export async function removeUserImages(supabase: SupabaseClient, userId: string) {
  const { data: folders } = await supabase.storage.from(IMAGE_BUCKET).list(userId, { limit: 1000 });
  for (const f of folders ?? []) {
    const { data: files } = await supabase.storage.from(IMAGE_BUCKET).list(`${userId}/${f.name}`, { limit: 100 });
    const paths = (files ?? []).map((x) => `${userId}/${f.name}/${x.name}`);
    if (paths.length) await supabase.storage.from(IMAGE_BUCKET).remove(paths);
  }
}

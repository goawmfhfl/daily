import { handler, requireUser, json, fail } from "@/lib/api-server";

const BUCKET = "book-covers";
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX_BYTES = 2 * 1024 * 1024;

async function currentPath(supabase: Awaited<ReturnType<typeof requireUser>>["supabase"], id: string) {
  const { data } = await supabase.from("books").select("cover_path").eq("id", id).maybeSingle<{ cover_path: string | null }>();
  return data;
}

/**
 * GET /api/books/[id]/cover?v=… — 표지 이미지.
 * 비공개 버킷이라 본인 확인 뒤 내려 준다. 주소에 버전이 있어 브라우저가 오래 캐시한다.
 */
export const GET = handler(async (_req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const book = await currentPath(supabase, id);
  if (!book?.cover_path) return fail("표지가 없습니다.", 404);
  const { data, error } = await supabase.storage.from(BUCKET).download(book.cover_path);
  if (error || !data) return fail("표지를 불러오지 못했습니다.", 404);
  return new Response(data, {
    headers: {
      "Content-Type": data.type || "image/jpeg",
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
});

/** PUT /api/books/[id]/cover — 표지 올리기 (multipart, 필드 file). 화면에서 미리 줄여서 보낸다 */
export const PUT = handler(async (req, { params }) => {
  const { id } = await params;
  const { supabase, user } = await requireUser();
  const book = await currentPath(supabase, id);
  if (!book) return fail("책을 찾을 수 없습니다.", 404);

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof Blob)) return fail("이미지를 골라 주세요.");
  const ext = TYPES[file.type];
  if (!ext) return fail("JPG, PNG, WEBP 이미지만 올릴 수 있어요.");
  if (file.size > MAX_BYTES) return fail("이미지가 너무 커요 (2MB 이하).");

  // 바꿀 때마다 새 이름: 주소가 바뀌어야 캐시된 옛 표지가 보이지 않는다
  const path = `${user.id}/${id}-${Date.now().toString(36)}.${ext}`;
  const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type });
  if (upErr) return fail(upErr.message, 500);

  const { data, error } = await supabase.from("books").update({ cover_path: path }).eq("id", id).select("*").single();
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    return fail(error.message, 500);
  }
  if (book.cover_path) await supabase.storage.from(BUCKET).remove([book.cover_path]);
  return json({ book: data });
});

/** DELETE /api/books/[id]/cover — 표지 빼기 (글자 표지로) */
export const DELETE = handler(async (_req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const book = await currentPath(supabase, id);
  if (!book) return fail("책을 찾을 수 없습니다.", 404);
  const { data, error } = await supabase.from("books").update({ cover_path: null }).eq("id", id).select("*").single();
  if (error) return fail(error.message, 500);
  if (book.cover_path) await supabase.storage.from(BUCKET).remove([book.cover_path]);
  return json({ book: data });
});

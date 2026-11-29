/** 클라이언트용 fetch 래퍼 (서버 전용 import 없음) */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function api<T = unknown>(
  url: string,
  init?: Omit<RequestInit, "body"> & { body?: unknown },
): Promise<T> {
  const { body, ...rest } = init ?? {};
  const res = await fetch(url, {
    ...rest,
    headers: { "Content-Type": "application/json", ...(rest.headers ?? {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError(data?.error ?? `요청 실패 (${res.status})`, res.status);
  return data;
}

/** 파일 올리기 (multipart). JSON 머리를 붙이지 않는다 */
export async function apiForm<T = unknown>(url: string, form: FormData, method: "POST" | "PUT" = "PUT"): Promise<T> {
  const res = await fetch(url, { method, body: form });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError(data?.error ?? `요청 실패 (${res.status})`, res.status);
  return data;
}

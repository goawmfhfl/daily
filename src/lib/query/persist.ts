"use client";

import type { PersistedClient, Persister } from "@tanstack/react-query-persist-client";
import type { Query } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";

/**
 * React Query 캐시를 이 기기(IndexedDB)에 저장해, 새로고침하거나 다시 열어도 화면이 바로 이어지게 한다.
 * - 계정별로 따로 저장한다 (다른 계정으로 로그인하면 그 계정 것만 꺼낸다)
 * - 배포가 바뀌면(buster) 저장본을 버린다
 * - 로그아웃·로그인 화면에서 모두 지운다
 */

const DB_NAME = "daily-cache";
const STORE = "react-query";
/** 캐시가 바뀔 때마다 쓰지 않고 1초에 한 번만 */
const THROTTLE_MS = 1000;

export const PERSIST_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
export const PERSIST_BUSTER = process.env.NEXT_PUBLIC_CACHE_BUSTER ?? "dev";

/** 저장하지 않는 쿼리: 검색 결과처럼 그때그때 묻는 것 */
const SKIP = new Set(["semantic"]);
export function shouldPersistQuery(q: Query) {
  return q.state.status === "success" && !q.queryKey.some((k) => typeof k === "string" && SKIP.has(k));
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function currentUserKey(): Promise<string | null> {
  try {
    const { data } = await createClient().auth.getSession();
    const id = data.session?.user.id;
    return id ? `client:${id}` : null;
  } catch {
    return null;
  }
}

const available = () => typeof window !== "undefined" && "indexedDB" in window;

export function createIdbPersister(): Persister {
  let pending: PersistedClient | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  async function write() {
    timer = null;
    const client = pending;
    pending = null;
    if (!client) return;
    const key = await currentUserKey();
    if (!key) return;
    try {
      await run("readwrite", (s) => s.put(client, key));
    } catch {
      // 저장 공간 부족·사생활 보호 모드: 캐시 없이 동작
    }
  }

  return {
    persistClient(client) {
      if (!available()) return;
      pending = client;
      if (!timer) timer = setTimeout(() => void write(), THROTTLE_MS);
    },
    async restoreClient() {
      if (!available()) return undefined;
      const key = await currentUserKey();
      if (!key) return undefined;
      try {
        return (await run<PersistedClient>("readonly", (s) => s.get(key))) ?? undefined;
      } catch {
        return undefined;
      }
    },
    async removeClient() {
      if (!available()) return;
      const key = await currentUserKey();
      if (!key) return;
      try {
        await run("readwrite", (s) => s.delete(key));
      } catch {}
    },
  };
}

/** 이 기기에 저장된 모든 계정의 캐시를 지운다 (로그아웃, 로그인 화면) */
export async function clearPersistedCache() {
  if (!available()) return;
  try {
    await run("readwrite", (s) => s.clear());
  } catch {}
}

"use client";

import * as React from "react";

/**
 * 기기별 편의 설정 (localStorage).
 * 같은 키를 쓰는 화면끼리 바로 함께 바뀌고, 다른 창에서 바꿔도 따라온다.
 * 정적 HTML 단계에서는 기본값으로 그리고, 화면이 뜬 뒤 저장값으로 바뀐다.
 */

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (!e.key || e.key.startsWith("daily:")) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function readPref(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writePref(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
  listeners.forEach((l) => l());
}

/** 저장된 문자열 그대로 (없으면 null) */
export function usePrefRaw(key: string): string | null {
  return React.useSyncExternalStore(
    subscribe,
    () => readPref(key),
    () => null,
  );
}

/** 정해진 값 중 하나를 고르는 설정 */
export function useLocalPref<T extends string>(key: string, fallback: T, allowed: readonly T[]) {
  const raw = usePrefRaw(key);
  const value = raw !== null && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;
  const set = React.useCallback((v: T) => writePref(key, v), [key]);
  return [value, set] as const;
}

/** 켬/끔 설정 */
export function useLocalFlag(key: string, fallback: boolean) {
  const [v, set] = useLocalPref(key, fallback ? "on" : "off", ["on", "off"] as const);
  const on = v === "on";
  const toggle = React.useCallback(() => set(on ? "off" : "on"), [on, set]);
  return [on, toggle] as const;
}

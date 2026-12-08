"use client";

import * as React from "react";
import type { TalkGender } from "@/lib/types";

/**
 * 회화 연습의 소리 재생. 화면 전체가 오디오 하나를 나눠 쓴다 (한 번에 한 문장만 소리 난다).
 * - 문장별로 받은 소리를 이 탭이 기억해 다시 듣기·천천히 듣기는 바로 재생된다
 * - iOS 사파리는 탭 없이 소리를 못 내므로, "대화 시작" 같은 탭 안에서 unlockAudio() 를 한 번 부른다
 * - 합성 음성을 못 받으면 브라우저 음성(zh-CN)으로 대신 읽는다
 */

export interface PlayState {
  /** 지금 소리 나는 것 */
  playing: string | null;
  /** 소리를 받아 오는 중인 것 */
  loading: string | null;
}

let state: PlayState = { playing: null, loading: null };
const SERVER: PlayState = { playing: null, loading: null };
const listeners = new Set<() => void>();

function set(next: Partial<PlayState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function usePlayState() {
  return React.useSyncExternalStore(subscribe, () => state, () => SERVER);
}

let el: HTMLAudioElement | null = null;
function audio() {
  if (!el) {
    el = new Audio();
    el.preload = "auto";
  }
  return el;
}

/** 아주 짧은 무음 (소리 권한 풀기용) */
function silentWav() {
  const n = 160;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true);
  v.setUint32(28, 16000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
}

let unlocked = false;

/** 사용자 탭 안에서 부른다. 이후로는 탭 없이도(답이 도착했을 때) 소리를 낼 수 있다 */
export function unlockAudio() {
  if (unlocked || typeof window === "undefined") return;
  const a = audio();
  a.src = silentWav();
  a.play()
    .then(() => {
      unlocked = true;
    })
    .catch(() => {});
}

const cache = new Map<string, Promise<string>>();

function load(text: string, gender: TalkGender) {
  const k = `${gender}|${text}`;
  let p = cache.get(k);
  if (!p) {
    p = fetch("/api/talk/speech", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, gender }),
    }).then(async (r) => {
      if (!r.ok) throw new Error(`speech ${r.status}`);
      return URL.createObjectURL(await r.blob());
    });
    p.catch(() => cache.delete(k));
    cache.set(k, p);
  }
  return p;
}

/** 곧 들을 문장을 미리 받아 둔다 */
export function preloadSpeech(text: string, gender: TalkGender) {
  load(text, gender).catch(() => {});
}

let token = 0;

function fallbackSpeak(text: string, rate: number, onEnd: () => void) {
  if (typeof speechSynthesis === "undefined") return false;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "zh-CN";
  u.rate = rate;
  const voice = speechSynthesis.getVoices().find((v) => v.lang.replace("_", "-").startsWith("zh-CN"));
  if (voice) u.voice = voice;
  u.onend = onEnd;
  u.onerror = onEnd;
  speechSynthesis.speak(u);
  return true;
}

export function stopSpeech() {
  token++;
  el?.pause();
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  set({ playing: null, loading: null });
}

/**
 * 재생. 같은 key 가 소리 나는 중이면 멈춘다.
 * 소리를 못 냈으면(브라우저가 막음 등) false.
 */
export async function playSpeech(opts: { key: string; text: string; gender: TalkGender; slow?: boolean }) {
  const { key, text, gender, slow } = opts;
  if (state.playing === key || state.loading === key) {
    stopSpeech();
    return true;
  }
  stopSpeech();
  const my = ++token;
  const rate = slow ? 0.75 : 1;
  const done = () => {
    if (my === token) set({ playing: null });
  };
  set({ loading: key });
  try {
    const url = await load(text, gender);
    if (my !== token) return true;
    const a = audio();
    a.src = url;
    a.defaultPlaybackRate = rate;
    a.playbackRate = rate;
    a.preservesPitch = true;
    a.onended = done;
    a.onerror = done;
    set({ loading: null, playing: key });
    await a.play();
    return true;
  } catch (e) {
    if (my !== token) return true;
    set({ loading: null, playing: null });
    // 탭 없이 재생을 막은 것이면 대체 음성도 막히므로 포기한다
    if (e instanceof DOMException && e.name === "NotAllowedError") return false;
    if (fallbackSpeak(text, rate, done)) {
      set({ playing: key });
      return true;
    }
    return false;
  }
}

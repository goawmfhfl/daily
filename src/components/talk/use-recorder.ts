"use client";

import * as React from "react";

/**
 * 마이크 녹음. 누르면 시작, 다시 누르면 멈춤 → onDone(녹음).
 * 길이 한도에 닿으면 저절로 멈춘다. 소리 크기는 meterRef 요소의 --level(0~1)로 그린다 (다시 그리기 없이).
 * 브라우저마다 녹음 형식이 다르다: Chrome·Firefox webm, Safari mp4.
 */

export type RecorderState = "idle" | "starting" | "recording";

export class RecorderError extends Error {}

const TYPES = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"];

function pickType() {
  if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) return undefined;
  return TYPES.find((t) => MediaRecorder.isTypeSupported(t));
}

function message(e: unknown) {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "마이크를 쓸 수 없어요. 브라우저 주소창의 권한 설정에서 마이크를 허용해 주세요.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "마이크를 찾지 못했어요.";
  if (name === "NotReadableError") return "다른 앱이 마이크를 쓰고 있어요.";
  return e instanceof Error ? e.message : "녹음을 시작하지 못했어요.";
}

export function recorderSupported() {
  return typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
}

export function useRecorder({
  maxSec,
  onDone,
  onError,
}: {
  maxSec: number;
  onDone: (audio: Blob, seconds: number) => void;
  onError: (message: string) => void;
}) {
  const [state, setState] = React.useState<RecorderState>("idle");
  const [seconds, setSeconds] = React.useState(0);
  const meterRef = React.useRef<HTMLSpanElement | null>(null);

  const r = React.useRef<{
    rec: MediaRecorder | null;
    stream: MediaStream | null;
    chunks: Blob[];
    ctx: AudioContext | null;
    raf: number;
    timer: number;
    started: number;
    discard: boolean;
  }>({ rec: null, stream: null, chunks: [], ctx: null, raf: 0, timer: 0, started: 0, discard: false });

  const cbs = React.useRef({ onDone, onError });
  React.useEffect(() => {
    cbs.current = { onDone, onError };
  });

  const release = React.useCallback(() => {
    const c = r.current;
    cancelAnimationFrame(c.raf);
    clearInterval(c.timer);
    c.stream?.getTracks().forEach((t) => t.stop());
    c.ctx?.close().catch(() => {});
    c.stream = null;
    c.ctx = null;
    c.rec = null;
    meterRef.current?.style.setProperty("--level", "0");
  }, []);

  const stop = React.useCallback(() => {
    const rec = r.current.rec;
    if (rec && rec.state !== "inactive") rec.stop();
  }, []);

  const cancel = React.useCallback(() => {
    r.current.discard = true;
    stop();
  }, [stop]);

  const start = React.useCallback(async () => {
    if (r.current.rec) return;
    if (!recorderSupported()) {
      cbs.current.onError("이 브라우저에서는 녹음할 수 없어요. 글로 써서 말해 주세요.");
      return;
    }
    setState("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      const type = pickType();
      const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const c = r.current;
      c.stream = stream;
      c.rec = rec;
      c.chunks = [];
      c.discard = false;
      rec.ondataavailable = (e) => {
        if (e.data.size) c.chunks.push(e.data);
      };
      rec.onstop = () => {
        const secs = (performance.now() - c.started) / 1000;
        const blob = new Blob(c.chunks, { type: rec.mimeType || type || "audio/webm" });
        const discard = c.discard;
        release();
        setState("idle");
        setSeconds(0);
        if (discard) return;
        if (secs < 0.6 || blob.size < 800) {
          cbs.current.onError("너무 짧았어요. 조금 더 길게 말해 주세요.");
          return;
        }
        cbs.current.onDone(blob, secs);
      };
      rec.start(250);
      c.started = performance.now();
      setSeconds(0);
      c.timer = window.setInterval(() => {
        const s = (performance.now() - c.started) / 1000;
        setSeconds(Math.floor(s));
        if (s >= maxSec) stop();
      }, 250);

      // 소리 크기
      try {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new Ctx();
        c.ctx = ctx;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        ctx.createMediaStreamSource(stream).connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        const tick = () => {
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (const v of data) sum += ((v - 128) / 128) ** 2;
          const level = Math.min(1, Math.sqrt(sum / data.length) * 4);
          meterRef.current?.style.setProperty("--level", level.toFixed(3));
          c.raf = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        /* 크기 표시만 포기 */
      }
      setState("recording");
    } catch (e) {
      release();
      setState("idle");
      cbs.current.onError(message(e));
    }
  }, [maxSec, release, stop]);

  React.useEffect(
    () => () => {
      r.current.discard = true;
      const rec = r.current.rec;
      if (rec && rec.state !== "inactive") rec.stop();
      release();
    },
    [release],
  );

  return { state, seconds, start, stop, cancel, meterRef };
}

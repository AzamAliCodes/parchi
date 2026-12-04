"use client";

import { useEffect, useRef, useState } from "react";

import { MAX_AUDIO_SECONDS, normaliseMime } from "@/lib/intake/media";

type RecorderState = "idle" | "recording" | "done" | "unavailable";

/** Microphone recording, stopped automatically at the two-minute limit. */
export function useRecorder(onRecording: (file: File) => void) {
  const [state, setState] = useState<RecorderState>("idle");
  const [seconds, setSeconds] = useState(0);
  const active = useRef<MediaRecorder | null>(null);

  const stop = () => {
    if (active.current?.state === "recording") active.current.stop();
  };

  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 32_000 });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => chunks.push(event.data);
      recorder.onstop = () => {
        for (const track of stream.getTracks()) track.stop();
        active.current = null;
        setState("done");
        const type = normaliseMime(recorder.mimeType);
        const extension = type === "audio/mp4" ? "m4a" : "webm";
        const name = `voice-note-${Date.now()}.${extension}`;
        onRecording(new File(chunks, name, { type }));
      };
      active.current = recorder;
      setSeconds(0);
      setState("recording");
      recorder.start();
    } catch {
      setState("unavailable");
    }
  };

  useEffect(() => {
    if (state !== "recording") return;
    const timer = setInterval(() => {
      setSeconds((value) => value + 1);
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [state]);

  useEffect(() => {
    if (seconds >= MAX_AUDIO_SECONDS) stop();
  }, [seconds]);

  return { state, seconds, stop, start: () => void start() };
}

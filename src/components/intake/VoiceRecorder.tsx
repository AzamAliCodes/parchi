"use client";

import { Mic, Square } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { useRecorder } from "@/lib/client/useRecorder";

interface Props {
  readonly disabled: boolean;
  readonly onRecording: (file: File) => void;
  readonly onTyped: (history: string) => void;
}

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export function VoiceRecorder({ disabled, onRecording, onTyped }: Props) {
  const recorder = useRecorder(onRecording);
  const [typed, setTyped] = useState("");
  const recording = recorder.state === "recording";

  return (
    <section aria-labelledby="history-title" className="no-print flex flex-col gap-3">
      <h2 id="history-title" className="text-title">
        Describe the history
      </h2>
      <div className="flex flex-wrap items-center gap-3">
        {recording ? (
          <Button onClick={recorder.stop}>
            <Square aria-hidden="true" size={16} /> Stop recording
          </Button>
        ) : (
          <Button disabled={disabled} onClick={recorder.start}>
            <Mic aria-hidden="true" size={16} />
            {recorder.state === "done" ? "Record again" : "Record a voice note"}
          </Button>
        )}
        {recording ? (
          <span role="timer" className="text-label font-mono">
            {clock(recorder.seconds)} of 2:00
          </span>
        ) : null}
      </div>
      {recorder.state === "unavailable" ? (
        <p role="alert" className="text-label">
          Microphone unavailable. Type the history below instead.
        </p>
      ) : null}
      <label className="flex flex-col gap-1">
        <span className="text-label">Or type the history</span>
        <textarea
          rows={3}
          maxLength={2000}
          value={typed}
          disabled={disabled}
          onChange={(event) => {
            setTyped(event.target.value);
          }}
          className="border-rule bg-sunken rounded-xl border p-3"
        />
      </label>
      <Button
        className="self-start"
        disabled={disabled || typed.trim() === ""}
        onClick={() => {
          onTyped(typed.trim());
          setTyped("");
        }}
      >
        Add typed history
      </Button>
    </section>
  );
}

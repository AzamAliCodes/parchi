"use client";

import { Camera, Upload } from "lucide-react";
import { type DragEvent, useRef, useState } from "react";

import { Button } from "@/components/ui/Button";

interface Props {
  readonly disabled: boolean;
  readonly compact: boolean;
  readonly messages: readonly string[];
  readonly onFiles: (files: File[]) => void;
}

const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf,audio/*,.heic,.heif";

export function FileDropZone({ disabled, compact, messages, onFiles }: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const take = (list: FileList | null) => {
    if (!disabled && list && list.length > 0) onFiles([...list]);
  };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    take(event.dataTransfer.files);
  };

  const input = (ref: typeof picker, label: string, extra: object) => (
    <input
      ref={ref}
      type="file"
      className="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      aria-label={label}
      disabled={disabled}
      onChange={(event) => {
        take(event.target.files);
        event.target.value = "";
      }}
      {...extra}
    />
  );

  return (
    <div className="no-print flex flex-col gap-2">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => {
          setOver(false);
        }}
        onDrop={drop}
        className={`flex flex-col items-center gap-3 rounded-2xl border border-dashed text-center ${compact ? "p-3" : "p-8"} ${over ? "border-accent bg-accent-bg" : "border-ink-faint bg-sunken clay-well"} ${disabled ? "opacity-60" : ""}`}
      >
        {compact ? null : (
          <p className="text-ink-muted">
            Drop prescriptions, reports or recordings here. JPG, PNG, WebP, PDF or audio,
            up to 10 files.
          </p>
        )}
        <div className="flex flex-wrap justify-center gap-2">
          <Button disabled={disabled} onClick={() => picker.current?.click()}>
            <Upload aria-hidden="true" size={16} /> Add files
          </Button>
          <Button
            className="md:hidden"
            disabled={disabled}
            onClick={() => camera.current?.click()}
          >
            <Camera aria-hidden="true" size={16} /> Take a photo
          </Button>
        </div>
        {input(picker, "Add files", { accept: ACCEPT, multiple: true })}
        {input(camera, "Take a photo", { accept: "image/*", capture: "environment" })}
      </div>
      <ul aria-live="polite" className="text-label text-contradicted flex flex-col gap-1">
        {messages.map((message) => (
          <li key={message}>{message}</li>
        ))}
      </ul>
    </div>
  );
}

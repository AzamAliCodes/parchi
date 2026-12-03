"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

import { DocumentChip } from "@/components/intake/DocumentChip";
import { FileDropZone } from "@/components/intake/FileDropZone";
import { ProgressRail } from "@/components/intake/ProgressRail";
import { VoiceRecorder } from "@/components/intake/VoiceRecorder";
import { Button } from "@/components/ui/Button";
import { ClayIcon } from "@/components/ui/ClayIcon";
import { ErrorState } from "@/components/ui/ErrorState";
import type { SessionDocument } from "@/lib/client/session";
import { useSession } from "@/lib/client/useSession";

import { HeroArt } from "./HeroArt";
import { Steps } from "./Steps";

// The record tree is fetched only once there is a record to show.
const RecordView = dynamic(() => import("./RecordView").then((m) => m.RecordView));

/** Ticks once a second while any document is waiting out a rate limit. */
function useNow(documents: readonly SessionDocument[]): number {
  const [now, setNow] = useState(() => Date.now());
  const until = Math.max(0, ...documents.map((d) => d.retryAt ?? 0));
  useEffect(() => {
    if (until <= Date.now()) return;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= until) clearInterval(timer);
    }, 1000);
    setNow(Date.now());
    return () => {
      clearInterval(timer);
    };
  }, [until]);
  return now;
}

export function ParchiApp() {
  const session = useSession();
  const { state } = session;
  const now = useNow(state.documents);
  const waitFor = (d: SessionDocument) =>
    d.retryAt ? Math.max(0, Math.ceil((d.retryAt - now) / 1000)) : 0;
  const limited = state.documents.some((d) => waitFor(d) > 0);
  const empty = state.documents.length === 0;
  const readable = state.documents.some((d) => d.source.status.phase !== "unreadable");
  const adding = state.preparing > 0;
  const build = () => void session.build();

  if (state.needsKey) {
    return (
      <main className="p-4">
        <ErrorState code="API_KEY_MISSING" />
      </main>
    );
  }

  return (
    <main className="flex flex-col gap-6 px-2 py-4 sm:px-4 sm:py-8">
      <div className="no-print column sheet flex flex-col gap-4">
        {empty ? <HeroArt /> : null}
        {state.result ? (
          <p className="text-title flex items-center gap-2">
            <ClayIcon kind="slip" /> Parchi
          </p>
        ) : (
          <>
            <h1 className="text-display flex items-center gap-2">
              <ClayIcon kind="slip" size={40} /> Parchi
            </h1>
            <p>
              Add prescriptions, reports and a voice note. Get one record, cross-checked,
              with every fact traced to its source.
            </p>
          </>
        )}
        <FileDropZone
          compact={!empty}
          disabled={state.building}
          messages={state.notices}
          onFiles={(files) => void session.addFiles(files)}
        />
        {empty ? null : (
          <ul aria-label="Documents" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {state.documents.map((d) => (
              <DocumentChip
                key={d.source.id}
                document={d.source}
                retryInSeconds={waitFor(d)}
                busy={state.building || adding}
                onRemove={() => {
                  session.remove(d.source.id);
                }}
                onRetry={build}
              />
            ))}
          </ul>
        )}
        {empty ? <Steps /> : null}
        {state.result ? null : (
          <VoiceRecorder
            disabled={state.building}
            onRecording={(file) => void session.addFiles([file])}
            onTyped={(history) => void session.addTypedHistory(history)}
          />
        )}
        {empty || state.result ? null : (
          <Button
            variant="primary"
            disabled={state.building || adding || limited || !readable}
            onClick={build}
          >
            Build record
          </Button>
        )}
        <ProgressRail
          documents={state.documents.map((d) => d.source)}
          building={state.building}
        />
        {state.buildError ? <ErrorState code={state.buildError} onRetry={build} /> : null}
      </div>
      {state.result ? (
        <RecordView
          result={state.result}
          documents={state.documents}
          busy={state.building || adding || limited}
          onRetry={build}
        />
      ) : null}
    </main>
  );
}

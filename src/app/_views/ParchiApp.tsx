"use client";

import dynamic from "next/dynamic";
import { useCallback, useMemo } from "react";

import { DocumentChip } from "@/components/intake/DocumentChip";
import { FileDropZone } from "@/components/intake/FileDropZone";
import { ProgressRail } from "@/components/intake/ProgressRail";
import { VoiceRecorder } from "@/components/intake/VoiceRecorder";
import { Button } from "@/components/ui/Button";
import { ClayIcon } from "@/components/ui/ClayIcon";
import { ErrorState } from "@/components/ui/ErrorState";
import type { SessionDocument } from "@/lib/client/session";
import { useNow } from "@/lib/client/useNow";
import { useSession } from "@/lib/client/useSession";

import { HeroArt } from "./HeroArt";
import { Steps } from "./Steps";

// The record tree is fetched only once there is a record to show.
const RecordView = dynamic(() => import("./RecordView").then((m) => m.RecordView));

const secondsLeft = (d: SessionDocument, now: number) =>
  d.retryAt ? Math.max(0, Math.ceil((d.retryAt - now) / 1000)) : 0;

/** The single screen: intake, reading progress and, once built, the record. */
export function ParchiApp() {
  const { state, addFiles, addTypedHistory, remove, build } = useSession();
  const now = useNow(state.documents);
  const limited = state.documents.some((d) => secondsLeft(d, now) > 0);
  const empty = state.documents.length === 0;
  const readable = state.documents.some((d) => d.source.status.phase !== "unreadable");
  const adding = state.preparing > 0;
  const sources = useMemo(() => state.documents.map((d) => d.source), [state.documents]);
  const startBuild = useCallback(() => void build(), [build]);
  const onFiles = useCallback((files: File[]) => void addFiles(files), [addFiles]);
  const onRecording = useCallback((file: File) => void addFiles([file]), [addFiles]);
  const onTyped = useCallback(
    (history: string) => void addTypedHistory(history),
    [addTypedHistory],
  );

  if (state.needsKey) {
    return (
      <main id="main" className="p-4">
        <ErrorState code="API_KEY_MISSING" />
      </main>
    );
  }

  return (
    <main id="main" className="flex flex-col gap-6 px-2 py-4 sm:px-4 sm:py-8">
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
          onFiles={onFiles}
        />
        {empty ? null : (
          <ul aria-label="Documents" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {state.documents.map((d) => (
              <DocumentChip
                key={d.source.id}
                document={d.source}
                retryInSeconds={secondsLeft(d, now)}
                busy={state.building || adding}
                onRemove={remove}
                onRetry={startBuild}
              />
            ))}
          </ul>
        )}
        {empty ? <Steps /> : null}
        {state.result ? null : (
          <VoiceRecorder
            disabled={state.building}
            onRecording={onRecording}
            onTyped={onTyped}
          />
        )}
        {empty || state.result ? null : (
          <Button
            variant="primary"
            disabled={state.building || adding || limited || !readable}
            onClick={startBuild}
          >
            Build record
          </Button>
        )}
        <ProgressRail documents={sources} building={state.building} />
        {state.buildError ? (
          <ErrorState code={state.buildError} onRetry={startBuild} />
        ) : null}
      </div>
      {state.result ? (
        <RecordView
          result={state.result}
          documents={state.documents}
          busy={state.building || adding || limited}
          onRetry={startBuild}
        />
      ) : null}
    </main>
  );
}

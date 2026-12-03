"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";

import type { PreparedFile } from "@/lib/intake/prepare";
import { prepareFile } from "@/lib/intake/prepare";

import { browserTools, loadSampleFiles, renderTypedHistory } from "./browserTools";
import { initialState, reducer } from "./session";

export function useSession() {
  const [state, dispatch] = useReducer(reducer, initialState);
  const latest = useRef(state);
  latest.current = state;
  // Files being prepared are counted too, so two quick drops cannot both pass the checks.
  const accepted = useRef<PreparedFile[]>([]);
  const queue = useRef(Promise.resolve());

  const addFiles = useCallback((files: readonly File[]) => {
    dispatch({ type: "clearNotices" });
    dispatch({ type: "preparing", by: files.length });
    const addOne = async (file: File) => {
      const existing = {
        count: accepted.current.length,
        hashes: new Set(accepted.current.map((f) => f.hash)),
      };
      const result = await prepareFile(file, existing, browserTools);
      if (!result.ok) {
        dispatch({ type: "noticed", message: result.message });
        return;
      }
      accepted.current = [...accepted.current, result.file];
      const previewUrl = URL.createObjectURL(result.file.blob);
      dispatch({ type: "added", file: result.file, previewUrl });
    };
    queue.current = queue.current.then(async () => {
      for (const file of files) {
        // One unexpected failure must not stall every later file.
        try {
          await addOne(file);
        } catch {
          const message = `${file.name}: That file could not be added.`;
          dispatch({ type: "noticed", message });
        } finally {
          dispatch({ type: "preparing", by: -1 });
        }
      }
    });
    return queue.current;
  }, []);

  const remove = useCallback((id: string) => {
    accepted.current = accepted.current.filter((f) => f.id !== id);
    const gone = latest.current.documents.find((d) => d.source.id === id);
    if (gone) URL.revokeObjectURL(gone.source.previewUrl);
    dispatch({ type: "removed", id });
  }, []);

  // Loaded on demand: response validation is not needed until a record is built.
  const build = useCallback(async () => {
    try {
      const { buildRecord } = await import("./build");
      await buildRecord(latest.current.documents, dispatch);
    } catch {
      dispatch({ type: "buildFailed", code: "INTERNAL" });
    }
  }, []);

  const addSamples = useCallback(async () => {
    dispatch({ type: "preparing", by: 1 });
    try {
      const files = await loadSampleFiles();
      dispatch({ type: "sample" });
      void addFiles(files);
    } catch {
      dispatch({ type: "noticed", message: "Sample documents could not be loaded." });
    } finally {
      dispatch({ type: "preparing", by: -1 });
    }
  }, [addFiles]);

  const addTypedHistory = useCallback(
    async (history: string) => addFiles([await renderTypedHistory(history)]),
    [addFiles],
  );

  const hasDocuments = state.documents.length > 0;
  useEffect(() => {
    if (!hasDocuments) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
    };
  }, [hasDocuments]);

  return { state, addFiles, addSamples, addTypedHistory, remove, build };
}

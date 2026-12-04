// @vitest-environment jsdom
// Less travelled paths through the hooks and record components.
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FileDropZone } from "@/components/intake/FileDropZone";
import { FactRow } from "@/components/record/FactRow";
import { RecordHeader } from "@/components/record/RecordHeader";
import { SavingsPanel } from "@/components/record/SavingsPanel";
import type { ReconcileMeta } from "@/domain/api";
import { type SessionDocument, initialState, reducer } from "@/lib/client/session";
import { useNow } from "@/lib/client/useNow";
import { useRecorder } from "@/lib/client/useRecorder";
import { indexDocuments } from "@/lib/present/documents";
import { fileSize, instructionText, phaseLabel } from "@/lib/present/labels";

import {
  allFixtures,
  docId,
  extraction,
  medication,
  run,
  sourceDocument,
} from "../fixtures/builders";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const meta: ReconcileMeta = {
  datasetVersion: "test",
  sourceAsOf: "2026-01-01",
  priceListLoaded: true,
  listedAtOtherStrengths: [],
  reconcileMs: 1,
};

function waiting(n: number, retryAt?: number): SessionDocument {
  return {
    source: sourceDocument(n),
    file: {
      id: docId(n),
      kind: "image",
      filename: `f${n}.jpg`,
      mimeType: "image/jpeg",
      blob: new Blob(["x"]),
      hash: `h${n}`,
    },
    truncatedPages: 0,
    ...(retryAt === undefined ? {} : { retryAt }),
  };
}

describe("current time while rate limited", () => {
  it("ticks only until the last retry time, then stops", () => {
    vi.useFakeTimers({ now: 0 });
    const { result } = renderHook(() => useNow([waiting(1, 2_500), waiting(2)]));
    expect(result.current).toBe(0);
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(result.current).toBe(1_000);
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(result.current).toBe(3_000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("sets no timer when nothing waits", () => {
    vi.useFakeTimers({ now: 10_000 });
    renderHook(() => useNow([waiting(1), waiting(2, 5_000)]));
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("recorder", () => {
  it("ignores stop when idle and names mp4 audio m4a", async () => {
    class Recorder {
      state = "inactive";
      mimeType = "audio/mp4";
      onstop: () => void = () => undefined;
      ondataavailable: (event: { data: Blob }) => void = () => undefined;
      start() {
        this.state = "recording";
      }
      stop() {
        this.state = "inactive";
        this.ondataavailable({ data: new Blob(["x"]) });
        this.onstop();
      }
    }
    vi.stubGlobal("MediaRecorder", Recorder);
    Object.assign(navigator, {
      mediaDevices: {
        getUserMedia: () => Promise.resolve({ getTracks: () => [{ stop: vi.fn() }] }),
      },
    });
    const onRecording = vi.fn<(file: File) => void>();
    const { result } = renderHook(() => useRecorder(onRecording));
    act(() => {
      result.current.stop();
    });
    expect(result.current.state).toBe("idle");
    await act(async () => {
      result.current.start();
      await Promise.resolve();
    });
    act(() => {
      result.current.stop();
    });
    expect(onRecording.mock.calls[0]?.[0].name).toMatch(/\.m4a$/);
  });
});

describe("record details", () => {
  const record = run(allFixtures);
  const index = indexDocuments(record.documents);

  it("shows a frequency difference closed, and a row with no differences", () => {
    const citation = { documentId: docId(1), snippet: "1-0-1" };
    const view = render(
      <table>
        <tbody>
          <FactRow
            as="row"
            subject="Metformin"
            state="corroborated"
            citations={[citation]}
            index={index}
            disagreements={[
              {
                attribute: "frequency",
                values: [
                  { value: "1-0-1", citation },
                  { value: "1-1-1", citation: { ...citation, documentId: docId(2) } },
                ],
              },
            ]}
          />
          <FactRow
            as="row"
            subject="Amlodipine"
            state="single_source"
            citations={[citation]}
            index={index}
          />
        </tbody>
      </table>,
    );
    const details = view.container.querySelector("details");
    expect(details?.open).toBe(false);
    expect(screen.getByText("Frequency differs")).toBeTruthy();
    expect(view.container.querySelectorAll("tr.differences")).toHaveLength(1);
  });

  it("names a citation whose document is missing", () => {
    render(
      <ul>
        <FactRow
          as="item"
          subject="Asthma"
          state="single_source"
          citations={[{ documentId: docId(9), snippet: "asthma" }]}
          index={indexDocuments([])}
        />
      </ul>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Asthma" }));
    expect(screen.getByRole("dialog").textContent).toContain("Unknown document");
  });

  it("counts a single document, and omits the unpriced note when all are priced", () => {
    const one = run([extraction(1, { medications: [medication(1)] })]);
    const view = render(<RecordHeader record={one} truncated={[]} />);
    expect(view.container.textContent).toMatch(/from 1 document(?!s)/);
    const priced = run([extraction(1, { medications: [medication(1)] })]);
    const savings = render(<SavingsPanel record={priced} meta={meta} />);
    expect(savings.container.textContent).not.toContain("not priced");
  });
});

describe("file picking", () => {
  it("ignores an empty selection", () => {
    const onFiles = vi.fn();
    render(
      <FileDropZone compact={false} disabled={false} messages={[]} onFiles={onFiles} />,
    );
    fireEvent.change(screen.getByLabelText("Add files"), { target: { files: [] } });
    expect(onFiles).not.toHaveBeenCalled();
  });
});

describe("session and labels", () => {
  it("updates only the document a status names", () => {
    let state = reducer(initialState, {
      type: "added",
      file: waiting(1).file,
      previewUrl: "blob:1",
    });
    state = reducer(state, {
      type: "added",
      file: waiting(2).file,
      previewUrl: "blob:2",
    });
    state = reducer(state, {
      type: "status",
      id: docId(2),
      status: { phase: "extracted", extraction: extraction(2) },
    });
    expect(state.documents.map((d) => phaseLabel(d.source.status))).toEqual([
      "Queued",
      "Read",
    ]);
  });

  it("formats sizes and leaves blank instructions out", () => {
    expect(fileSize(10)).toBe("1 KB");
    expect(fileSize(3 * 1024 * 1024)).toBe("3.0 MB");
    const [plain] = run([extraction(1, { medications: [medication(1)] })]).medications;
    if (!plain) throw new Error("fixture");
    expect(instructionText(plain)).toBe("");
  });
});

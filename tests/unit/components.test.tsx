// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DocumentChip } from "@/components/intake/DocumentChip";
import { FileDropZone } from "@/components/intake/FileDropZone";
import { ProgressRail } from "@/components/intake/ProgressRail";
import { VoiceRecorder } from "@/components/intake/VoiceRecorder";
import { ExportBar } from "@/components/record/ExportBar";
import { FactRow } from "@/components/record/FactRow";
import { OpenQuestions } from "@/components/record/OpenQuestions";
import { RecordHeader } from "@/components/record/RecordHeader";
import { SavingsPanel } from "@/components/record/SavingsPanel";
import { ErrorState } from "@/components/ui/ErrorState";
import type { ReconcileMeta } from "@/domain/api";
import { DISCLAIMER, SAVINGS_CAVEAT } from "@/domain/safetyCopy";
import type { SourceDocument } from "@/domain/types";
import { recordJson } from "@/lib/client/exporting";
import { initialState, reducer } from "@/lib/client/session";
import { indexDocuments } from "@/lib/present/documents";
import { instructionText, phaseLabel, priceStatus } from "@/lib/present/labels";
import { patientLines } from "@/lib/present/patient";

import { allFixtures, run, sourceDocument, table } from "../fixtures/builders";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const record = run(allFixtures);
const [contradicted, matched] = record.medications;
const meta: ReconcileMeta = {
  datasetVersion: "test",
  sourceAsOf: "2026-01-01",
  priceListLoaded: true,
  listedAtOtherStrengths: [],
  reconcileMs: 1,
};
const withStatus = (
  status: SourceDocument["status"],
  kind: SourceDocument["kind"] = "image",
) => ({
  ...sourceDocument(1),
  kind,
  previewUrl: "blob:x",
  status,
});

function row(medication: NonNullable<typeof matched>) {
  return render(
    <table>
      <tbody>
        <FactRow
          as="row"
          subject={medication.displayName}
          detail={instructionText(medication)}
          price={priceStatus(medication, meta)}
          state={medication.verification}
          citations={medication.citations}
          index={indexDocuments(
            record.documents.map((d) => ({ ...d, previewUrl: "blob:x" })),
          )}
          disagreements={medication.disagreements}
        />
      </tbody>
    </table>,
  );
}

describe("medicine rows", () => {
  it("expands a contradiction with both values and announces it", () => {
    if (!contradicted) throw new Error("fixture");
    const view = row(contradicted);
    expect(view.container.querySelector("details")?.open).toBe(true);
    expect(view.container.textContent).toContain("5 mg");
    expect(view.container.textContent).toContain("10 mg");
    expect(screen.getByText("Amlodipine, sources disagree")).toBeTruthy();
  });

  it("shows the source count, price and evidence", () => {
    if (!matched) throw new Error("fixture");
    row(matched);
    expect(screen.getByText("2 sources")).toBeTruthy();
    expect(screen.getByText("Government list: ₹12.50 per 10's")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: matched.displayName }));
    expect(screen.getByRole("dialog").textContent).toContain("Tab Glycomet 500");
    const [image] = screen.getAllByAltText(/original document/);
    if (!image) throw new Error("no preview");
    expect(screen.getAllByRole("status").length).toBeGreaterThan(0);
    fireEvent.load(image);
    fireEvent.error(image);
    expect(screen.getByText("Source preview unavailable.")).toBeTruthy();
  });

  it.each(["audio", "pdf"] as const)("handles a %s source in the drawer", (kind) => {
    render(
      <ul>
        <FactRow
          as="item"
          subject="Asthma"
          state="single_source"
          citations={[
            { documentId: sourceDocument(1).id, snippet: "asthma", locator: "0:09" },
          ]}
          index={indexDocuments([withStatus({ phase: "queued" }, kind)])}
        />
      </ul>,
    );
    expect(screen.getByText("Asthma, from 1 source")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Asthma" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("at 0:09");
    expect(dialog.querySelector("audio") !== null).toBe(kind === "audio");
  });
});

describe("price wording", () => {
  it("never shows a price without a match", () => {
    if (!matched || !contradicted) throw new Error("fixture");
    const unmatched = (reason: "not_in_list" | "ambiguous" | "composition_unknown") =>
      priceStatus({ ...matched, priceMatch: { kind: "no_match", reason } }, meta);
    expect(unmatched("not_in_list")).toBe("Not in the government generic list");
    expect(unmatched("ambiguous")).toContain("several");
    expect(unmatched("composition_unknown")).toContain("composition");
    expect(priceStatus(contradicted, meta)).toContain("sources disagree");
    expect(priceStatus(matched, { ...meta, priceListLoaded: false })).toBe(
      "Price list not loaded",
    );
    expect(
      priceStatus(
        { ...matched, priceMatch: { kind: "no_match", reason: "not_in_list" } },
        { ...meta, listedAtOtherStrengths: [matched.key] },
      ),
    ).toContain("other strengths");
  });
});

describe("savings", () => {
  it("labels the estimate and carries the caveat", () => {
    const view = render(<SavingsPanel record={record} meta={meta} />);
    expect(view.container.textContent).toContain("Estimated saving ₹21.50");
    expect(view.container.textContent).toContain("twice the government MRP");
    expect(screen.getByText(SAVINGS_CAVEAT)).toBeTruthy();
  });

  it("explains an empty panel", () => {
    const none = run(allFixtures, table([]));
    const view = render(<SavingsPanel record={none} meta={meta} />);
    expect(view.container.textContent).toContain("No medicines matched");
    view.rerender(
      <SavingsPanel record={none} meta={{ ...meta, priceListLoaded: false }} />,
    );
    expect(view.container.textContent).toContain("not loaded");
  });
});

describe("record furniture", () => {
  it("shows the disclaimer and truncation", () => {
    const view = render(<RecordHeader record={record} truncated={["big.pdf"]} />);
    expect(screen.getByText(DISCLAIMER)).toBeTruthy();
    expect(view.container.textContent).toContain("first 10 pages of big.pdf");
    view.rerender(
      <RecordHeader record={{ ...record, patientHints: [] }} truncated={[]} />,
    );
    expect(view.container.textContent).toContain("No patient details");
  });

  it("hides an empty question list", () => {
    const view = render(<OpenQuestions questions={[]} />);
    expect(view.container.innerHTML).toBe("");
    view.rerender(<OpenQuestions questions={["Why?"]} />);
    expect(screen.getByText("Why?")).toBeTruthy();
  });

  it("disables exports without a bundle", () => {
    render(<ExportBar record={record} fhirBundle={null} />);
    expect(screen.getByRole("button", { name: /Download FHIR/ })).toHaveProperty(
      "disabled",
      true,
    );
    expect(screen.getByRole("button", { name: /Print/ })).toHaveProperty(
      "disabled",
      false,
    );
  });

  it("copies the record without preview URLs, and prints", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.assign(navigator, { clipboard: { writeText } });
    const print = vi.fn();
    window.print = print;
    render(<ExportBar record={record} fhirBundle={{ resourceType: "Bundle" }} />);
    fireEvent.click(screen.getByRole("button", { name: /Print/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Copy JSON/ }));
      await Promise.resolve();
    });
    expect(screen.getByText("Record JSON copied.")).toBeTruthy();
    expect(recordJson(record)).not.toContain("previewUrl");
    writeText.mockImplementationOnce(() => Promise.reject(new Error("blocked")));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Copy JSON/ }));
      await Promise.resolve();
    });
    expect(screen.getByText(/blocked by the browser/)).toBeTruthy();
    expect(print).toHaveBeenCalled();
  });

  it("downloads the bundle", () => {
    URL.createObjectURL = vi.fn(() => "blob:y");
    URL.revokeObjectURL = vi.fn();
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    render(<ExportBar record={record} fhirBundle={{ resourceType: "Bundle" }} />);
    fireEvent.click(screen.getByRole("button", { name: /Download FHIR/ }));
    expect(click).toHaveBeenCalled();
  });
});

describe("intake components", () => {
  it("offers retry, remove and the rate limit countdown", () => {
    const onRetry = vi.fn();
    const onRemove = vi.fn();
    const status = { phase: "failed", error: "RATE_LIMITED" } as const;
    const view = render(
      <ul>
        <DocumentChip
          document={withStatus(status)}
          retryInSeconds={0}
          busy={false}
          onRetry={onRetry}
          onRemove={onRemove}
        />
      </ul>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
    fireEvent.click(screen.getByRole("button", { name: /Remove/ }));
    expect(onRetry).toHaveBeenCalled();
    expect(onRemove).toHaveBeenCalled();
    view.rerender(
      <ul>
        <DocumentChip
          document={withStatus(status, "pdf")}
          retryInSeconds={12}
          busy={false}
          onRetry={onRetry}
          onRemove={onRemove}
        />
      </ul>,
    );
    expect(view.container.textContent).toContain("12 seconds");
  });

  it("shows nothing medical in neutral terms, without retry", () => {
    render(
      <ul>
        <DocumentChip
          document={withStatus({ phase: "unreadable" }, "audio")}
          retryInSeconds={0}
          busy={false}
          onRetry={vi.fn()}
          onRemove={vi.fn()}
        />
      </ul>,
    );
    expect(screen.queryByRole("button", { name: /Retry/ })).toBeNull();
    expect(screen.getByText(/Nothing medical found/)).toBeTruthy();
  });

  it("takes dropped and picked files unless disabled", () => {
    const onFiles = vi.fn();
    const view = render(
      <FileDropZone
        compact={false}
        disabled={false}
        messages={["no"]}
        onFiles={onFiles}
      />,
    );
    const zone = screen.getByText(/Drop prescriptions/).parentElement;
    if (!zone) throw new Error("zone");
    const files = [new File(["a"], "a.pdf")];
    fireEvent.dragOver(zone);
    fireEvent.dragLeave(zone);
    fireEvent.drop(zone, { dataTransfer: { files } });
    fireEvent.change(screen.getByLabelText("Add files"), { target: { files } });
    fireEvent.click(screen.getByRole("button", { name: /Add files/ }));
    fireEvent.click(screen.getByRole("button", { name: /Take a photo/ }));
    expect(onFiles).toHaveBeenCalledTimes(2);
    view.rerender(<FileDropZone compact disabled messages={[]} onFiles={onFiles} />);
    expect(screen.queryByText(/Drop prescriptions/)).toBeNull();
  });

  it("offers typing when the microphone is unavailable", async () => {
    Object.assign(navigator, {
      mediaDevices: { getUserMedia: () => Promise.reject(new Error("denied")) },
    });
    const onTyped = vi.fn();
    render(<VoiceRecorder disabled={false} onRecording={vi.fn()} onTyped={onTyped} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Record a voice note/ }));
      await Promise.resolve();
    });
    expect(screen.getByRole("alert").textContent).toContain("Microphone unavailable");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: " asthma " } });
    fireEvent.click(screen.getByRole("button", { name: "Add typed history" }));
    expect(onTyped).toHaveBeenCalledWith("asthma");
  });

  it("records, stops and hands over a file", async () => {
    class Recorder {
      state = "inactive";
      mimeType = "audio/webm;codecs=opus";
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
    vi.useFakeTimers();
    const onRecording = vi.fn();
    render(
      <VoiceRecorder disabled={false} onRecording={onRecording} onTyped={vi.fn()} />,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Record a voice note/ }));
      await Promise.resolve();
    });
    for (let second = 0; second < 120; second += 1) {
      act(() => {
        vi.advanceTimersByTime(1000);
      });
    }
    expect(onRecording).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: /Record again/ })).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it("announces progress after a pause", () => {
    vi.useFakeTimers();
    const documents = [
      withStatus({ phase: "unreadable" }),
      withStatus({ phase: "extracting" }),
    ];
    const view = render(
      <ProgressRail
        documents={documents.map((d, i) => ({ ...d, id: sourceDocument(i + 1).id }))}
        building
      />,
    );
    expect(view.container.querySelector("[aria-live]")?.textContent).toBe("");
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(view.container.querySelector("[aria-live]")?.textContent).toContain(
      "Nothing medical",
    );
    view.rerender(<ProgressRail documents={documents.slice(0, 1)} building />);
    expect(view.container.textContent).toContain("Cross-checking");
    view.rerender(<ProgressRail documents={[]} building={false} />);
  });

  it("renders errors with fixed copy and the setup view", () => {
    const onRetry = vi.fn();
    const view = render(<ErrorState code="NETWORK" onRetry={onRetry} />);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalled();
    view.rerender(<ErrorState code="DUPLICATE_FILE" />);
    expect(screen.queryByRole("button")).toBeNull();
    view.rerender(<ErrorState code="API_KEY_MISSING" />);
    expect(screen.getByRole("link", { name: "Google AI Studio" })).toBeTruthy();
  });
});

describe("patient lines", () => {
  const hint = (name: string | null, sex: "male" | "female" | null) => ({
    name,
    ageText: null,
    sex,
  });

  it("drops a line that only repeats part of another, and keeps conflicts", () => {
    expect(patientLines([hint("A Kumar", "male"), hint(null, "male")])).toEqual([
      "A Kumar, male",
    ]);
    expect(patientLines([hint("A Kumar", "female"), hint(null, "male")])).toEqual([
      "A Kumar, female",
      "male",
    ]);
    expect(patientLines([hint("A", null), hint("B", null), hint(null, null)])).toEqual([
      "A",
      "B",
    ]);
  });
});

describe("session state", () => {
  const prepared = {
    id: sourceDocument(1).id,
    kind: "pdf",
    filename: "a.pdf",
    mimeType: "application/pdf",
    blob: new Blob(["x"]),
    hash: "h",
  } as const;

  it("moves a document through its life", () => {
    let state = reducer(initialState, {
      type: "added",
      file: prepared,
      previewUrl: "blob:z",
    });
    state = reducer(state, { type: "noticed", message: "m" });
    state = reducer(state, { type: "preparing", by: 2 });
    state = reducer(state, { type: "preparing", by: -1 });
    expect(state.preparing).toBe(1);
    state = reducer(state, { type: "building", building: true });
    state = reducer(state, {
      type: "status",
      id: prepared.id,
      status: { phase: "extracting" },
    });
    expect(state.documents.map((d) => phaseLabel(d.source.status))).toEqual(["Reading"]);
    state = reducer(state, { type: "buildFailed", code: "INTERNAL" });
    state = reducer(state, { type: "building", building: false });
    expect(state.buildError).toBe("INTERNAL");
    state = reducer(state, {
      type: "built",
      result: { record, fhirBundle: null, meta: null },
    });
    state = reducer(state, { type: "needsKey" });
    state = reducer(state, { type: "clearNotices" });
    state = reducer(state, { type: "removed", id: prepared.id });
    expect(state).toMatchObject({
      documents: [],
      result: null,
      needsKey: true,
    });
  });
});

describe("restraint", () => {
  it("displays no confidence value anywhere in the interface", () => {
    const folders = ["src/components/intake", "src/components/record", "src/app/_views"];
    for (const folder of folders) {
      for (const name of readdirSync(folder)) {
        expect(readFileSync(`${folder}/${name}`, "utf8")).not.toMatch(/confidence/i);
      }
    }
  });
});
